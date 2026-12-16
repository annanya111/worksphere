-- ============================================================================
-- WorkSphere Migration 0007: Shared Tasks, Multiple Assignees, Standalone To-Dos,
-- Optional Review, Watchers, Recurrence & Shared Workspace Visibility
-- ============================================================================

-- 1. Support restricted vs shared workspace projects
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS is_restricted boolean NOT NULL DEFAULT false;

-- 2. Allow standalone workspace tasks & add collaboration/recurrence columns
ALTER TABLE public.tasks
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS requires_approval boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_personal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_rule text CHECK (recurrence_rule IN ('daily', 'weekly', 'monthly')),
  ADD COLUMN IF NOT EXISTS recurrence_parent_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recurrence_occurrence_date date,
  ADD COLUMN IF NOT EXISTS personal_notes text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_recurrence_occurrence
  ON public.tasks (recurrence_parent_id, recurrence_occurrence_date)
  WHERE recurrence_parent_id IS NOT NULL AND recurrence_occurrence_date IS NOT NULL;

ALTER TABLE public.progress_updates
  ALTER COLUMN project_id DROP NOT NULL;

-- 3. Normalized task_assignees junction table (multi-assignee support)
CREATE TABLE IF NOT EXISTS public.task_assignees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_task_assignees_task ON public.task_assignees (task_id, user_id);
CREATE INDEX IF NOT EXISTS idx_task_assignees_user_ws ON public.task_assignees (user_id, workspace_id);

-- Backfill existing single-assignee records without data loss
INSERT INTO public.task_assignees (workspace_id, task_id, user_id, assigned_by, assigned_at)
SELECT t.workspace_id, t.id, t.assignee_id, t.created_by, t.created_at
FROM public.tasks t
WHERE t.assignee_id IS NOT NULL
ON CONFLICT (task_id, user_id) DO NOTHING;

-- 4. Task watchers table
CREATE TABLE IF NOT EXISTS public.task_watchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_task_watchers_task ON public.task_watchers (task_id, user_id);

-- 5. Enable RLS on new tables
ALTER TABLE public.task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_watchers ENABLE ROW LEVEL SECURITY;

-- 6. Update visibility & authorization helper functions
CREATE OR REPLACE FUNCTION public.is_project_accessible(proj_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = auth.uid()
    WHERE p.id = proj_id
      AND (
        p.is_restricted = false
        OR wm.role = 'admin'
        OR p.manager_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = auth.uid()
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_task_accessible(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    JOIN public.workspace_members wm ON wm.workspace_id = t.workspace_id AND wm.user_id = auth.uid()
    WHERE t.id = p_task_id
      AND (
        t.is_personal = false
        OR t.created_by = auth.uid()
        OR t.assignee_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.task_assignees ta
          WHERE ta.task_id = t.id AND ta.user_id = auth.uid()
        )
      )
      AND (
        t.project_id IS NULL
        OR public.is_project_accessible(t.project_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_modify_task(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    JOIN public.workspace_members wm ON wm.workspace_id = t.workspace_id AND wm.user_id = auth.uid()
    WHERE t.id = p_task_id
      AND wm.role <> 'viewer'
      AND public.is_task_accessible(t.id)
      AND (
        t.is_personal = false
        OR t.created_by = auth.uid()
        OR t.assignee_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.task_assignees ta
          WHERE ta.task_id = t.id AND ta.user_id = auth.uid()
        )
      )
  );
$$;

-- 7. Update tasks RLS policies for shared workspace collaboration & standalone tasks
DROP POLICY IF EXISTS "tasks_select_accessible" ON public.tasks;
CREATE POLICY "tasks_select_accessible"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(id));

DROP POLICY IF EXISTS "tasks_insert_managers" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_contributors" ON public.tasks;
CREATE POLICY "tasks_insert_contributors"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('admin', 'project_manager', 'team_member')
    AND (
      project_id IS NULL
      OR public.is_project_accessible(project_id)
    )
  );

DROP POLICY IF EXISTS "tasks_update_contributors" ON public.tasks;
CREATE POLICY "tasks_update_contributors"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (public.can_modify_task(id))
  WITH CHECK (public.can_modify_task(id));

DROP POLICY IF EXISTS "tasks_delete_managers" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_authorized" ON public.tasks;
CREATE POLICY "tasks_delete_authorized"
  ON public.tasks FOR DELETE
  TO authenticated
  USING (
    public.get_workspace_role(workspace_id) = 'admin'
    OR created_by = auth.uid()
    OR (project_id IS NOT NULL AND public.can_manage_project(project_id))
  );

-- Update subtasks, task_comments, task_reviews, progress_updates policies for standalone tasks
DROP POLICY IF EXISTS "subtasks_select" ON public.subtasks;
CREATE POLICY "subtasks_select"
  ON public.subtasks FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

DROP POLICY IF EXISTS "subtasks_write_contributors" ON public.subtasks;
CREATE POLICY "subtasks_write_contributors"
  ON public.subtasks FOR ALL
  TO authenticated
  USING (public.can_modify_task(task_id))
  WITH CHECK (public.can_modify_task(task_id));

DROP POLICY IF EXISTS "task_comments_select" ON public.task_comments;
CREATE POLICY "task_comments_select"
  ON public.task_comments FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

DROP POLICY IF EXISTS "task_comments_insert" ON public.task_comments;
CREATE POLICY "task_comments_insert"
  ON public.task_comments FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_modify_task(task_id));

