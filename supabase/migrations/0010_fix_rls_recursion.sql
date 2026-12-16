-- ============================================================================
-- WorkSphere Migration 0010: Fix Infinite RLS Recursion on public.profiles
-- ============================================================================
-- Root cause:
--   Migration 0008 replaced profiles_select_authenticated with an inline policy
--   joining public.profiles p_caller inside the RLS policy on public.profiles,
--   triggering PostgreSQL 42P17: "infinite recursion detected in policy for
--   relation profiles".
--
-- Fix:
--   Move the workspace-scoped profile visibility check into a SECURITY DEFINER
--   helper function with fixed search_path = public and restricted EXECUTE
--   privileges, preserving:
--     - Self profile lookup (target_user_id = auth.uid())
--     - Active caller membership & active caller profile checks
--     - Active member visibility & admin visibility of deactivated workspace users
--     - Strict multi-tenant company isolation
-- ============================================================================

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

NOTIFY pgrst, 'reload schema';
