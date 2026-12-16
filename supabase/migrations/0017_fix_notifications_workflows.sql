-- ============================================================================
-- WorkSphere Notification Workflows, Dedup, Comments/@Mentions, Status & Realtime
-- ============================================================================

-- 1. Consistent task notification deep-link helper
CREATE OR REPLACE FUNCTION public.task_notification_link(
  p_project_id uuid,
  p_task_id uuid
)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_project_id IS NOT NULL THEN '/projects/' || p_project_id::text || '?task=' || p_task_id::text
    ELSE '/tasks?task=' || p_task_id::text
  END;
$$;

-- 2. Escape regex metacharacters cleanly for safe @mention matching
CREATE OR REPLACE FUNCTION public._escape_regex_literal(p_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_out text := COALESCE(p_text, '');
BEGIN
  v_out := replace(v_out, '\', '\\');
  v_out := replace(v_out, '.', '\.');
  v_out := replace(v_out, '^', '\^');
  v_out := replace(v_out, '$', '\$');
  v_out := replace(v_out, '|', '\|');
  v_out := replace(v_out, '?', '\?');
  v_out := replace(v_out, '*', '\*');
  v_out := replace(v_out, '+', '\+');
  v_out := replace(v_out, '(', '\(');
  v_out := replace(v_out, ')', '\)');
  v_out := replace(v_out, '[', '\[');
  v_out := replace(v_out, ']', '\]');
  v_out := replace(v_out, '{', '\{');
  v_out := replace(v_out, '}', '\}');
  RETURN v_out;
END;
$$;

-- 3. Human-readable task status label helper
CREATE OR REPLACE FUNCTION public._task_status_label(p_status public.task_status)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_status
    WHEN 'todo' THEN 'To Do'
    WHEN 'in_progress' THEN 'In Progress'
    WHEN 'under_review' THEN 'Under Review'
    WHEN 'completed' THEN 'Completed'
    ELSE p_status::text
  END;
$$;

-- 4. Fix primary task assignment & reassignment notifications (strict active workspace check + no duplicates)
CREATE OR REPLACE FUNCTION public.notify_task_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link text;
  v_already_co_assigned boolean := false;
BEGIN
  IF NEW.assignee_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.assignee_id IS DISTINCT FROM NEW.assignee_id)
     AND NEW.assignee_id IS DISTINCT FROM auth.uid() THEN

    -- Only notify active members of the task's own company workspace
    IF NOT EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.workspace_id = NEW.workspace_id
        AND wm.user_id = NEW.assignee_id
        AND wm.is_active = true
    ) THEN
      RETURN NEW;
    END IF;

    -- On UPDATE, if user is already an assignee in task_assignees (e.g., lead shifted after removing someone else), do not re-notify
    IF TG_OP = 'UPDATE' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.task_assignees ta
        WHERE ta.task_id = NEW.id
          AND ta.user_id = NEW.assignee_id
      ) INTO v_already_co_assigned;

      IF v_already_co_assigned THEN
        RETURN NEW;
      END IF;
    END IF;

    v_link := public.task_notification_link(NEW.project_id, NEW.id);

    -- Prevent duplicate assignment alerts for the same task & user in the same action window
    IF NOT EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.workspace_id = NEW.workspace_id
        AND n.user_id = NEW.assignee_id
        AND n.type IN ('task_assigned', 'task_reassigned')
        AND (n.link_path = v_link OR n.link_path = '/tasks?task=' || NEW.id::text)
        AND n.created_at > now() - interval '10 seconds'
    ) THEN
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        NEW.workspace_id,
        NEW.assignee_id,
        CASE WHEN TG_OP = 'INSERT' THEN 'task_assigned' ELSE 'task_reassigned' END,
        CASE WHEN TG_OP = 'INSERT' THEN 'New Task Assigned' ELSE 'Task Reassigned to You' END,
        'You have been assigned to "' || NEW.title || '".',
        v_link
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_notify_assignment ON public.tasks;
CREATE TRIGGER trg_tasks_notify_assignment
  AFTER INSERT OR UPDATE OF assignee_id ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assignment();

-- 5. Fix shared task_assignees insert notification (prevents duplicating primary assignee notification)
CREATE OR REPLACE FUNCTION public.notify_task_assignee_added()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
  v_link text;
