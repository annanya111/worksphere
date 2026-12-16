-- ============================================================================
-- WorkSphere Migration 0012: Complete Mandatory Assignment Fixes
-- (Idempotent — safe on databases with migrations 0001..0010 applied,
--  whether or not 0011 was run separately.)
-- ============================================================================
-- Includes:
--   1. Fix INSERT ... RETURNING RLS snapshot trap on projects & tasks
--   2. Harden create_project_with_tasks & project_members against cross-company
--      or inactive member assignment
--   3. Add structured fields (title, work_completed, blockers, next_steps) to
--      progress_updates + contributor project RLS checks
--   4. Harden private storage.objects folder prefix <-> workspace_id matching
-- ============================================================================

-- 1. Row-column RLS helpers for projects & tasks (prevents 42501 on INSERT ... RETURNING)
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

-- 2. Prevent cross-company or inactive user assignments into project_members
CREATE OR REPLACE FUNCTION public.guard_project_member_same_workspace()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws_id uuid;
BEGIN
  SELECT workspace_id INTO v_ws_id
  FROM public.projects
  WHERE id = NEW.project_id;

  IF v_ws_id IS NULL THEN
    RAISE EXCEPTION 'Referenced project does not exist.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles p ON p.id = wm.user_id
    WHERE wm.workspace_id = v_ws_id
      AND wm.user_id = NEW.user_id
      AND wm.is_active = true
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'Only active members of this company workspace can be assigned to the project.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_project_member_workspace ON public.project_members;
CREATE TRIGGER trg_guard_project_member_workspace
  BEFORE INSERT OR UPDATE ON public.project_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_project_member_same_workspace();

-- Harden transactional create_project_with_tasks RPC for manager + member allocation
CREATE OR REPLACE FUNCTION public.create_project_with_tasks(
  p_workspace_id uuid,
  p_name text,
  p_description text,
  p_priority public.task_priority DEFAULT 'medium',
  p_start_date date DEFAULT CURRENT_DATE,
  p_end_date date DEFAULT NULL,
  p_manager_id uuid DEFAULT NULL,
  p_template_key text DEFAULT NULL,
  p_member_ids uuid[] DEFAULT '{}',
  p_tasks jsonb DEFAULT '[]'::jsonb
)
RETURNS public.projects
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project public.projects;
  v_manager_id uuid;
  v_task_item jsonb;
  v_subtask_title text;
  v_created_task public.tasks;
  v_uid uuid;
  v_pos integer := 0;
  v_sub_pos integer := 0;
