-- ============================================================================
-- WorkSphere Migration 0019: Help & Support, Support Tickets, Private
-- Attachments, Internal Developer Notes, Audit Logs & Platform Owner Portal
-- ============================================================================

-- 1. Enums for Support Module
DO $$ BEGIN
  CREATE TYPE public.support_category AS ENUM (
    'Bug Report',
    'Technical Issue',
    'Complaint',
    'Feature Request',
    'General Feedback',
    'Other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.support_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.support_status AS ENUM (
    'open',
    'in_progress',
    'awaiting_response',
    'resolved',
    'closed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Platform Owners table (no client-side self-registration or escalation)
CREATE TABLE IF NOT EXISTS public.platform_owners (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  label text NOT NULL DEFAULT 'Platform Owner',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_platform_owners_updated_at ON public.platform_owners;
CREATE TRIGGER trg_platform_owners_updated_at
  BEFORE UPDATE ON public.platform_owners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.platform_owners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_owners_select_self" ON public.platform_owners;
CREATE POLICY "platform_owners_select_self"
  ON public.platform_owners FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND is_active = true);

-- Helper: Server/RLS platform owner check (scoped strictly to support tables/storage)
CREATE OR REPLACE FUNCTION public.is_platform_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.platform_owners po
      WHERE po.user_id = auth.uid()
        AND po.is_active = true
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_platform_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_owner() TO authenticated;

-- 3. Support Tickets table
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_ref text NOT NULL UNIQUE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category public.support_category NOT NULL,
  subject text NOT NULL CHECK (char_length(trim(subject)) >= 3 AND char_length(subject) <= 160),
  description text NOT NULL CHECK (char_length(trim(description)) >= 10 AND char_length(description) <= 4000),
  priority public.support_priority NOT NULL DEFAULT 'medium',
  status public.support_status NOT NULL DEFAULT 'open',
  current_page text NOT NULL DEFAULT '',
  attachment_path text,
  attachment_name text,
  attachment_type text,
  attachment_size integer CHECK (attachment_size IS NULL OR (attachment_size > 0 AND attachment_size <= 5242880)),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_requester
  ON public.support_tickets (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_workspace
  ON public.support_tickets (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status
  ON public.support_tickets (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Support Ticket Replies (conversation between requester & platform developer)
CREATE TABLE IF NOT EXISTS public.support_ticket_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_role text NOT NULL CHECK (author_role IN ('user', 'developer')),
  message text NOT NULL CHECK (char_length(trim(message)) >= 1 AND char_length(message) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_replies_ticket
  ON public.support_ticket_replies (ticket_id, created_at ASC);

-- 5. Internal Developer Notes (strictly hidden from regular users & company admins)
CREATE TABLE IF NOT EXISTS public.support_ticket_internal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note text NOT NULL CHECK (char_length(trim(note)) >= 1 AND char_length(note) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_internal_notes_ticket
  ON public.support_ticket_internal_notes (ticket_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_support_internal_notes_updated_at ON public.support_ticket_internal_notes;
CREATE TRIGGER trg_support_internal_notes_updated_at
  BEFORE UPDATE ON public.support_ticket_internal_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Support Ticket Audit Logs (platform owner audit trail, zero secrets)
CREATE TABLE IF NOT EXISTS public.support_ticket_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid REFERENCES public.support_tickets(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('user', 'developer', 'system')),
  action text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_audit_logs_ticket
  ON public.support_ticket_audit_logs (ticket_id, created_at DESC);

-- 7. Support ticket enforcement, rate limiting, reference generation & triggers
CREATE OR REPLACE FUNCTION public._support_status_label(p_status public.support_status)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_status
    WHEN 'open' THEN 'Open'
    WHEN 'in_progress' THEN 'In Progress'
    WHEN 'awaiting_response' THEN 'Awaiting Response'
    WHEN 'resolved' THEN 'Resolved'
    WHEN 'closed' THEN 'Closed'
    ELSE p_status::text
  END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_support_ticket_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_user_count integer;
  v_recent_ws_count integer;
  v_clean_page text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.requester_id := auth.uid();
    END IF;

    IF NEW.requester_id IS NULL OR NEW.workspace_id IS NULL THEN
      RAISE EXCEPTION 'Authenticated user and company workspace are required.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.workspace_id = NEW.workspace_id
        AND wm.user_id = NEW.requester_id
        AND wm.is_active = true
    ) THEN
      RAISE EXCEPTION 'You are not an active member of the selected company workspace.';
    END IF;

    -- Rate limiting: max 5 tickets per user per 15 minutes, max 20 per company per hour
    SELECT count(*) INTO v_recent_user_count
    FROM public.support_tickets st
    WHERE st.requester_id = NEW.requester_id
      AND st.created_at > now() - interval '15 minutes';

    IF v_recent_user_count >= 5 THEN
      RAISE EXCEPTION 'Support submission limit reached (max 5 requests every 15 minutes). Please wait before submitting another ticket.';
    END IF;

    SELECT count(*) INTO v_recent_ws_count
    FROM public.support_tickets st
    WHERE st.workspace_id = NEW.workspace_id
      AND st.created_at > now() - interval '1 hour';

    IF v_recent_ws_count >= 20 THEN
      RAISE EXCEPTION 'Workspace hourly support submission limit reached. Please try again shortly.';
    END IF;

    -- Always enforce initial open status & unique readable reference
    NEW.status := 'open'::public.support_status;
    NEW.resolved_at := NULL;
    NEW.ticket_ref := 'WS-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    -- Strip query strings & hashes from current_page so tokens/secrets are never persisted
    v_clean_page := split_part(split_part(COALESCE(NEW.current_page, ''), '?', 1), '#', 1);
    NEW.current_page := left(trim(v_clean_page), 160);
    RETURN NEW;
  END IF;

  -- UPDATE rules
  IF auth.uid() IS NOT NULL AND NOT public.is_platform_owner() AND current_setting('app.support_rpc', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Only authorized platform owners can update support ticket details.';
  END IF;

  IF NEW.status IN ('resolved', 'closed') AND OLD.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := now();
  ELSIF NEW.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_tickets_enforce ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_enforce
  BEFORE INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.enforce_support_ticket_rules();

CREATE OR REPLACE FUNCTION public.audit_and_notify_support_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.support_ticket_audit_logs (ticket_id, actor_id, actor_role, action, metadata)
    VALUES (
      NEW.id,
      NEW.requester_id,
      'user',
      'ticket_created',
      jsonb_build_object(
        'ticket_ref', NEW.ticket_ref,
        'category', NEW.category::text,
        'priority', NEW.priority::text,
        'workspace_id', NEW.workspace_id
      )
    );
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.support_ticket_audit_logs (ticket_id, actor_id, actor_role, action, metadata)
    VALUES (
      NEW.id,
      auth.uid(),
      CASE WHEN public.is_platform_owner() THEN 'developer' ELSE 'system' END,
      'status_changed',
      jsonb_build_object('old_status', OLD.status::text, 'new_status', NEW.status::text)
    );

    -- Notify requester on status updates made by developer/system
    IF NEW.requester_id IS DISTINCT FROM auth.uid() THEN
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        NEW.workspace_id,
        NEW.requester_id,
        'support_status',
        'Support Ticket Status Updated',
        NEW.ticket_ref || ' ("' || left(NEW.subject, 80) || '") is now ' || public._support_status_label(NEW.status) || '.',
        '/support?ticket=' || NEW.id::text
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_tickets_audit_notify ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_audit_notify
  AFTER INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.audit_and_notify_support_ticket();

CREATE OR REPLACE FUNCTION public.handle_support_reply_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket public.support_tickets;
BEGIN
  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = NEW.ticket_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.support_ticket_audit_logs (ticket_id, actor_id, actor_role, action, metadata)
  VALUES (
    v_ticket.id,
    NEW.author_id,
    NEW.author_role,
    CASE WHEN NEW.author_role = 'developer' THEN 'developer_replied' ELSE 'user_replied' END,
    jsonb_build_object('ticket_ref', v_ticket.ticket_ref)
  );

  IF NEW.author_role = 'developer' THEN
    -- Update ticket timestamp & move open -> in_progress unless caller explicitly changed status separately
    PERFORM set_config('app.support_rpc', 'true', true);
    UPDATE public.support_tickets
    SET updated_at = now(),
        status = CASE WHEN status = 'open' THEN 'in_progress'::public.support_status ELSE status END
    WHERE id = v_ticket.id;

    IF v_ticket.requester_id IS DISTINCT FROM NEW.author_id THEN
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
    -- User responded while awaiting_response -> reopen as in_progress
    PERFORM set_config('app.support_rpc', 'true', true);
    UPDATE public.support_tickets
    SET updated_at = now(),
        status = CASE WHEN status = 'awaiting_response' THEN 'in_progress'::public.support_status ELSE status END
    WHERE id = v_ticket.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_replies_after_insert ON public.support_ticket_replies;
CREATE TRIGGER trg_support_replies_after_insert
  AFTER INSERT ON public.support_ticket_replies
  FOR EACH ROW EXECUTE FUNCTION public.handle_support_reply_after_insert();

CREATE OR REPLACE FUNCTION public.audit_internal_note_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.support_ticket_audit_logs (ticket_id, actor_id, actor_role, action, metadata)
  VALUES (
    NEW.ticket_id,
    NEW.author_id,
    'developer',
    'internal_note_added',
    '{}'::jsonb
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_internal_notes_audit ON public.support_ticket_internal_notes;
CREATE TRIGGER trg_support_internal_notes_audit
  AFTER INSERT ON public.support_ticket_internal_notes
  FOR EACH ROW EXECUTE FUNCTION public.audit_internal_note_insert();

-- 8. Secure RPC to attach validated screenshot metadata to own ticket
CREATE OR REPLACE FUNCTION public.attach_support_ticket_screenshot(
  p_ticket_id uuid,
  p_attachment_path text,
  p_attachment_name text,
  p_attachment_type text,
  p_attachment_size integer
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket public.support_tickets;
  v_expected_prefix text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = p_ticket_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Support ticket not found.';
  END IF;

  IF v_ticket.requester_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only attach screenshots to your own support requests.';
  END IF;

  IF p_attachment_type NOT IN ('image/png', 'image/jpeg', 'image/webp') THEN
    RAISE EXCEPTION 'Only PNG, JPG, or WEBP screenshot images are allowed.';
  END IF;

  IF p_attachment_size IS NULL OR p_attachment_size <= 0 OR p_attachment_size > 5242880 THEN
    RAISE EXCEPTION 'Screenshot size must be 5 MB or less.';
  END IF;

  v_expected_prefix := v_ticket.workspace_id::text || '/' || v_ticket.requester_id::text || '/' || v_ticket.id::text || '/';
  IF left(COALESCE(p_attachment_path, ''), char_length(v_expected_prefix)) <> v_expected_prefix THEN
    RAISE EXCEPTION 'Invalid attachment storage path.';
  END IF;

  PERFORM set_config('app.support_rpc', 'true', true);

  UPDATE public.support_tickets
  SET attachment_path = p_attachment_path,
      attachment_name = left(trim(p_attachment_name), 180),
      attachment_type = p_attachment_type,
      attachment_size = p_attachment_size
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  RETURN v_ticket;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_support_ticket_screenshot(uuid, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_support_ticket_screenshot(uuid, text, text, text, integer) TO authenticated;

-- 9. Strict Row Level Security Policies
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_audit_logs ENABLE ROW LEVEL SECURITY;

-- support_tickets: user sees ONLY their own tickets; company admins CANNOT see employee tickets; platform owner sees all tickets
DROP POLICY IF EXISTS "support_tickets_select_own_or_owner" ON public.support_tickets;
CREATE POLICY "support_tickets_select_own_or_owner"
  ON public.support_tickets FOR SELECT
  TO authenticated
  USING (requester_id = auth.uid() OR public.is_platform_owner());

DROP POLICY IF EXISTS "support_tickets_insert_own" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_own"
  ON public.support_tickets FOR INSERT
  TO authenticated
  WITH CHECK (
    requester_id = auth.uid()
    AND public.is_workspace_member(workspace_id)
  );

DROP POLICY IF EXISTS "support_tickets_update_owner" ON public.support_tickets;
CREATE POLICY "support_tickets_update_owner"
  ON public.support_tickets FOR UPDATE
  TO authenticated
  USING (public.is_platform_owner())
  WITH CHECK (public.is_platform_owner());

-- support_ticket_replies: own ticket or platform owner
DROP POLICY IF EXISTS "support_replies_select" ON public.support_ticket_replies;
CREATE POLICY "support_replies_select"
  ON public.support_ticket_replies FOR SELECT
  TO authenticated
  USING (
    public.is_platform_owner()
    OR EXISTS (
      SELECT 1 FROM public.support_tickets st
      WHERE st.id = support_ticket_replies.ticket_id
        AND st.requester_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "support_replies_insert" ON public.support_ticket_replies;
CREATE POLICY "support_replies_insert"
  ON public.support_ticket_replies FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (
      (
        author_role = 'user'
        AND EXISTS (
          SELECT 1 FROM public.support_tickets st
          WHERE st.id = support_ticket_replies.ticket_id
            AND st.requester_id = auth.uid()
            AND st.status <> 'closed'::public.support_status
        )
      )
      OR (
        author_role = 'developer'
        AND public.is_platform_owner()
      )
    )
  );

-- support_ticket_internal_notes: Platform Owner ONLY (never visible to requesters or company admins)
DROP POLICY IF EXISTS "support_internal_notes_owner_only" ON public.support_ticket_internal_notes;
CREATE POLICY "support_internal_notes_owner_only"
  ON public.support_ticket_internal_notes FOR ALL
  TO authenticated
  USING (public.is_platform_owner())
  WITH CHECK (public.is_platform_owner());

-- support_ticket_audit_logs: Platform Owner read-only
DROP POLICY IF EXISTS "support_audit_logs_owner_select" ON public.support_ticket_audit_logs;
CREATE POLICY "support_audit_logs_owner_select"
  ON public.support_ticket_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_platform_owner());

-- 10. Private Storage Bucket & Security Policies for Screenshots (support-attachments)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'support-attachments',
  'support-attachments',
  false,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

CREATE OR REPLACE FUNCTION public.can_access_support_storage(
  p_bucket_id text,
  p_name text,
  p_require_write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_parts text[];
  v_ws_id uuid;
  v_req_id uuid;
  v_ticket_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF p_bucket_id IS DISTINCT FROM 'support-attachments' THEN
    RETURN false;
  END IF;

  v_parts := string_to_array(ltrim(COALESCE(p_name, ''), '/'), '/');
  IF array_length(v_parts, 1) IS NULL OR array_length(v_parts, 1) < 4 THEN
    RETURN false;
  END IF;

  IF v_parts[1] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     OR v_parts[2] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     OR v_parts[3] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;

  v_ws_id := v_parts[1]::uuid;
  v_req_id := v_parts[2]::uuid;
  v_ticket_id := v_parts[3]::uuid;

  IF NOT p_require_write AND public.is_platform_owner() THEN
    RETURN EXISTS (
      SELECT 1 FROM public.support_tickets st
      WHERE st.id = v_ticket_id
        AND st.workspace_id = v_ws_id
        AND st.requester_id = v_req_id
    );
  END IF;

  IF v_req_id IS DISTINCT FROM auth.uid() THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.support_tickets st
    WHERE st.id = v_ticket_id
      AND st.workspace_id = v_ws_id
      AND st.requester_id = auth.uid()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_support_storage(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_support_storage(text, text, boolean) TO authenticated;

DROP POLICY IF EXISTS "support_attachments_select" ON storage.objects;
CREATE POLICY "support_attachments_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND public.can_access_support_storage(bucket_id, name, false)
  );

DROP POLICY IF EXISTS "support_attachments_insert" ON storage.objects;
CREATE POLICY "support_attachments_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'support-attachments'
    AND public.can_access_support_storage(bucket_id, name, true)
  );

DROP POLICY IF EXISTS "support_attachments_delete" ON storage.objects;
CREATE POLICY "support_attachments_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND public.can_access_support_storage(bucket_id, name, true)
  );

-- 11. Enable Realtime on support_tickets and support_ticket_replies
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.support_tickets; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.support_ticket_replies; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