BEGIN
  IF NEW.user_id IS NOT DISTINCT FROM auth.uid() THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = NEW.task_id;
  IF NOT FOUND OR v_task.workspace_id IS DISTINCT FROM NEW.workspace_id THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = NEW.workspace_id
      AND wm.user_id = NEW.user_id
      AND wm.is_active = true
  ) THEN
    RETURN NEW;
  END IF;

  v_link := public.task_notification_link(v_task.project_id, v_task.id);

  -- Avoid duplicate notification when trg_tasks_notify_assignment already notified the primary assignee
  IF EXISTS (
    SELECT 1
    FROM public.notifications n
    WHERE n.workspace_id = NEW.workspace_id
      AND n.user_id = NEW.user_id
      AND n.type IN ('task_assigned', 'task_reassigned')
      AND (n.link_path = v_link OR n.link_path = '/tasks?task=' || v_task.id::text)
      AND n.created_at > now() - interval '15 seconds'
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
  VALUES (
    NEW.workspace_id,
    NEW.user_id,
    'task_assigned',
    'Assigned to Shared Task',
    'You were assigned to "' || v_task.title || '".',
    v_link
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_task_assignees_notify ON public.task_assignees;
CREATE TRIGGER trg_task_assignees_notify
  AFTER INSERT ON public.task_assignees
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assignee_added();

-- 6. Notify stakeholders when task status changes directly (outside review RPCs)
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

  -- Review RPCs generate tailored review notifications; avoid duplicate status alerts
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

DROP TRIGGER IF EXISTS trg_tasks_notify_status_change ON public.tasks;
CREATE TRIGGER trg_tasks_notify_status_change
  AFTER UPDATE OF status ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_status_change();

-- 7. Notify on task comments, threaded replies, and @mentions without duplicates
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
    -- Pass 1: Match full names longest-first so @Full Name isn't double-matched by @FirstName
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

    -- Pass 2: Match unambiguous @FirstName or @email_local on remaining text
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

  -- Insert one mention notification per mentioned teammate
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

  -- Notify remaining task stakeholders (assignees, creator, reviewer, watchers, parent author) once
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

DROP TRIGGER IF EXISTS trg_task_comments_notify ON public.task_comments;
CREATE TRIGGER trg_task_comments_notify
  AFTER INSERT ON public.task_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_comment_and_mentions();

-- 8. Update manual reminder, review submission, and review decision RPCs for consistent routing & multi-assignee support
CREATE OR REPLACE FUNCTION public.send_task_reminder(
  p_task_id uuid,
  p_recipient_id uuid,
  p_note text DEFAULT ''
)
RETURNS public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
  v_recent_count integer;
  v_notif public.notifications;
  v_sender_name text;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found.';
  END IF;

  IF public.get_workspace_role(v_task.workspace_id) IN ('viewer', NULL) OR NOT public.is_task_accessible(p_task_id) THEN
    RAISE EXCEPTION 'You do not have permission to send reminders for this task.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = v_task.workspace_id
      AND user_id = p_recipient_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Recipient is not an active member of this workspace.';
  END IF;

  -- Cooldown guard: prevent duplicate reminders to the same teammate on the same task within 15 minutes
  SELECT count(*) INTO v_recent_count
  FROM public.activity_logs
  WHERE workspace_id = v_task.workspace_id
    AND task_id = p_task_id
    AND actor_id = auth.uid()
    AND action = 'sent_task_reminder'
    AND (metadata->>'recipient_id')::uuid = p_recipient_id
    AND created_at > now() - interval '15 minutes';

  IF v_recent_count > 0 THEN
    RAISE EXCEPTION 'A reminder was recently sent to this teammate. Please wait 15 minutes before sending another.';
  END IF;

  SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
  VALUES (
    v_task.workspace_id,
    p_recipient_id,
    'task_reminder',
    'Task Reminder',
    COALESCE(v_sender_name, 'A teammate') || ' reminded you about "' || v_task.title || '"' ||
      CASE WHEN char_length(trim(COALESCE(p_note, ''))) > 0 THEN ': ' || left(trim(p_note), 120) ELSE '.' END,
    public.task_notification_link(v_task.project_id, v_task.id)
  )
  RETURNING * INTO v_notif;

  INSERT INTO public.activity_logs (workspace_id, project_id, task_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_task.workspace_id,
    v_task.project_id,
    v_task.id,
    auth.uid(),
    'sent_task_reminder',
    'task',
    v_task.id,
    jsonb_build_object('recipient_id', p_recipient_id, 'note', left(trim(COALESCE(p_note, '')), 120))
  );

  RETURN v_notif;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_task_for_review(
  p_task_id uuid,
  p_note text DEFAULT ''
)
RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
  v_target_reviewer uuid;
  v_link text;
  v_mgr uuid;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found.';
  END IF;

  IF NOT public.can_modify_task(p_task_id) THEN
    RAISE EXCEPTION 'You do not have permission to submit this task for review.';
  END IF;

  IF v_task.status = 'completed' THEN
    RAISE EXCEPTION 'Completed tasks cannot be re-submitted without reopening.';
  END IF;

  IF v_task.project_id IS NOT NULL THEN
    SELECT COALESCE(v_task.reviewer_id, p.manager_id) INTO v_target_reviewer
    FROM public.projects p WHERE p.id = v_task.project_id;
  ELSE
    v_target_reviewer := v_task.reviewer_id;
  END IF;

  PERFORM set_config('app.review_rpc', 'true', true);

  UPDATE public.tasks
  SET status = 'under_review',
      reviewer_id = COALESCE(reviewer_id, v_target_reviewer)
  WHERE id = p_task_id
  RETURNING * INTO v_task;

  INSERT INTO public.task_reviews (workspace_id, task_id, submitted_by, reviewer_id, decision, feedback)
  VALUES (v_task.workspace_id, v_task.id, auth.uid(), v_target_reviewer, 'submitted', COALESCE(p_note, ''));

  v_link := public.task_notification_link(v_task.project_id, v_task.id);

  IF v_target_reviewer IS NOT NULL AND v_target_reviewer <> auth.uid() THEN
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      v_task.workspace_id,
      v_target_reviewer,
      'review_submitted',
      'Task Submitted for Review',
      '"' || v_task.title || '" is ready for your review.',
      v_link
    );
  ELSIF v_target_reviewer IS NULL THEN
    FOR v_mgr IN
      SELECT wm.user_id
      FROM public.workspace_members wm
      WHERE wm.workspace_id = v_task.workspace_id
        AND wm.is_active = true
        AND wm.role IN ('admin', 'project_manager')
        AND wm.user_id IS DISTINCT FROM auth.uid()
    LOOP
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        v_task.workspace_id,
        v_mgr,
        'review_submitted',
        'Task Submitted for Review',
        '"' || v_task.title || '" was submitted for review.',
        v_link
      );
    END LOOP;
  END IF;

  INSERT INTO public.activity_logs (workspace_id, project_id, task_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_task.workspace_id,
    v_task.project_id,
    v_task.id,
    auth.uid(),
    'submitted_for_review',
    'task',
    v_task.id,
    jsonb_build_object('note', COALESCE(p_note, ''))
  );

  RETURN v_task;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_task_decision(
  p_task_id uuid,
  p_decision public.review_decision,
  p_feedback text DEFAULT ''
)
RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
  v_next_status public.task_status;
  v_is_authorized boolean;
  v_recipient uuid;
  v_link text;
