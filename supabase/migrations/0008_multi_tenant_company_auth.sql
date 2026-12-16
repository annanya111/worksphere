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
