-- ============================================================================
-- WorkSphere Consolidated Database Setup (Migrations 0001 through 0011)
-- Generated strictly from supabase/migrations/0001..0011 in dependency order.
-- Zero mock data, zero demo seeds, RLS enabled on all tables & Storage.
-- Safe / idempotent for clean or partially initialized Supabase projects.
-- ============================================================================

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0001_initial_schema.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0001: Initial Normalized PostgreSQL Schema
-- Organization: Suro Bharati Sangeet Kala Kendra
-- ============================================================================

-- Custom Enum Types
DO $$ BEGIN
  CREATE TYPE public.workspace_role AS ENUM ('admin', 'project_manager', 'team_member', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.project_status AS ENUM ('active', 'on_hold', 'completed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM ('todo', 'in_progress', 'under_review', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.review_decision AS ENUM ('submitted', 'approved', 'changes_requested');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Shared updated_at Trigger Function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  avatar_url text,
  department text DEFAULT 'General',
  job_title text DEFAULT 'Team Member',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. workspaces
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]+$'),
  description text DEFAULT '',
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. workspace_members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.workspace_role NOT NULL DEFAULT 'team_member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 4. projects
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  description text NOT NULL DEFAULT '',
  status public.project_status NOT NULL DEFAULT 'active',
  priority public.task_priority NOT NULL DEFAULT 'medium',
  start_date date,
  end_date date,
  manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  template_key text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_projects_dates CHECK (
    end_date IS NULL OR start_date IS NULL OR end_date >= start_date
  )
);

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. project_members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_role text NOT NULL DEFAULT 'contributor' CHECK (project_role IN ('lead', 'contributor', 'observer')),
  added_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 6. tasks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  description text NOT NULL DEFAULT '',
  status public.task_status NOT NULL DEFAULT 'todo',
  priority public.task_priority NOT NULL DEFAULT 'medium',
  start_date date,
  due_date date,
  labels text[] NOT NULL DEFAULT '{}',
  position integer NOT NULL DEFAULT 0,
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_tasks_dates CHECK (
    due_date IS NULL OR start_date IS NULL OR due_date >= start_date
  )
);

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. subtasks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 1),
  is_completed boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. task_comments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.task_comments(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_task_comments_updated_at ON public.task_comments;
CREATE TRIGGER trg_task_comments_updated_at
  BEFORE UPDATE ON public.task_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. progress_updates
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.progress_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  summary text NOT NULL CHECK (char_length(trim(summary)) >= 2),
  percent_complete integer NOT NULL DEFAULT 0 CHECK (percent_complete BETWEEN 0 AND 100),
  status_snapshot public.task_status,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. project_discussions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_discussions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.project_discussions(id) ON DELETE CASCADE,
  title text,
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_project_discussions_updated_at ON public.project_discussions;
CREATE TRIGGER trg_project_discussions_updated_at
  BEFORE UPDATE ON public.project_discussions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. documents
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 1),
  category text NOT NULL DEFAULT 'General' CHECK (category IN ('General', 'Planning', 'Event', 'Finance', 'Academic', 'Design', 'Report')),
  storage_path text UNIQUE NOT NULL,
  mime_type text NOT NULL CHECK (
    mime_type IN (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/png',
      'image/jpeg'
    )
  ),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
CREATE TRIGGER trg_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. task_reviews
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  submitted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision public.review_decision NOT NULL,
  feedback text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 13. notifications (In-App Persistent Notifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  link_path text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 14. activity_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 15. project_templates
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  key text NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  default_tasks jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, key)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_system_template_key
  ON public.project_templates (key)
  WHERE workspace_id IS NULL;