DROP POLICY IF EXISTS "task_reviews_select" ON public.task_reviews;
CREATE POLICY "task_reviews_select"
  ON public.task_reviews FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

DROP POLICY IF EXISTS "progress_updates_select" ON public.progress_updates;
CREATE POLICY "progress_updates_select"
  ON public.progress_updates FOR SELECT
  TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (project_id IS NULL OR public.is_project_accessible(project_id))
    AND (task_id IS NULL OR public.is_task_accessible(task_id))
  );

DROP POLICY IF EXISTS "progress_updates_insert" ON public.progress_updates;
CREATE POLICY "progress_updates_insert"
  ON public.progress_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.get_workspace_role(workspace_id) <> 'viewer'
    AND (task_id IS NULL OR public.can_modify_task(task_id))
  );

-- Policies for task_assignees
CREATE POLICY "task_assignees_select"
  ON public.task_assignees FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

CREATE POLICY "task_assignees_write"
  ON public.task_assignees FOR ALL
  TO authenticated
  USING (public.can_modify_task(task_id))
  WITH CHECK (public.can_modify_task(task_id));

-- Policies for task_watchers
CREATE POLICY "task_watchers_select"
  ON public.task_watchers FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

CREATE POLICY "task_watchers_manage_self"
  ON public.task_watchers FOR ALL
  TO authenticated
  USING (
    public.is_task_accessible(task_id)
    AND (user_id = auth.uid() OR public.get_workspace_role(workspace_id) = 'admin')
  )
  WITH CHECK (
    public.is_task_accessible(task_id)
    AND user_id = auth.uid()
    AND public.get_workspace_role(workspace_id) IS NOT NULL
  );

-- 8. Update enforce_task_rules() for nullable project_id & optional approval
CREATE OR REPLACE FUNCTION public.enforce_task_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_ws uuid;
  v_is_manager boolean;
  v_via_rpc text;
