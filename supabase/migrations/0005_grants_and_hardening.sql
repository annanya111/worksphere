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