-- ----------------------------------------------------------------------------
-- Performance & RLS Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_ws ON public.workspace_members (user_id, workspace_id);
CREATE INDEX IF NOT EXISTS idx_projects_ws_status ON public.projects (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON public.project_members (user_id, project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_ws_status_due ON public.tasks (workspace_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_project_status_pos ON public.tasks (project_id, status, position);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON public.tasks (assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_subtasks_task ON public.subtasks (task_id, position);
CREATE INDEX IF NOT EXISTS idx_task_comments_task ON public.task_comments (task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_progress_updates_project ON public.progress_updates (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_discussions_project ON public.project_discussions (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_project_cat ON public.documents (project_id, category);
CREATE INDEX IF NOT EXISTS idx_task_reviews_task ON public.task_reviews (task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_ws_created ON public.activity_logs (workspace_id, created_at DESC);

-- Enable Realtime on collaborative tables (safe if publication exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_comments; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.progress_updates; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.project_discussions; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0002_rls_policies.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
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
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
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

DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- Policies: workspaces
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "workspaces_select_member" ON public.workspaces;
CREATE POLICY "workspaces_select_member"
  ON public.workspaces FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(id));

DROP POLICY IF EXISTS "workspaces_insert_authenticated" ON public.workspaces;
CREATE POLICY "workspaces_insert_authenticated"
  ON public.workspaces FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "workspaces_update_admin" ON public.workspaces;
CREATE POLICY "workspaces_update_admin"
  ON public.workspaces FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(id) = 'admin')
  WITH CHECK (public.get_workspace_role(id) = 'admin');

DROP POLICY IF EXISTS "workspaces_delete_admin" ON public.workspaces;
CREATE POLICY "workspaces_delete_admin"
  ON public.workspaces FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: workspace_members
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "workspace_members_select" ON public.workspace_members;
CREATE POLICY "workspace_members_select"
  ON public.workspace_members FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "workspace_members_insert_admin" ON public.workspace_members;
CREATE POLICY "workspace_members_insert_admin"
  ON public.workspace_members FOR INSERT
  TO authenticated
  WITH CHECK (public.get_workspace_role(workspace_id) = 'admin');

DROP POLICY IF EXISTS "workspace_members_update_admin" ON public.workspace_members;
CREATE POLICY "workspace_members_update_admin"
  ON public.workspace_members FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin')
  WITH CHECK (public.get_workspace_role(workspace_id) = 'admin');

DROP POLICY IF EXISTS "workspace_members_delete_admin" ON public.workspace_members;
CREATE POLICY "workspace_members_delete_admin"
  ON public.workspace_members FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: projects
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "projects_select_accessible" ON public.projects;
CREATE POLICY "projects_select_accessible"
  ON public.projects FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(id));

DROP POLICY IF EXISTS "projects_insert_admin_or_pm" ON public.projects;
CREATE POLICY "projects_insert_admin_or_pm"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_workspace_role(workspace_id) IN ('admin', 'project_manager')
  );

DROP POLICY IF EXISTS "projects_update_manager_or_admin" ON public.projects;
CREATE POLICY "projects_update_manager_or_admin"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (public.can_manage_project(id))
  WITH CHECK (public.can_manage_project(id));

DROP POLICY IF EXISTS "projects_delete_admin" ON public.projects;
CREATE POLICY "projects_delete_admin"
  ON public.projects FOR DELETE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) = 'admin');

-- ----------------------------------------------------------------------------
-- Policies: project_members
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "project_members_select" ON public.project_members;
CREATE POLICY "project_members_select"
  ON public.project_members FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

DROP POLICY IF EXISTS "project_members_write_managers" ON public.project_members;
CREATE POLICY "project_members_write_managers"
  ON public.project_members FOR ALL
  TO authenticated
  USING (public.can_manage_project(project_id))
  WITH CHECK (public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: tasks
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "tasks_select_accessible" ON public.tasks;
CREATE POLICY "tasks_select_accessible"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

DROP POLICY IF EXISTS "tasks_insert_managers" ON public.tasks;
CREATE POLICY "tasks_insert_managers"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (public.can_manage_project(project_id));

DROP POLICY IF EXISTS "tasks_update_contributors" ON public.tasks;
CREATE POLICY "tasks_update_contributors"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (public.can_contribute_to_project(project_id))
  WITH CHECK (public.can_contribute_to_project(project_id));

DROP POLICY IF EXISTS "tasks_delete_managers" ON public.tasks;
CREATE POLICY "tasks_delete_managers"
  ON public.tasks FOR DELETE
  TO authenticated
  USING (public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: subtasks
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "subtasks_select" ON public.subtasks;
CREATE POLICY "subtasks_select"
  ON public.subtasks FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = subtasks.task_id AND public.is_project_accessible(t.project_id)
    )
  );

DROP POLICY IF EXISTS "subtasks_write_contributors" ON public.subtasks;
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
DROP POLICY IF EXISTS "task_comments_select" ON public.task_comments;
CREATE POLICY "task_comments_select"
  ON public.task_comments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_comments.task_id AND public.is_project_accessible(t.project_id)
    )
  );

DROP POLICY IF EXISTS "task_comments_insert" ON public.task_comments;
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

DROP POLICY IF EXISTS "task_comments_update_author" ON public.task_comments;
CREATE POLICY "task_comments_update_author"
  ON public.task_comments FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "task_comments_delete_author_or_manager" ON public.task_comments;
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
DROP POLICY IF EXISTS "progress_updates_select" ON public.progress_updates;
CREATE POLICY "progress_updates_select"
  ON public.progress_updates FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

DROP POLICY IF EXISTS "progress_updates_insert" ON public.progress_updates;
CREATE POLICY "progress_updates_insert"
  ON public.progress_updates FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_contribute_to_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: project_discussions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "project_discussions_select" ON public.project_discussions;
CREATE POLICY "project_discussions_select"
  ON public.project_discussions FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

DROP POLICY IF EXISTS "project_discussions_insert" ON public.project_discussions;
CREATE POLICY "project_discussions_insert"
  ON public.project_discussions FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_contribute_to_project(project_id));

