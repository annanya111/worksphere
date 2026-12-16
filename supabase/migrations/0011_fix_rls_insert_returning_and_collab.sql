-- ============================================================================
-- WorkSphere Migration 0011: Fix INSERT ... RETURNING RLS Snapshot Trap
-- on tasks and projects + Enforce Contributor Project Task Permissions
-- ============================================================================
-- Root cause:
--   When PostgREST runs `.insert(...).select()` (PostgreSQL `INSERT ... RETURNING`),
--   PostgreSQL evaluates BOTH the INSERT `WITH CHECK` policy AND the SELECT
--   `USING` policy on the newly inserted row.
--   Previously, `tasks_select_accessible` called `is_task_accessible(id)` and
--   `projects_select_accessible` called `is_project_accessible(id)`, which queried
--   `public.tasks` / `public.projects` by ID inside a STABLE SECURITY DEFINER
--   function before the newly inserted tuple was visible to sub-queries,
--   raising SQLSTATE 42501: "new row violates row-level security policy for table tasks".
--
-- Fix:
--   Evaluate row-level visibility directly from the target row's columns via
--   SECURITY DEFINER helpers with fixed `search_path = public` and restricted
--   EXECUTE grants, while preserving all multi-tenant, active-member,
--   personal-task privacy, and restricted-project isolation rules.
-- ============================================================================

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

DROP POLICY IF EXISTS "tasks_insert_contributors" ON public.tasks;
CREATE POLICY "tasks_insert_contributors"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('admin', 'project_manager', 'team_member')
    AND (
      project_id IS NULL
      OR public.can_contribute_to_project(project_id)
    )
  );

NOTIFY pgrst, 'reload schema';
