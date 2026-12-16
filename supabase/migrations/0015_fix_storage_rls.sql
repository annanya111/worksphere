-- ============================================================================
-- WorkSphere Migration 0015: Fix Private Storage Object Policies via
-- SECURITY DEFINER Folder/Project Validation Helpers
-- ============================================================================
-- Issue observed during live verification after 0012..0014:
--   Authenticated project members received 403/404 ("new row violates
--   row-level security policy" / "Object not found") from Supabase Storage API
--   when uploading or generating signed URLs in private bucket `project-documents`,
--   even when `is_project_accessible` and `can_contribute_to_project` returned true.
--
-- Fix:
--   Move path-segment parsing, strict UUID validation, project<->workspace
--   ownership matching, and project access checks into SECURITY DEFINER helpers
--   with fixed search_path, keeping the bucket private and multi-tenant isolated.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.can_access_project_storage(
  p_bucket_id text,
  p_name text,
  p_require_write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_parts text[];
  v_ws_id uuid;
  v_proj_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF p_bucket_id IS DISTINCT FROM 'project-documents' THEN
    RETURN false;
  END IF;

  v_parts := string_to_array(ltrim(COALESCE(p_name, ''), '/'), '/');
  IF array_length(v_parts, 1) IS NULL OR array_length(v_parts, 1) < 3 THEN
    RETURN false;
  END IF;

  IF v_parts[1] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     OR v_parts[2] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;

  v_ws_id := v_parts[1]::uuid;
  v_proj_id := v_parts[2]::uuid;

  IF NOT EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = v_proj_id
      AND p.workspace_id = v_ws_id
  ) THEN
    RETURN false;
  END IF;

  IF p_require_write THEN
    RETURN public.can_contribute_to_project(v_proj_id);
  END IF;

  RETURN public.is_project_accessible(v_proj_id);
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_project_storage(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_project_storage(text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_delete_project_storage(
  p_bucket_id text,
  p_name text,
  p_owner uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_parts text[];
  v_proj_id uuid;
BEGIN
  IF NOT public.can_access_project_storage(p_bucket_id, p_name, false) THEN
    RETURN false;
  END IF;

  v_parts := string_to_array(ltrim(COALESCE(p_name, ''), '/'), '/');
  v_proj_id := v_parts[2]::uuid;

  IF p_owner IS NOT NULL AND p_owner = auth.uid() THEN
    RETURN true;
  END IF;

  RETURN public.can_manage_project(v_proj_id);
END;
$$;

REVOKE ALL ON FUNCTION public.can_delete_project_storage(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_delete_project_storage(text, text, uuid) TO authenticated;

DROP POLICY IF EXISTS "project_docs_select" ON storage.objects;
CREATE POLICY "project_docs_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (public.can_access_project_storage(bucket_id, name, false));

DROP POLICY IF EXISTS "project_docs_insert" ON storage.objects;
CREATE POLICY "project_docs_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_project_storage(bucket_id, name, true));

DROP POLICY IF EXISTS "project_docs_delete" ON storage.objects;
CREATE POLICY "project_docs_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (public.can_delete_project_storage(bucket_id, name, owner));

-- Diagnostic check of active storage policies
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename IN ('objects', 'prefixes')
ORDER BY tablename, policyname;