DROP POLICY IF EXISTS "project_discussions_update_author" ON public.project_discussions;
CREATE POLICY "project_discussions_update_author"
  ON public.project_discussions FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "project_discussions_delete_author_or_manager" ON public.project_discussions;
CREATE POLICY "project_discussions_delete_author_or_manager"
  ON public.project_discussions FOR DELETE
  TO authenticated
  USING (author_id = auth.uid() OR public.can_manage_project(project_id));

-- ----------------------------------------------------------------------------
-- Policies: documents
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "documents_select" ON public.documents;
CREATE POLICY "documents_select"
  ON public.documents FOR SELECT
  TO authenticated
  USING (public.is_project_accessible(project_id));

DROP POLICY IF EXISTS "documents_insert" ON public.documents;
CREATE POLICY "documents_insert"
  ON public.documents FOR INSERT
  TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND public.can_contribute_to_project(project_id));

DROP POLICY IF EXISTS "documents_update_uploader_or_manager" ON public.documents;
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

DROP POLICY IF EXISTS "documents_delete_uploader_or_manager" ON public.documents;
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
DROP POLICY IF EXISTS "task_reviews_select" ON public.task_reviews;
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
DROP POLICY IF EXISTS "task_reviews_insert_managers" ON public.task_reviews;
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
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_insert_workspace_member" ON public.notifications;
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
DROP POLICY IF EXISTS "activity_logs_select_member" ON public.activity_logs;
CREATE POLICY "activity_logs_select_member"
  ON public.activity_logs FOR SELECT
  TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (project_id IS NULL OR public.is_project_accessible(project_id))
  );