BEGIN
  IF public.get_workspace_role(p_workspace_id) NOT IN ('admin', 'project_manager') THEN
    RAISE EXCEPTION 'Only Admins or Project Managers can create projects.';
  END IF;

  v_manager_id := COALESCE(p_manager_id, auth.uid());

  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles p ON p.id = wm.user_id
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = v_manager_id
      AND wm.is_active = true
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected project manager is not an active member of this workspace.';
  END IF;

  INSERT INTO public.projects (
    workspace_id, name, description, status, priority, start_date, end_date,
    manager_id, created_by, template_key
  )
  VALUES (
    p_workspace_id,
    p_name,
    COALESCE(p_description, ''),
    'active',
    p_priority,
    p_start_date,
    p_end_date,
    v_manager_id,
    auth.uid(),
    p_template_key
  )
  RETURNING * INTO v_project;

  -- Ensure selected manager is a 'lead' project member
  INSERT INTO public.project_members (project_id, user_id, project_role)
  VALUES (v_project.id, v_manager_id, 'lead')
  ON CONFLICT (project_id, user_id) DO UPDATE SET project_role = 'lead';

  -- Ensure every selected member belongs actively to this workspace
  IF p_member_ids IS NOT NULL THEN
    FOREACH v_uid IN ARRAY p_member_ids LOOP
      IF v_uid IS NULL OR v_uid = v_manager_id THEN
        CONTINUE;
      END IF;
      IF NOT EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        JOIN public.profiles p ON p.id = wm.user_id
        WHERE wm.workspace_id = p_workspace_id
          AND wm.user_id = v_uid
          AND wm.is_active = true
          AND p.is_active = true
      ) THEN
        RAISE EXCEPTION 'All assigned project members must be active members of the same company workspace.';
      END IF;

      INSERT INTO public.project_members (project_id, user_id, project_role)
      VALUES (v_project.id, v_uid, 'contributor')
      ON CONFLICT (project_id, user_id) DO NOTHING;
    END LOOP;
  END IF;

  -- Insert optional initial tasks + subtasks atomically
  IF p_tasks IS NOT NULL AND jsonb_typeof(p_tasks) = 'array' THEN
    FOR v_task_item IN SELECT * FROM jsonb_array_elements(p_tasks) LOOP
      v_pos := v_pos + 1;
      INSERT INTO public.tasks (
        workspace_id, project_id, title, description, status, priority,
        start_date, due_date, labels, position, assignee_id, reviewer_id, created_by
      )
      VALUES (
        p_workspace_id,
        v_project.id,
        v_task_item->>'title',
        COALESCE(v_task_item->>'description', ''),
        COALESCE((v_task_item->>'status')::public.task_status, 'todo'),
        COALESCE((v_task_item->>'priority')::public.task_priority, 'medium'),
        NULLIF(v_task_item->>'start_date', '')::date,
        NULLIF(v_task_item->>'due_date', '')::date,
        COALESCE(
          ARRAY(SELECT jsonb_array_elements_text(v_task_item->'labels')),
          '{}'::text[]
        ),
        v_pos * 100,
        NULLIF(v_task_item->>'assignee_id', '')::uuid,
        COALESCE(NULLIF(v_task_item->>'reviewer_id', '')::uuid, v_manager_id),
        auth.uid()
      )
      RETURNING * INTO v_created_task;

      IF v_task_item ? 'subtasks' AND jsonb_typeof(v_task_item->'subtasks') = 'array' THEN
        v_sub_pos := 0;
        FOR v_subtask_title IN SELECT jsonb_array_elements_text(v_task_item->'subtasks') LOOP
          v_sub_pos := v_sub_pos + 1;
          INSERT INTO public.subtasks (task_id, title, position)
          VALUES (v_created_task.id, v_subtask_title, v_sub_pos * 10);
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.activity_logs (workspace_id, project_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_workspace_id,
    v_project.id,
    auth.uid(),
    'project_created',
    'project',
    v_project.id,
    jsonb_build_object('name', v_project.name, 'template_key', p_template_key)
  );

  RETURN v_project;
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_with_tasks(
  uuid, text, text, public.task_priority, date, date, uuid, text, uuid[], jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project_with_tasks(
  uuid, text, text, public.task_priority, date, date, uuid, text, uuid[], jsonb
) TO authenticated;

-- 3. Structured fields for Progress Updates + tight contributor RLS
ALTER TABLE public.progress_updates
  ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS work_completed text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS blockers text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS next_steps text NOT NULL DEFAULT '';

DROP POLICY IF EXISTS "progress_updates_insert" ON public.progress_updates;
CREATE POLICY "progress_updates_insert"
  ON public.progress_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.get_workspace_role(workspace_id) IN ('admin', 'project_manager', 'team_member')
    AND (project_id IS NULL OR public.can_contribute_to_project(project_id))
    AND (task_id IS NULL OR public.can_modify_task(task_id))
  );

DROP POLICY IF EXISTS "progress_updates_delete_author_or_manager" ON public.progress_updates;
CREATE POLICY "progress_updates_delete_author_or_manager"
  ON public.progress_updates FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR (project_id IS NOT NULL AND public.can_manage_project(project_id))
    OR public.get_workspace_role(workspace_id) = 'admin'
  );

-- 4. Tighten private storage path checks (prevent workspace folder spoofing)
DROP POLICY IF EXISTS "project_docs_select" ON storage.objects;
CREATE POLICY "project_docs_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = ((storage.foldername(name))[2])::uuid
        AND p.workspace_id = ((storage.foldername(name))[1])::uuid
    )
    AND public.is_project_accessible(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS "project_docs_insert" ON storage.objects;
CREATE POLICY "project_docs_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = ((storage.foldername(name))[2])::uuid
        AND p.workspace_id = ((storage.foldername(name))[1])::uuid
    )
    AND public.can_contribute_to_project(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS "project_docs_delete" ON storage.objects;
CREATE POLICY "project_docs_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = ((storage.foldername(name))[2])::uuid
        AND p.workspace_id = ((storage.foldername(name))[1])::uuid
    )
    AND (
      owner = auth.uid()
      OR public.can_manage_project(((storage.foldername(name))[2])::uuid)
    )
  );

NOTIFY pgrst, 'reload schema';