BEGIN
  IF NEW.project_id IS NOT NULL THEN
    SELECT workspace_id INTO v_project_ws
    FROM public.projects
    WHERE id = NEW.project_id;

    IF v_project_ws IS NULL THEN
      RAISE EXCEPTION 'Referenced project does not exist.';
    END IF;
    NEW.workspace_id := v_project_ws;
  ELSIF NEW.workspace_id IS NULL THEN
    RAISE EXCEPTION 'Task must belong to a workspace.';
  END IF;

  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
    NEW.completed_at := now();
    NEW.progress_percent := 100;
  ELSIF NEW.status <> 'completed' THEN
    NEW.completed_at := NULL;
  END IF;

  -- Optional review enforcement: only enforce when requires_approval = true
  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL AND OLD.status IS DISTINCT FROM NEW.status AND NEW.requires_approval = true THEN
    v_via_rpc := current_setting('app.review_rpc', true);
    IF NEW.project_id IS NOT NULL THEN
      v_is_manager := public.can_manage_project(NEW.project_id);
    ELSE
      v_is_manager := public.get_workspace_role(NEW.workspace_id) IN ('admin', 'project_manager');
    END IF;

    IF NEW.status = 'completed' AND NOT v_is_manager AND COALESCE(v_via_rpc, '') <> 'true' THEN
      RAISE EXCEPTION 'This task requires reviewer approval before marking Completed.';
    END IF;

    IF OLD.status = 'under_review' AND NEW.status <> 'under_review' AND NOT v_is_manager AND COALESCE(v_via_rpc, '') <> 'true' THEN
      RAISE EXCEPTION 'Tasks under review can only be approved or returned by an authorized reviewer.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 9. Trigger: Notify when added to task_assignees
CREATE OR REPLACE FUNCTION public.notify_task_assignee_added()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks;
BEGIN
  IF NEW.user_id IS DISTINCT FROM auth.uid() THEN
    SELECT * INTO v_task FROM public.tasks WHERE id = NEW.task_id;
    IF FOUND THEN
      INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
      VALUES (
        NEW.workspace_id,
        NEW.user_id,
        'task_assigned',
        'Assigned to Shared Task',
        'You were assigned to "' || v_task.title || '".',
        '/tasks?task=' || v_task.id::text
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_task_assignees_notify ON public.task_assignees;
CREATE TRIGGER trg_task_assignees_notify
  AFTER INSERT ON public.task_assignees
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assignee_added();

-- 10. RPC: Manual Teammate Reminder with 15-minute cooldown anti-spam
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
    WHERE workspace_id = v_task.workspace_id AND user_id = p_recipient_id
  ) THEN
    RAISE EXCEPTION 'Recipient is not a member of this workspace.';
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
    '/tasks?task=' || v_task.id::text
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
    jsonb_build_object('recipient_id', p_recipient_id, 'name', v_task.title)
  );

  RETURN v_notif;
END;
$$;

-- 11. Update submit_task_for_review & review_task_decision to support standalone tasks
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

  IF v_target_reviewer IS NOT NULL AND v_target_reviewer <> auth.uid() THEN
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      v_task.workspace_id,
      v_target_reviewer,
      'review_submitted',
      'Task Submitted for Review',
      '"' || v_task.title || '" is ready for your review.',
      '/tasks?task=' || v_task.id::text
    );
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

  IF v_task.assignee_id IS NOT NULL AND v_task.assignee_id <> auth.uid() THEN
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      v_task.workspace_id,
      v_task.assignee_id,
      CASE WHEN p_decision = 'approved' THEN 'review_approved' ELSE 'changes_requested' END,
      CASE WHEN p_decision = 'approved' THEN 'Task Approved' ELSE 'Changes Requested on Task' END,
      CASE
        WHEN p_decision = 'approved' THEN '"' || v_task.title || '" has been approved and marked Completed.'
        ELSE 'Changes requested on "' || v_task.title || '": ' || left(p_feedback, 140)
      END,
      '/tasks?task=' || v_task.id::text
    );
  END IF;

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

-- Tighten function execution privileges
REVOKE ALL ON FUNCTION public.is_task_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_task_accessible(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.can_modify_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_modify_task(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.send_task_reminder(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_task_reminder(uuid, uuid, text) TO authenticated;

-- Enable Realtime on task_assignees and task_watchers
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_assignees; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_watchers; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