DROP POLICY IF EXISTS "activity_logs_insert_contributor" ON public.activity_logs;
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
DROP POLICY IF EXISTS "project_templates_select" ON public.project_templates;
CREATE POLICY "project_templates_select"
  ON public.project_templates FOR SELECT
  TO authenticated
  USING (is_system = true OR public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "project_templates_manage_admin_pm" ON public.project_templates;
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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0003_functions_and_triggers.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0004_storage_policies.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0004: Private Supabase Storage Bucket & Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-documents',
  'project-documents',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage path format: <workspace_id>/<project_id>/<uuid>-<sanitized_filename>
-- (storage.foldername(name))[1] = workspace_id
-- (storage.foldername(name))[2] = project_id

DROP POLICY IF EXISTS "project_docs_select" ON storage.objects;
CREATE POLICY "project_docs_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND public.is_project_accessible(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS "project_docs_insert" ON storage.objects;
CREATE POLICY "project_docs_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND public.can_contribute_to_project(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS "project_docs_delete" ON storage.objects;
CREATE POLICY "project_docs_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'project-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (
      owner = auth.uid()
      OR public.can_manage_project(((storage.foldername(name))[2])::uuid)
    )
  );

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0005_grants_and_hardening.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0005: Workspace Creation RPC & Privilege Hardening
-- ============================================================================

-- Atomic workspace creation so the creator is simultaneously registered as 'admin'
-- without opening workspace_members INSERT to non-admins.
CREATE OR REPLACE FUNCTION public.create_workspace_for_user(
  p_name text,
  p_description text DEFAULT ''
)
RETURNS public.workspaces
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ws public.workspaces;
  v_slug text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a workspace.';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Workspace name must be at least 2 characters.';
  END IF;

  v_slug := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  IF v_slug = '' THEN
    v_slug := 'workspace';
  END IF;
  v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.workspaces (name, slug, description, is_demo, created_by)
  VALUES (trim(p_name), v_slug, COALESCE(trim(p_description), ''), false, v_uid)
  RETURNING * INTO v_ws;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_ws.id, v_uid, 'admin');

  INSERT INTO public.activity_logs (workspace_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_ws.id,
    v_uid,
    'workspace_created',
    'workspace',
    v_ws.id,
    jsonb_build_object('name', v_ws.name)
  );

  RETURN v_ws;
END;
$$;

-- Tighten function execution privileges (revoke PUBLIC/anon default EXECUTE)
REVOKE ALL ON FUNCTION public.submit_task_for_review(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_task_for_review(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.review_task_decision(uuid, public.review_decision, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_task_decision(uuid, public.review_decision, text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_project_with_tasks(
  uuid, text, text, public.task_priority, date, date, uuid, text, uuid[], jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project_with_tasks(
  uuid, text, text, public.task_priority, date, date, uuid, text, uuid[], jsonb
) TO authenticated;

DO $$
BEGIN
  IF to_regprocedure('public.provision_demo_workspace()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.provision_demo_workspace() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.provision_demo_workspace() TO authenticated;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.create_workspace_for_user(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace_for_user(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_workspace_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workspace_role(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_project_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_project_accessible(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.can_manage_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_project(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.can_contribute_to_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_contribute_to_project(uuid) TO authenticated;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0006_task_progress_and_templates.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0006: Task Progress Percentage & Template Seed Polish
-- ============================================================================

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS progress_percent integer NOT NULL DEFAULT 0
  CHECK (progress_percent BETWEEN 0 AND 100);

-- Keep progress_percent = 100 when completed
CREATE OR REPLACE FUNCTION public.sync_task_progress_on_complete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'completed' THEN
    NEW.progress_percent := 100;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_sync_progress ON public.tasks;
CREATE TRIGGER trg_tasks_sync_progress
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.sync_task_progress_on_complete();

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0007_shared_tasks_collaboration.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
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
DROP POLICY IF EXISTS "task_assignees_select" ON public.task_assignees;
CREATE POLICY "task_assignees_select"
  ON public.task_assignees FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

DROP POLICY IF EXISTS "task_assignees_write" ON public.task_assignees;
CREATE POLICY "task_assignees_write"
  ON public.task_assignees FOR ALL
  TO authenticated
  USING (public.can_modify_task(task_id))
  WITH CHECK (public.can_modify_task(task_id));

-- Policies for task_watchers
DROP POLICY IF EXISTS "task_watchers_select" ON public.task_watchers;
CREATE POLICY "task_watchers_select"
  ON public.task_watchers FOR SELECT
  TO authenticated
  USING (public.is_task_accessible(task_id));

DROP POLICY IF EXISTS "task_watchers_manage_self" ON public.task_watchers;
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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0008_multi_tenant_company_auth.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0008: Multi-Tenant Company Architecture,
-- Admin-Controlled Employee Provisioning, Activation Enforcement & Tenant Isolation
-- ============================================================================

-- 1. Company profile & settings columns on workspaces
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS industry text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT '';

-- 2. Account activation & first-login password-change requirement
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_workspace_members_active_lookup
  ON public.workspace_members (workspace_id, user_id, is_active, role);

-- 3. Remove public demo workspace provisioning & unrestricted workspace creation
DROP FUNCTION IF EXISTS public.provision_demo_workspace();
DROP POLICY IF EXISTS "workspaces_insert_authenticated" ON public.workspaces;

-- Restrict workspace inserts exclusively to service-role / trusted backend provisioning
DROP POLICY IF EXISTS "workspaces_insert_service_role_only" ON public.workspaces;
CREATE POLICY "workspaces_insert_service_role_only"
  ON public.workspaces FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Allow company Admins to update their own company profile/settings
DROP POLICY IF EXISTS "workspaces_update_admin" ON public.workspaces;
CREATE POLICY "workspaces_update_admin"
  ON public.workspaces FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(id) = 'admin')
  WITH CHECK (public.get_workspace_role(id) = 'admin');

-- 4. Update handle_new_user trigger safely
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    department,
    job_title,
    is_active,
    must_change_password
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'department'), ''), 'General'),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'job_title'), ''), 'Employee'),
    true,
    COALESCE((NEW.raw_user_meta_data->>'must_change_password')::boolean, false)
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name);
  RETURN NEW;
