-- ============================================================================
-- WorkSphere Migration 0014: Fix Tasks & Projects RLS (42501 INSERT RETURNING),
-- Task Modification Row Checks, Same-Workspace Assignees & Notification Links
-- ============================================================================
-- Root cause of SQLSTATE 42501 ("new row violates row-level security policy
-- for table tasks"):
--   1. PostgREST `.insert(...).select().single()` compiles to PostgreSQL
--      `INSERT INTO public.tasks ... RETURNING *`, which evaluates BOTH the
--      INSERT `WITH CHECK` policy and the SELECT `USING` policy on the new row.
--   2. Before row-column helpers (`can_access_task_row` / `can_access_project_row`),
--      `tasks_select_accessible` called `is_task_accessible(id)`, which queried
--      `FROM public.tasks t WHERE t.id = p_task_id` inside a STABLE SECURITY
--      DEFINER function before the newly inserted tuple was visible to subqueries.
--   3. Additionally, `tasks_update_contributors` `WITH CHECK` queried `public.tasks`
--      by ID instead of checking the NEW row columns directly, and
--      `task_assignees` lacked a database-level cross-company/inactive guard.
--
-- This migration is idempotent and preserves strict multi-tenant RLS isolation,
-- active membership verification, personal task privacy, and restricted project
-- access controls.
-- ============================================================================

-- 1. Row-column visibility helper for projects (fixes projects INSERT ... RETURNING)
CREATE OR REPLACE FUNCTION public.can_access_project_row(
  p_workspace_id uuid,
  p_project_id uuid,
  p_is_restricted boolean,
  p_manager_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.is_active = true
      AND prof.is_active = true
      AND (
        COALESCE(p_is_restricted, false) = false
        OR wm.role = 'admin'
        OR p_manager_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.project_members pm
          WHERE pm.project_id = p_project_id
            AND pm.user_id = auth.uid()
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_project_row(uuid, uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_project_row(uuid, uuid, boolean, uuid) TO authenticated;

DROP POLICY IF EXISTS "projects_select_accessible" ON public.projects;
CREATE POLICY "projects_select_accessible"
  ON public.projects FOR SELECT
  TO authenticated
  USING (
    public.can_access_project_row(workspace_id, id, is_restricted, manager_id)
  );

-- 2. Row-column visibility & modification helpers for tasks
CREATE OR REPLACE FUNCTION public.can_access_task_row(
  p_workspace_id uuid,
  p_project_id uuid,
  p_is_personal boolean,
  p_created_by uuid,
  p_assignee_id uuid,
  p_task_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.is_active = true
      AND prof.is_active = true
      AND (
        COALESCE(p_is_personal, false) = false
        OR p_created_by = auth.uid()
        OR p_assignee_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.task_assignees ta
          WHERE ta.task_id = p_task_id
            AND ta.user_id = auth.uid()
        )
      )
      AND (
        p_project_id IS NULL
        OR public.is_project_accessible(p_project_id)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_task_row(uuid, uuid, boolean, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_task_row(uuid, uuid, boolean, uuid, uuid, uuid) TO authenticated;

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
    WHERE t.id = p_task_id
      AND public.can_access_task_row(
        t.workspace_id,
        t.project_id,
        t.is_personal,
        t.created_by,
        t.assignee_id,
        t.id
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_task_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_task_accessible(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_modify_task_row(
  p_workspace_id uuid,
  p_project_id uuid,
  p_is_personal boolean,
  p_created_by uuid,
  p_assignee_id uuid,
  p_task_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.is_active = true
      AND prof.is_active = true
      AND wm.role <> 'viewer'
      AND public.can_access_task_row(
        p_workspace_id,
        p_project_id,
        p_is_personal,
        p_created_by,
        p_assignee_id,
        p_task_id
      )
      AND (
        COALESCE(p_is_personal, false) = false
        OR p_created_by = auth.uid()
        OR p_assignee_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.task_assignees ta
          WHERE ta.task_id = p_task_id
            AND ta.user_id = auth.uid()
        )
      )
      AND (
        p_project_id IS NULL
        OR public.can_contribute_to_project(p_project_id)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_modify_task_row(uuid, uuid, boolean, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_modify_task_row(uuid, uuid, boolean, uuid, uuid, uuid) TO authenticated;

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
    WHERE t.id = p_task_id
      AND public.can_modify_task_row(
        t.workspace_id,
        t.project_id,
        t.is_personal,
        t.created_by,
        t.assignee_id,
        t.id
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_modify_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_modify_task(uuid) TO authenticated;

-- 3. Update tasks SELECT, INSERT, UPDATE RLS policies
DROP POLICY IF EXISTS "tasks_select_accessible" ON public.tasks;
CREATE POLICY "tasks_select_accessible"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (
    public.can_access_task_row(
      workspace_id,
      project_id,
      is_personal,
      created_by,
      assignee_id,
      id
    )
  );

DROP POLICY IF EXISTS "tasks_insert_managers" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_contributors" ON public.tasks;
CREATE POLICY "tasks_insert_contributors"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('admin', 'project_manager', 'team_member')
    AND (created_by IS NULL OR created_by = auth.uid())
    AND (
      project_id IS NULL
      OR public.can_contribute_to_project(project_id)
    )
  );

DROP POLICY IF EXISTS "tasks_update_contributors" ON public.tasks;
CREATE POLICY "tasks_update_contributors"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (public.can_modify_task(id))
  WITH CHECK (
    public.can_modify_task_row(
      workspace_id,
      project_id,
      is_personal,
      created_by,
      assignee_id,
      id
    )
  );

-- 4. Guard task_assignees against cross-company or inactive user assignments
CREATE OR REPLACE FUNCTION public.guard_task_assignee_same_workspace()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws_id uuid;
BEGIN
  SELECT workspace_id INTO v_ws_id
  FROM public.tasks
  WHERE id = NEW.task_id;

  IF v_ws_id IS NULL THEN
    RAISE EXCEPTION 'Referenced task does not exist.';
  END IF;

  NEW.workspace_id := v_ws_id;

  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE wm.workspace_id = v_ws_id
      AND wm.user_id = NEW.user_id
      AND wm.is_active = true
      AND prof.is_active = true
  ) THEN
    RAISE EXCEPTION 'Only active members of this company workspace can be assigned to tasks.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_task_assignee_workspace ON public.task_assignees;
CREATE TRIGGER trg_guard_task_assignee_workspace
  BEFORE INSERT OR UPDATE ON public.task_assignees
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_assignee_same_workspace();

-- 5. Preserve enforce_task_rules() + auto-populate created_by if omitted on INSERT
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
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL AND NEW.created_by IS NULL THEN
    NEW.created_by := auth.uid();
  END IF;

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

-- 6. Fix notification link_path for standalone tasks (where project_id IS NULL)
CREATE OR REPLACE FUNCTION public.notify_task_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.assignee_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.assignee_id IS DISTINCT FROM NEW.assignee_id)
     AND NEW.assignee_id IS DISTINCT FROM auth.uid() THEN
    INSERT INTO public.notifications (workspace_id, user_id, type, title, message, link_path)
    VALUES (
      NEW.workspace_id,
      NEW.assignee_id,
      CASE WHEN TG_OP = 'INSERT' THEN 'task_assigned' ELSE 'task_reassigned' END,
      CASE WHEN TG_OP = 'INSERT' THEN 'New Task Assigned' ELSE 'Task Reassigned to You' END,
      'You have been assigned to "' || NEW.title || '".',
      CASE
        WHEN NEW.project_id IS NOT NULL THEN '/projects/' || NEW.project_id::text || '?task=' || NEW.id::text
        ELSE '/tasks?task=' || NEW.id::text
      END
    );
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
