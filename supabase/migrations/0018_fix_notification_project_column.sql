-- ============================================================================
-- WorkSphere Patch 0018: Use public.projects.is_restricted in notification triggers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.notify_task_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name text;
  v_link text;
  v_old_label text;
  v_new_label text;
  v_is_private_project boolean := false;
  v_recipient uuid;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  IF COALESCE(current_setting('app.review_rpc', true), '') = 'true' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'A teammate')
  INTO v_actor_name
  FROM public.profiles
  WHERE id = auth.uid();

  IF NEW.project_id IS NOT NULL THEN
    SELECT COALESCE(p.is_restricted, false)
    INTO v_is_private_project
    FROM public.projects p
    WHERE p.id = NEW.project_id;
  END IF;

  v_old_label := public._task_status_label(OLD.status);
  v_new_label := public._task_status_label(NEW.status);
  v_link := public.task_notification_link(NEW.project_id, NEW.id);

  FOR v_recipient IN
    SELECT DISTINCT candidate.uid
    FROM (
      SELECT NEW.created_by AS uid
      UNION ALL
      SELECT NEW.assignee_id AS uid
      UNION ALL
      SELECT NEW.reviewer_id AS uid
      UNION ALL
      SELECT ta.user_id AS uid FROM public.task_assignees ta WHERE ta.task_id = NEW.id
      UNION ALL
      SELECT tw.user_id AS uid FROM public.task_watchers tw WHERE tw.task_id = NEW.id
    ) candidate
    JOIN public.workspace_members wm
      ON wm.workspace_id = NEW.workspace_id
     AND wm.user_id = candidate.uid
     AND wm.is_active = true
    WHERE candidate.uid IS NOT NULL
      AND candidate.uid IS DISTINCT FROM auth.uid()
      AND (
        NOT NEW.is_personal
        OR candidate.uid = NEW.created_by
        OR candidate.uid = NEW.assignee_id
        OR EXISTS (
          SELECT 1 FROM public.task_assignees ta2
          WHERE ta2.task_id = NEW.id AND ta2.user_id = candidate.uid
        )
      )
      AND (
        NOT v_is_private_project
        OR wm.role IN ('admin', 'project_manager')
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = NEW.project_id AND pm.user_id = candidate.uid
        )
      )
  LOOP
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      NEW.workspace_id,
      v_recipient,
      CASE
        WHEN NEW.status = 'completed' THEN 'task_completed'
        WHEN NEW.status = 'under_review' THEN 'review_submitted'
        ELSE 'status_changed'
      END,
      CASE
        WHEN NEW.status = 'completed' THEN 'Task Completed'
        WHEN NEW.status = 'under_review' THEN 'Task Moved to Under Review'
        ELSE 'Task Status Updated'
      END,
      COALESCE(v_actor_name, 'A teammate') || ' moved "' || NEW.title || '" from ' || v_old_label || ' to ' || v_new_label || '.',
      v_link
    );
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_task_comment_and_mentions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
  v_author_name text;
  v_parent_author_id uuid;
  v_is_private_project boolean := false;
  v_scan_text text;
  v_escaped_full text;
  v_first_name text;
  v_email_local text;
  v_escaped_first text;
  v_escaped_email text;
  v_mentioned_ids uuid[] := ARRAY[]::uuid[];
  v_member record;
  v_recipient uuid;
  v_link text;
  v_snippet text;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = NEW.task_id;
  IF NOT FOUND OR v_task.workspace_id IS DISTINCT FROM NEW.workspace_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'A teammate')
  INTO v_author_name
  FROM public.profiles
  WHERE id = NEW.author_id;

  IF NEW.parent_comment_id IS NOT NULL THEN
    SELECT author_id INTO v_parent_author_id
    FROM public.task_comments
    WHERE id = NEW.parent_comment_id;
  END IF;

  IF v_task.project_id IS NOT NULL THEN
    SELECT COALESCE(p.is_restricted, false)
    INTO v_is_private_project
    FROM public.projects p
    WHERE p.id = v_task.project_id;
  END IF;

  v_link := public.task_notification_link(v_task.project_id, v_task.id);
  v_snippet := left(regexp_replace(trim(COALESCE(NEW.content, '')), '\s+', ' ', 'g'), 120);
  v_scan_text := COALESCE(NEW.content, '');

  IF v_scan_text LIKE '%@%' THEN
    FOR v_member IN
      SELECT wm.user_id, trim(p.full_name) AS full_name, trim(p.email) AS email
      FROM public.workspace_members wm
      JOIN public.profiles p ON p.id = wm.user_id
      WHERE wm.workspace_id = v_task.workspace_id
        AND wm.is_active = true
        AND wm.user_id IS DISTINCT FROM NEW.author_id
        AND (
          NOT v_task.is_personal
          OR wm.user_id = v_task.created_by
          OR wm.user_id = v_task.assignee_id
          OR EXISTS (
            SELECT 1 FROM public.task_assignees ta
            WHERE ta.task_id = v_task.id AND ta.user_id = wm.user_id
          )
        )
        AND (
          NOT v_is_private_project
          OR wm.role IN ('admin', 'project_manager')
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = v_task.project_id AND pm.user_id = wm.user_id
          )
        )
      ORDER BY char_length(trim(p.full_name)) DESC
    LOOP
      IF char_length(v_member.full_name) >= 2 THEN
        v_escaped_full := public._escape_regex_literal(v_member.full_name);
        IF v_scan_text ~* ('(^|[^[:alnum:]_])@' || v_escaped_full || '($|[^[:alnum:]_])') THEN
          v_mentioned_ids := array_append(v_mentioned_ids, v_member.user_id);
          v_scan_text := regexp_replace(
            v_scan_text,
            '@' || v_escaped_full,
            ' ',
            'gi'
          );
        END IF;
      END IF;
    END LOOP;

    FOR v_member IN
      SELECT wm.user_id, trim(p.full_name) AS full_name, trim(p.email) AS email
      FROM public.workspace_members wm
      JOIN public.profiles p ON p.id = wm.user_id
      WHERE wm.workspace_id = v_task.workspace_id
        AND wm.is_active = true
        AND wm.user_id IS DISTINCT FROM NEW.author_id
        AND NOT (wm.user_id = ANY(v_mentioned_ids))
        AND (
          NOT v_task.is_personal
          OR wm.user_id = v_task.created_by
          OR wm.user_id = v_task.assignee_id
          OR EXISTS (
            SELECT 1 FROM public.task_assignees ta
            WHERE ta.task_id = v_task.id AND ta.user_id = wm.user_id
          )
        )
        AND (
          NOT v_is_private_project
          OR wm.role IN ('admin', 'project_manager')
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = v_task.project_id AND pm.user_id = wm.user_id
          )
        )
    LOOP
      v_first_name := split_part(v_member.full_name, ' ', 1);
      v_email_local := split_part(v_member.email, '@', 1);
      v_escaped_first := public._escape_regex_literal(v_first_name);
      v_escaped_email := public._escape_regex_literal(v_email_local);

      IF (char_length(v_first_name) >= 2 AND v_scan_text ~* ('(^|[^[:alnum:]_])@' || v_escaped_first || '($|[^[:alnum:]_])'))
         OR (char_length(v_email_local) >= 2 AND v_scan_text ~* ('(^|[^[:alnum:]_])@' || v_escaped_email || '($|[^[:alnum:]_])')) THEN
        v_mentioned_ids := array_append(v_mentioned_ids, v_member.user_id);
      END IF;
    END LOOP;
  END IF;

  IF array_length(v_mentioned_ids, 1) IS NOT NULL THEN
    FOR v_recipient IN
      SELECT DISTINCT u.uid FROM unnest(v_mentioned_ids) AS u(uid)
    LOOP
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        NEW.workspace_id,
        v_recipient,
        'mention',
        'Mentioned in Task Comment',
        COALESCE(v_author_name, 'A teammate') || ' mentioned you on "' || v_task.title || '": ' || v_snippet,
        v_link
      );
    END LOOP;
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT candidate.uid
    FROM (
      SELECT v_task.created_by AS uid
      UNION ALL
      SELECT v_task.assignee_id AS uid
      UNION ALL
      SELECT v_task.reviewer_id AS uid
      UNION ALL
      SELECT v_parent_author_id AS uid
      UNION ALL
      SELECT ta.user_id AS uid FROM public.task_assignees ta WHERE ta.task_id = v_task.id
      UNION ALL
      SELECT tw.user_id AS uid FROM public.task_watchers tw WHERE tw.task_id = v_task.id
    ) candidate
    JOIN public.workspace_members wm
      ON wm.workspace_id = v_task.workspace_id
     AND wm.user_id = candidate.uid
     AND wm.is_active = true
    WHERE candidate.uid IS NOT NULL
      AND candidate.uid IS DISTINCT FROM NEW.author_id
      AND NOT (candidate.uid = ANY(v_mentioned_ids))
      AND (
        NOT v_task.is_personal
        OR candidate.uid = v_task.created_by
        OR candidate.uid = v_task.assignee_id
        OR EXISTS (
          SELECT 1 FROM public.task_assignees ta2
          WHERE ta2.task_id = v_task.id AND ta2.user_id = candidate.uid
        )
      )
      AND (
        NOT v_is_private_project
        OR wm.role IN ('admin', 'project_manager')
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = v_task.project_id AND pm.user_id = candidate.uid
        )
      )
  LOOP
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      NEW.workspace_id,
      v_recipient,
      'task_comment',
      CASE WHEN NEW.parent_comment_id IS NOT NULL THEN 'New Reply on Task' ELSE 'New Comment on Task' END,
      COALESCE(v_author_name, 'A teammate') ||
        CASE WHEN NEW.parent_comment_id IS NOT NULL THEN ' replied on "' ELSE ' commented on "' END ||
        v_task.title || '": ' || v_snippet,
      v_link
    );
  END LOOP;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