END;
$$;

-- 5. Active-membership & active-profile enforcement across ALL RLS helper functions
-- Deactivated employees immediately lose access even if they hold an unexpired JWT.
CREATE OR REPLACE FUNCTION public.is_workspace_member(ws_id uuid)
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
    WHERE wm.workspace_id = ws_id
      AND wm.user_id = auth.uid()
      AND wm.is_active = true
      AND prof.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.get_workspace_role(ws_id uuid)
RETURNS public.workspace_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT wm.role
  FROM public.workspace_members wm
  JOIN public.profiles prof ON prof.id = wm.user_id
  WHERE wm.workspace_id = ws_id
    AND wm.user_id = auth.uid()
    AND wm.is_active = true
    AND prof.is_active = true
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
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE p.id = proj_id
      AND wm.is_active = true
      AND prof.is_active = true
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
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE p.id = proj_id
      AND wm.is_active = true
      AND prof.is_active = true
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
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE p.id = proj_id
      AND wm.is_active = true
      AND prof.is_active = true
      AND wm.role IN ('admin', 'project_manager', 'team_member')
      AND (
        p.is_restricted = false
        OR wm.role = 'admin'
        OR p.manager_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = auth.uid() AND pm.project_role <> 'observer'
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
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE t.id = p_task_id
      AND wm.is_active = true
      AND prof.is_active = true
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
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE t.id = p_task_id
      AND wm.is_active = true
      AND prof.is_active = true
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

-- 6. Strict multi-tenant profile isolation
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members wm_caller
      JOIN public.profiles p_caller ON p_caller.id = wm_caller.user_id
      JOIN public.workspace_members wm_target ON wm_target.workspace_id = wm_caller.workspace_id
      WHERE wm_caller.user_id = auth.uid()
        AND wm_caller.is_active = true
        AND p_caller.is_active = true
        AND wm_target.user_id = profiles.id
        AND (wm_target.is_active = true OR wm_caller.role = 'admin')
    )
  );

-- Prevent non-admin users from altering is_active via self-profile updates
CREATE OR REPLACE FUNCTION public.guard_profile_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND current_setting('role', true) <> 'service_role' THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only an administrator via server endpoint may change account active status.';
    END IF;
    IF OLD.must_change_password = false AND NEW.must_change_password = true THEN
      RAISE EXCEPTION 'Only an administrator may require a password reset.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_self_update ON public.profiles;
