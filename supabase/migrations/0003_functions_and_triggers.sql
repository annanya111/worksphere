-- ============================================================================
-- WorkSphere Migration 0003: Functions, Triggers & Transactional RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Auto-create profile when a new Supabase Auth user signs up
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, department, job_title)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'department'), ''), 'General'),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'job_title'), ''), 'Team Member')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Enforce Task Workspace Integrity, Completed Timestamp & Approval Guard
-- ----------------------------------------------------------------------------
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
  SELECT workspace_id INTO v_project_ws
  FROM public.projects
  WHERE id = NEW.project_id;

  IF v_project_ws IS NULL THEN
    RAISE EXCEPTION 'Referenced project does not exist.';
  END IF;

  -- Always keep task.workspace_id aligned with parent project
  NEW.workspace_id := v_project_ws;

  -- Automatically maintain completed_at timestamp
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
    NEW.completed_at := now();
  ELSIF NEW.status <> 'completed' THEN
    NEW.completed_at := NULL;
  END IF;

  -- Enforce review workflow integrity for authenticated client requests
  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL AND OLD.status IS DISTINCT FROM NEW.status THEN
    v_via_rpc := current_setting('app.review_rpc', true);
    v_is_manager := public.can_manage_project(NEW.project_id);

    -- Only Admin / Project Manager (or review_task_decision RPC) can mark Completed
    IF NEW.status = 'completed' AND NOT v_is_manager AND COALESCE(v_via_rpc, '') <> 'true' THEN
      RAISE EXCEPTION 'Only an authorized reviewer (Project Manager or Admin) can approve and complete tasks.';
    END IF;

    -- Leaving under_review requires review_task_decision or manager/admin authority
    IF OLD.status = 'under_review' AND NEW.status <> 'under_review' AND NOT v_is_manager AND COALESCE(v_via_rpc, '') <> 'true' THEN
      RAISE EXCEPTION 'Tasks under review can only be approved or returned by an authorized reviewer.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_enforce_rules ON public.tasks;
CREATE TRIGGER trg_tasks_enforce_rules
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_task_rules();

-- ----------------------------------------------------------------------------
-- 3. Notify Assignee on Task Assignment / Reassignment
-- ----------------------------------------------------------------------------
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
      '/projects/' || NEW.project_id::text || '?task=' || NEW.id::text
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_notify_assignment ON public.tasks;
CREATE TRIGGER trg_tasks_notify_assignment
  AFTER INSERT OR UPDATE OF assignee_id ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_assignment();

-- ----------------------------------------------------------------------------
-- 4. RPC: Submit Task for Review (Team Member / Contributor)
-- ----------------------------------------------------------------------------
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

  IF NOT public.can_contribute_to_project(v_task.project_id) THEN
    RAISE EXCEPTION 'You do not have permission to submit this task for review.';
  END IF;

  IF v_task.status = 'completed' THEN
    RAISE EXCEPTION 'Completed tasks cannot be re-submitted without reopening.';
  END IF;

  SELECT COALESCE(v_task.reviewer_id, p.manager_id) INTO v_target_reviewer
  FROM public.projects p WHERE p.id = v_task.project_id;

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
      '/projects/' || v_task.project_id::text || '?task=' || v_task.id::text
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

-- ----------------------------------------------------------------------------
-- 5. RPC: Review Task Decision (Approve -> Completed | Request Changes -> In Progress)
-- ----------------------------------------------------------------------------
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
BEGIN
  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Invalid review decision. Must be approved or changes_requested.';
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found.';
  END IF;

  IF NOT public.can_manage_project(v_task.project_id) THEN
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
      '/projects/' || v_task.project_id::text || '?task=' || v_task.id::text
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

-- ----------------------------------------------------------------------------
-- 6. RPC: Transactional Create Project with Initial Tasks (Templates / AI)
-- ----------------------------------------------------------------------------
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
    COALESCE(p_manager_id, auth.uid()),
    auth.uid(),
    p_template_key
  )
  RETURNING * INTO v_project;

  -- Ensure manager and creator are project members
  INSERT INTO public.project_members (project_id, user_id, project_role)
  VALUES (v_project.id, COALESCE(p_manager_id, auth.uid()), 'lead')
  ON CONFLICT (project_id, user_id) DO NOTHING;

  IF p_member_ids IS NOT NULL THEN
    FOREACH v_uid IN ARRAY p_member_ids LOOP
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
        COALESCE(NULLIF(v_task_item->>'reviewer_id', '')::uuid, COALESCE(p_manager_id, auth.uid())),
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