BEGIN
  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Invalid review decision. Must be approved or changes_requested.';
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found.';
  END IF;

  IF v_task.project_id IS NOT NULL THEN
    v_is_authorized := public.can_manage_project(v_task.project_id);
  ELSE
    v_is_authorized := public.get_workspace_role(v_task.workspace_id) IN ('admin', 'project_manager');
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Only a Project Manager or Admin can approve or request changes.';
  END IF;

  IF p_decision = 'changes_requested' AND char_length(trim(COALESCE(p_feedback, ''))) < 3 THEN
    RAISE EXCEPTION 'Please provide constructive review feedback when requesting changes.';
  END IF;

  v_next_status := CASE
    WHEN p_decision = 'approved' THEN 'completed'::public.task_status
    ELSE 'in_progress'::public.task_status
  END;

  PERFORM set_config('app.review_rpc', 'true', true);

  UPDATE public.tasks
  SET status = v_next_status,
      reviewer_id = auth.uid()
  WHERE id = p_task_id
  RETURNING * INTO v_task;

  INSERT INTO public.task_reviews (workspace_id, task_id, submitted_by, reviewer_id, decision, feedback)
  VALUES (v_task.workspace_id, v_task.id, v_task.assignee_id, auth.uid(), p_decision, COALESCE(p_feedback, ''));

  v_link := public.task_notification_link(v_task.project_id, v_task.id);

  FOR v_recipient IN
    SELECT DISTINCT candidate.uid
    FROM (
      SELECT v_task.assignee_id AS uid
      UNION ALL
      SELECT ta.user_id AS uid FROM public.task_assignees ta WHERE ta.task_id = v_task.id
      UNION ALL
      SELECT v_task.created_by AS uid
    ) candidate
    JOIN public.workspace_members wm
      ON wm.workspace_id = v_task.workspace_id
     AND wm.user_id = candidate.uid
     AND wm.is_active = true
    WHERE candidate.uid IS NOT NULL
      AND candidate.uid IS DISTINCT FROM auth.uid()
  LOOP
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      v_task.workspace_id,
      v_recipient,
      CASE WHEN p_decision = 'approved' THEN 'review_approved' ELSE 'changes_requested' END,
      CASE WHEN p_decision = 'approved' THEN 'Task Approved' ELSE 'Changes Requested on Task' END,
      CASE
        WHEN p_decision = 'approved' THEN '"' || v_task.title || '" has been approved and marked Completed.'
        ELSE 'Changes requested on "' || v_task.title || '": ' || left(p_feedback, 140)
      END,
      v_link
    );
  END LOOP;

  INSERT INTO public.activity_logs (workspace_id, project_id, task_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_task.workspace_id,
    v_task.project_id,
    v_task.id,
    auth.uid(),
    p_decision::text,
    'task',
    v_task.id,
    jsonb_build_object('feedback', COALESCE(p_feedback, ''))
  );

  RETURN v_task;
END;
$$;

-- 9. Realtime replica identity & publication safety
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_assignees; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_comments; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.send_task_reminder(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_task_reminder(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_task_for_review(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_task_for_review(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.review_task_decision(uuid, public.review_decision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_task_decision(uuid, public.review_decision, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