CREATE TRIGGER trg_guard_profile_self_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_self_update();

-- Allow a logged-in user to clear must_change_password only right after updating password
CREATE OR REPLACE FUNCTION public.complete_first_login_password_change()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.profiles
  SET must_change_password = false,
      updated_at = now()
  WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.complete_first_login_password_change() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_first_login_password_change() TO authenticated;

-- 7. Protect against demoting or deactivating the last active company Administrator
CREATE OR REPLACE FUNCTION public.guard_last_active_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining_admins integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'admin' AND OLD.is_active = true THEN
      SELECT count(*) INTO v_remaining_admins
      FROM public.workspace_members wm
      JOIN public.profiles prof ON prof.id = wm.user_id
      WHERE wm.workspace_id = OLD.workspace_id
        AND wm.id <> OLD.id
        AND wm.role = 'admin'
        AND wm.is_active = true
        AND prof.is_active = true;

      IF v_remaining_admins = 0 THEN
        RAISE EXCEPTION 'Cannot remove the last active company administrator.';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'admin' AND OLD.is_active = true AND (NEW.role <> 'admin' OR NEW.is_active = false) THEN
      SELECT count(*) INTO v_remaining_admins
      FROM public.workspace_members wm
      JOIN public.profiles prof ON prof.id = wm.user_id
      WHERE wm.workspace_id = OLD.workspace_id
        AND wm.id <> OLD.id
        AND wm.role = 'admin'
        AND wm.is_active = true
        AND prof.is_active = true;

      IF v_remaining_admins = 0 THEN
        RAISE EXCEPTION 'Cannot deactivate or demote the last active company administrator.';
      END IF;
    END IF;

    IF OLD.is_active = true AND NEW.is_active = false THEN
      NEW.deactivated_at := now();
    ELSIF OLD.is_active = false AND NEW.is_active = true THEN
      NEW.deactivated_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_last_active_admin ON public.workspace_members;
CREATE TRIGGER trg_guard_last_active_admin
  BEFORE UPDATE OR DELETE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_last_active_admin();

