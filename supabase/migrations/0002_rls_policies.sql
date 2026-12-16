-- ============================================================================
-- WorkSphere Migration 0002: Row Level Security (RLS) & RBAC Helper Functions
-- ============================================================================

-- Enable RLS across all domain tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_templates ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- SECURITY DEFINER Helper Functions (Avoid recursive RLS lookups)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_workspace_member(ws_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = ws_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.get_workspace_role(ws_id uuid)
RETURNS public.workspace_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.workspace_members
  WHERE workspace_id = ws_id AND user_id = auth.uid()
  LIMIT 1;
$$;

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
        wm.role = 'admin'
        OR p.manager_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = auth.uid()
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_project(proj_id uuid)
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
        wm.role = 'admin'
        OR (
          wm.role = 'project_manager'
          AND (
            p.manager_id = auth.uid()
            OR EXISTS (
              SELECT 1 FROM public.project_members pm
              WHERE pm.project_id = p.id AND pm.user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_contribute_to_project(proj_id uuid)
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
      AND wm.role IN ('admin', 'project_manager', 'team_member')
      AND (
        wm.role = 'admin'
        OR p.manager_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = auth.uid() AND pm.project_role <> 'observer'
        )
      )
  );
$$;

-- ----------------------------------------------------------------------------
-- Policies: profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_members wm1
      JOIN public.workspace_members wm2 ON wm1.workspace_id = wm2.workspace_id
      WHERE wm1.user_id = auth.uid() AND wm2.user_id = profiles.id
    )
  );

CREATE POLICY "profiles_update_self"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- Policies: workspaces
-- ----------------------------------------------------------------------------
CREATE POLICY "workspaces_select_member"
  ON public.workspaces FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(id));

CREATE POLICY "workspaces_insert_authenticated"
  ON public.workspaces FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "workspaces_update_admin"
  ON public.workspaces FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(id) = 'admin')
  WITH CHECK (public.get_workspace_role(id) = 'admin');

CREATE POLICY "workspaces_delete_admin"
  ON public.workspaces FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: workspace_members
-- ----------------------------------------------------------------------------
CREATE POLICY "workspace_members_select"
  ON public.workspace_members FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY "workspace_members_insert_admin"
  ON public.workspace_members FOR INSERT
  TO authenticated
  WITH CHECK (public.get_workspace_role(workspace_id) = 'admin');

CREATE POLICY "workspace_members_update_admin"
  ON public.workspace_members FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin')
  WITH CHECK (public.get_workspace_role(workspace_id) = 'admin');

CREATE POLICY "workspace_members_delete_admin"
  ON public.workspace_members FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: projects
-- ----------------------------------------------------------------------------
CREATE POLICY "projects_select_accessible"
  ON public.projects FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(id));

CREATE POLICY "projects_insert_admin_or_pm"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('admin', 'project_manager')
  );

CREATE POLICY "projects_update_manager_or_admin"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (public.can_manage_project(id))
  WITH CHECK (public.can_manage_project(id));

CREATE POLICY "projects_delete_admin"
  ON public.projects FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: project_members
-- ----------------------------------------------------------------------------
CREATE POLICY "project_members_select"
  ON public.project_members FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

CREATE POLICY "project_members_write_managers"
  ON public.project_members FOR ALL
  TO authenticated
  USING (public.can_manage_project(project_id))
  WITH CHECK (public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: tasks
-- ----------------------------------------------------------------------------
CREATE POLICY "tasks_select_accessible"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

CREATE POLICY "tasks_insert_managers"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (public.can_manage_project(project_id));

CREATE POLICY "tasks_update_contributors"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (public.can_contribute_to_project(project_id))
  WITH CHECK (public.can_contribute_to_project(project_id));

CREATE POLICY "tasks_delete_managers"
  ON public.tasks FOR DELETE
  TO authenticated
  USING (public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: subtasks
-- ----------------------------------------------------------------------------
CREATE POLICY "subtasks_select"
  ON public.subtasks FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = subtasks.task_id AND public.is_project_accessible(t.project_id)
    )
  );

CREATE POLICY "subtasks_write_contributors"
  ON public.subtasks FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = subtasks.task_id AND public.can_contribute_to_project(t.project_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = subtasks.task_id AND public.can_contribute_to_project(t.project_id)
    )
  );

