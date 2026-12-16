-- ============================================================================
-- WorkSphere Migration 0013: Shared Knowledge Repository
-- ============================================================================
-- Creates normalized `repository_items` and `repository_item_members` tables
-- with non-recursive row-column SECURITY DEFINER RLS helpers, strict
-- multi-tenant workspace isolation, and private/company/selected-employee sharing.
--
-- Note: Credentials category is intentionally disabled at the database constraint
-- level until a server-side encryption secret/vault is configured, ensuring no
-- plaintext passwords can ever be stored in PostgreSQL tables.
-- ============================================================================

-- 1. repository_items table
CREATE TABLE IF NOT EXISTS public.repository_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  category text NOT NULL CHECK (
    category IN (
      'Useful Links',
      'Instructions',
      'Business Information',
      'Project Resources',
      'Other'
    )
  ),
  description text NOT NULL DEFAULT '',
  website_url text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  visibility text NOT NULL DEFAULT 'company' CHECK (
    visibility IN ('private', 'company', 'selected')
  ),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repository_items_updated_at ON public.repository_items;
CREATE TRIGGER trg_repository_items_updated_at
  BEFORE UPDATE ON public.repository_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repository_items_ws_cat
  ON public.repository_items (workspace_id, category, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_repository_items_project
  ON public.repository_items (project_id);
CREATE INDEX IF NOT EXISTS idx_repository_items_creator
  ON public.repository_items (created_by);

-- 2. repository_item_members table (for 'selected' sharing scope)
CREATE TABLE IF NOT EXISTS public.repository_item_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.repository_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_repo_item_members_item
  ON public.repository_item_members (item_id, user_id);
CREATE INDEX IF NOT EXISTS idx_repo_item_members_user_ws
  ON public.repository_item_members (user_id, workspace_id);

-- 3. Guard against cross-company or inactive user assignments on repository_item_members
CREATE OR REPLACE FUNCTION public.guard_repo_item_member_same_workspace()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws_id uuid;
BEGIN
  SELECT workspace_id INTO v_ws_id
  FROM public.repository_items
  WHERE id = NEW.item_id;

  IF v_ws_id IS NULL THEN
    RAISE EXCEPTION 'Referenced repository resource does not exist.';
  END IF;

  NEW.workspace_id := v_ws_id;

  IF NOT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    JOIN public.profiles p ON p.id = wm.user_id
    WHERE wm.workspace_id = v_ws_id
      AND wm.user_id = NEW.user_id
      AND wm.is_active = true
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'Only active employees in this company workspace may be granted repository access.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_repo_item_member_workspace ON public.repository_item_members;
CREATE TRIGGER trg_guard_repo_item_member_workspace
  BEFORE INSERT OR UPDATE ON public.repository_item_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_repo_item_member_same_workspace();

-- 4. Enable RLS
ALTER TABLE public.repository_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repository_item_members ENABLE ROW LEVEL SECURITY;

-- 5. Non-recursive SECURITY DEFINER access helpers (evaluates row columns directly)
CREATE OR REPLACE FUNCTION public.can_access_repository_item_row(
  p_workspace_id uuid,
  p_item_id uuid,
  p_project_id uuid,
  p_visibility text,
  p_created_by uuid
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
        p_project_id IS NULL
        OR public.is_project_accessible(p_project_id)
      )
      AND (
        p_created_by = auth.uid()
        OR p_visibility = 'company'
        OR (
          p_visibility = 'selected'
          AND EXISTS (
            SELECT 1
            FROM public.repository_item_members rim
            WHERE rim.item_id = p_item_id
              AND rim.user_id = auth.uid()
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_repository_item_row(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_repository_item_row(uuid, uuid, uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_manage_repository_item(p_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.repository_items ri
    JOIN public.workspace_members wm
      ON wm.workspace_id = ri.workspace_id
     AND wm.user_id = auth.uid()
    JOIN public.profiles prof ON prof.id = wm.user_id
    WHERE ri.id = p_item_id
      AND wm.is_active = true
      AND prof.is_active = true
      AND (
        ri.created_by = auth.uid()
        OR (ri.visibility <> 'private' AND wm.role = 'admin')
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_repository_item(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_repository_item(uuid) TO authenticated;

-- 6. Policies on repository_items
DROP POLICY IF EXISTS "repository_items_select" ON public.repository_items;
CREATE POLICY "repository_items_select"
  ON public.repository_items FOR SELECT
  TO authenticated
  USING (
    public.can_access_repository_item_row(
      workspace_id,
      id,
      project_id,
      visibility,
      created_by
    )
  );

DROP POLICY IF EXISTS "repository_items_insert" ON public.repository_items;
CREATE POLICY "repository_items_insert"
  ON public.repository_items FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.get_workspace_role(workspace_id) IN ('admin', 'project_manager', 'team_member')
    AND (project_id IS NULL OR public.is_project_accessible(project_id))
  );

DROP POLICY IF EXISTS "repository_items_update" ON public.repository_items;
CREATE POLICY "repository_items_update"
  ON public.repository_items FOR UPDATE
  TO authenticated
  USING (public.can_manage_repository_item(id))
  WITH CHECK (
    public.can_manage_repository_item(id)
    AND (project_id IS NULL OR public.is_project_accessible(project_id))
  );

DROP POLICY IF EXISTS "repository_items_delete" ON public.repository_items;
CREATE POLICY "repository_items_delete"
  ON public.repository_items FOR DELETE
  TO authenticated
  USING (public.can_manage_repository_item(id));

-- 7. Policies on repository_item_members
DROP POLICY IF EXISTS "repository_item_members_select" ON public.repository_item_members;
CREATE POLICY "repository_item_members_select"
  ON public.repository_item_members FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.repository_items ri
      WHERE ri.id = repository_item_members.item_id
        AND public.can_access_repository_item_row(
          ri.workspace_id,
          ri.id,
          ri.project_id,
          ri.visibility,
          ri.created_by
        )
    )
  );

DROP POLICY IF EXISTS "repository_item_members_write" ON public.repository_item_members;
CREATE POLICY "repository_item_members_write"
  ON public.repository_item_members FOR ALL
  TO authenticated
  USING (public.can_manage_repository_item(item_id))
  WITH CHECK (public.can_manage_repository_item(item_id));

-- 8. Enable Realtime on repository tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.repository_items; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.repository_item_members; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