-- Also revoke public create_workspace_for_user from untrusted self-signup users
REVOKE ALL ON FUNCTION public.create_workspace_for_user(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace_for_user(text, text) TO service_role;

-- Harden helper function execute grants
REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_workspace_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workspace_role(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.is_project_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_project_accessible(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_manage_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_project(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_contribute_to_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_contribute_to_project(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.is_task_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_task_accessible(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_modify_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_modify_task(uuid) TO authenticated;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0009_admin_signup_otp.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
-- ============================================================================
-- WorkSphere Migration 0009: Real Email-OTP Admin Sign Up & Domain Claim Guard
-- ============================================================================

-- 1. Track claimed corporate domains to prevent duplicate corporate domain claims
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS claimed_domain text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_workspaces_claimed_domain
  ON public.workspaces (claimed_domain)
  WHERE claimed_domain IS NOT NULL;

-- Helper: extract corporate domain (returns NULL for consumer webmail providers)
CREATE OR REPLACE FUNCTION public.extract_corporate_domain(p_email text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lower(split_part(trim(COALESCE(p_email, '')), '@', 2)) IN (
      '',
      'gmail.com',
      'yahoo.com',
      'outlook.com',
      'hotmail.com',
      'icloud.com',
      'live.com',
      'proton.me',
      'protonmail.com'
    ) THEN NULL
    ELSE lower(split_part(trim(p_email), '@', 2))
  END;
$$;

-- 2. Pre-check corporate domain availability before sending signup OTP
CREATE OR REPLACE FUNCTION public.check_corporate_domain_available(p_email text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_domain text;
BEGIN
  v_domain := public.extract_corporate_domain(p_email);
  IF v_domain IS NULL THEN
    RETURN true;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1 FROM public.workspaces WHERE claimed_domain = v_domain
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_corporate_domain_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_corporate_domain_available(text) TO anon, authenticated;

-- 3. Complete Admin Company Registration ONLY after Supabase Email OTP confirmation
CREATE OR REPLACE FUNCTION public.complete_admin_signup_workspace(
  p_company_name text
)
RETURNS public.workspaces
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_meta jsonb;
  v_domain text;
  v_slug text;
  v_ws public.workspaces;
  v_existing_ws public.workspaces;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to complete company registration.';
  END IF;

  SELECT email, email_confirmed_at, raw_user_meta_data
  INTO v_email, v_confirmed_at, v_meta
  FROM auth.users
  WHERE id = v_uid;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Authenticated user record not found.';
  END IF;

  IF v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Email OTP verification is required before creating a company workspace.';
  END IF;

  -- Idempotency: if this administrator already owns a workspace, return it cleanly
  SELECT w.* INTO v_existing_ws
  FROM public.workspaces w
  JOIN public.workspace_members wm ON wm.workspace_id = w.id
  WHERE wm.user_id = v_uid AND wm.role = 'admin' AND wm.is_active = true
  LIMIT 1;

  IF v_existing_ws.id IS NOT NULL THEN
    RETURN v_existing_ws;
  END IF;

  -- Never allow a user already belonging to another workspace (e.g., an employee) to hijack/claim a company here
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'This account already belongs to an organization. Sign in via your assigned portal.';
  END IF;

  IF char_length(trim(COALESCE(p_company_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name must be at least 2 characters.';
  END IF;

  -- Enforce single organization claim per corporate domain (never auto-join existing workspace)
  v_domain := public.extract_corporate_domain(v_email);
  IF v_domain IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.workspaces WHERE claimed_domain = v_domain
  ) THEN
    RAISE EXCEPTION 'An organization workspace is already registered for this corporate email domain (%). Email verification does not grant access to an existing company.', v_domain;
  END IF;

  v_slug := regexp_replace(lower(trim(p_company_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  IF v_slug = '' THEN
    v_slug := 'company';
  END IF;
  v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  -- Ensure profile exists and is active
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    department,
    job_title,
    is_active,
    must_change_password
  )
  VALUES (
    v_uid,
    lower(v_email),
    COALESCE(NULLIF(trim(v_meta->>'full_name'), ''), split_part(v_email, '@', 1)),
    'Administration',
    'Company Administrator',
    true,
    false
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    is_active = true,
    must_change_password = false;

  -- Create clean empty company workspace
  INSERT INTO public.workspaces (
    name,
    slug,
    description,
    contact_email,
    claimed_domain,
    is_demo,
    created_by
  )
  VALUES (
    trim(p_company_name),
    v_slug,
    trim(p_company_name) || ' company workspace.',
    lower(v_email),
    v_domain,
    false,
    v_uid
  )
  RETURNING * INTO v_ws;

  -- Assign administrator role
  INSERT INTO public.workspace_members (workspace_id, user_id, role, is_active)
  VALUES (v_ws.id, v_uid, 'admin', true);

  INSERT INTO public.activity_logs (
    workspace_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_ws.id,
    v_uid,
    'company_registered_via_otp',
    'workspace',
    v_ws.id,
    jsonb_build_object('name', v_ws.name)
  );

  RETURN v_ws;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_admin_signup_workspace(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_admin_signup_workspace(text) TO authenticated;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0010_fix_rls_recursion.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
CREATE OR REPLACE FUNCTION public.can_view_profile(target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND (
      target_user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm_caller
        JOIN public.profiles p_caller ON p_caller.id = wm_caller.user_id
        JOIN public.workspace_members wm_target ON wm_target.workspace_id = wm_caller.workspace_id
        WHERE wm_caller.user_id = auth.uid()
          AND wm_caller.is_active = true
          AND p_caller.is_active = true
          AND wm_target.user_id = target_user_id
          AND (wm_target.is_active = true OR wm_caller.role = 'admin')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_view_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated;

DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.can_view_profile(id));

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: supabase/migrations/0011_fix_rls_insert_returning_and_collab.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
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