-- ----------------------------------------------------------------------------
-- Policies: task_comments
-- ----------------------------------------------------------------------------
CREATE POLICY "task_comments_select"
  ON public.task_comments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_comments.task_id AND public.is_project_accessible(t.project_id)
    )
  );

CREATE POLICY "task_comments_insert"
  ON public.task_comments FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_comments.task_id AND public.can_contribute_to_project(t.project_id)
    )
  );

CREATE POLICY "task_comments_update_author"
  ON public.task_comments FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

CREATE POLICY "task_comments_delete_author_or_manager"
  ON public.task_comments FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_comments.task_id AND public.can_manage_project(t.project_id)
    )
  );

-- ----------------------------------------------------------------------------
-- Policies: progress_updates
-- ----------------------------------------------------------------------------
CREATE POLICY "progress_updates_select"
  ON public.progress_updates FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

CREATE POLICY "progress_updates_insert"
  ON public.progress_updates FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_contribute_to_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: project_discussions
-- ----------------------------------------------------------------------------
CREATE POLICY "project_discussions_select"
  ON public.project_discussions FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

CREATE POLICY "project_discussions_insert"
  ON public.project_discussions FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_contribute_to_project(project_id));

CREATE POLICY "project_discussions_update_author"
  ON public.project_discussions FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

CREATE POLICY "project_discussions_delete_author_or_manager"
  ON public.project_discussions FOR DELETE
  TO authenticated
  USING (author_id = auth.uid() OR public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: documents
-- ----------------------------------------------------------------------------
CREATE POLICY "documents_select"
  ON public.documents FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

CREATE POLICY "documents_insert"
  ON public.documents FOR INSERT
  TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND public.can_contribute_to_project(project_id));

CREATE POLICY "documents_update_uploader_or_manager"
  ON public.documents FOR UPDATE
  TO authenticated
  USING (
    (uploaded_by = auth.uid() AND public.can_contribute_to_project(project_id))
    OR public.can_manage_project(project_id)
  )
  WITH CHECK (
    (uploaded_by = auth.uid() AND public.can_contribute_to_project(project_id))
    OR public.can_manage_project(project_id)
  );

CREATE POLICY "documents_delete_uploader_or_manager"
  ON public.documents FOR DELETE
  TO authenticated
  USING (
    (uploaded_by = auth.uid() AND public.can_contribute_to_project(project_id))
    OR public.can_manage_project(project_id)
  );

-- ----------------------------------------------------------------------------
-- Policies: task_reviews
-- ----------------------------------------------------------------------------
CREATE POLICY "task_reviews_select"
  ON public.task_reviews FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_reviews.task_id AND public.is_project_accessible(t.project_id)
    )
  );

-- Note: Direct inserts to task_reviews are restricted to RPCs (submit_task_for_review / review_task_decision)
-- or managers/admins within authorized projects.
CREATE POLICY "task_reviews_insert_managers"
  ON public.task_reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_reviews.task_id AND public.can_manage_project(t.project_id)
    )
  );

-- ----------------------------------------------------------------------------
-- Policies: notifications
-- ----------------------------------------------------------------------------
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id));

CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "notifications_insert_workspace_member"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND public.get_workspace_role(workspace_id) <> 'viewer'
  );

-- ----------------------------------------------------------------------------
-- Policies: activity_logs
-- ----------------------------------------------------------------------------
CREATE POLICY "activity_logs_select_member"
  ON public.activity_logs FOR SELECT
  TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (project_id IS NULL OR public.is_project_accessible(project_id))
  );

CREATE POLICY "activity_logs_insert_contributor"
  ON public.activity_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND public.get_workspace_role(workspace_id) <> 'viewer'
  );

-- ----------------------------------------------------------------------------
-- Policies: project_templates
-- ----------------------------------------------------------------------------
CREATE POLICY "project_templates_select"
  ON public.project_templates FOR SELECT
  TO authenticated
  USING (is_system = true OR public.is_workspace_member(workspace_id));

CREATE POLICY "project_templates_manage_admin_pm"
  ON public.project_templates FOR ALL
  TO authenticated
  USING (
    workspace_id IS NOT NULL
    AND public.get_workspace_role(workspace_id) IN ('admin', 'project_manager')
  )
  WITH CHECK (
    workspace_id IS NOT NULL
    AND public.get_workspace_role(workspace_id) IN ('admin', 'project_manager')
  );
