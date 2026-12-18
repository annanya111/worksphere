-- ============================================================================
-- WorkSphere Migration 0020: Database-Level Support Privacy Hardening
-- Ensures regular users can never retrieve a Platform Owner's user UUID
-- (author_id), email, profile details, or internal notes via direct PostgREST
-- queries, select(*), Realtime payloads, or RPCs.
-- ============================================================================

-- 1. Strip developer author_id from support_ticket_replies so developer UUIDs
--    are never stored in user-accessible rows or broadcast over Realtime.
ALTER TABLE public.support_ticket_replies
  ALTER COLUMN author_id DROP NOT NULL;

UPDATE public.support_ticket_replies
SET author_id = NULL
WHERE author_role = 'developer';

ALTER TABLE public.support_ticket_replies
  DROP CONSTRAINT IF EXISTS chk_support_replies_author_privacy;

ALTER TABLE public.support_ticket_replies
  ADD CONSTRAINT chk_support_replies_author_privacy
  CHECK (
    (author_role = 'user' AND author_id IS NOT NULL)
    OR (author_role = 'developer' AND author_id IS NULL)
  );

-- 2. Enforce author_id rules before insert regardless of client/API caller
CREATE OR REPLACE FUNCTION public.enforce_support_reply_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.author_role = 'developer' THEN
    NEW.author_id := NULL;
  ELSIF NEW.author_role = 'user' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.author_id := auth.uid();
    END IF;
    IF NEW.author_id IS NULL THEN
      RAISE EXCEPTION 'Authenticated requester required for user replies.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_replies_before_insert ON public.support_ticket_replies;
CREATE TRIGGER trg_support_replies_before_insert
  BEFORE INSERT ON public.support_ticket_replies
  FOR EACH ROW EXECUTE FUNCTION public.enforce_support_reply_rules();

-- 3. Update AFTER INSERT trigger so NULL developer author_id works seamlessly
CREATE OR REPLACE FUNCTION public.handle_support_reply_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket public.support_tickets;
  v_actor uuid;
BEGIN
  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = NEW.ticket_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_actor := COALESCE(NEW.author_id, auth.uid());

  IF v_actor IS NOT NULL OR NEW.author_role <> 'developer' THEN
    INSERT INTO public.support_ticket_audit_logs (ticket_id, actor_id, actor_role, action, metadata)
    VALUES (
      v_ticket.id,
      v_actor,
      NEW.author_role,
      CASE WHEN NEW.author_role = 'developer' THEN 'developer_replied' ELSE 'user_replied' END,
      jsonb_build_object('ticket_ref', v_ticket.ticket_ref)
    );
  END IF;

  IF NEW.author_role = 'developer' THEN
    PERFORM set_config('app.support_rpc', 'true', true);
    UPDATE public.support_tickets
    SET updated_at = now(),
        status = CASE WHEN status = 'open' THEN 'in_progress'::public.support_status ELSE status END
    WHERE id = v_ticket.id;

    IF v_ticket.requester_id IS DISTINCT FROM v_actor THEN
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        v_ticket.workspace_id,
        v_ticket.requester_id,
        'support_reply',
        'Support Reply Received',
        'WorkSphere Support replied to ' || v_ticket.ticket_ref || ' ("' || left(v_ticket.subject, 80) || '").',
        '/support?ticket=' || v_ticket.id::text
      );
    END IF;
  ELSE
    PERFORM set_config('app.support_rpc', 'true', true);
    UPDATE public.support_tickets
    SET updated_at = now(),
        status = CASE WHEN status = 'awaiting_response' THEN 'in_progress'::public.support_status ELSE status END
    WHERE id = v_ticket.id;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Update RLS insert policy on support_ticket_replies to permit NULL developer author_id
DROP POLICY IF EXISTS "support_replies_insert" ON public.support_ticket_replies;
CREATE POLICY "support_replies_insert"
  ON public.support_ticket_replies FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      author_role = 'user'
      AND author_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = support_ticket_replies.ticket_id
          AND st.requester_id = auth.uid()
          AND st.status <> 'closed'::public.support_status
      )
    )
    OR (
      author_role = 'developer'
      AND author_id IS NULL
      AND public.is_platform_owner()
    )
  );

-- 5. Defense in depth: revoke all direct anon privileges on support tables
REVOKE ALL ON public.platform_owners FROM anon;
REVOKE ALL ON public.support_tickets FROM anon;
REVOKE ALL ON public.support_ticket_replies FROM anon;
REVOKE ALL ON public.support_ticket_internal_notes FROM anon;
REVOKE ALL ON public.support_ticket_audit_logs FROM anon;

-- 6. Guarantee private owner/audit/notes tables are NOT in supabase_realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.support_ticket_internal_notes; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.support_ticket_audit_logs; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.platform_owners; EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
