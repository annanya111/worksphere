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
