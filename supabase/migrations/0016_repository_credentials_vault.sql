-- ============================================================================
-- WorkSphere Migration 0016: Encrypted Repository Credentials Vault
-- ============================================================================
-- Extends the existing Shared Knowledge Repository with AES-256-GCM encrypted
-- Credentials support via the `repository-credentials` Supabase Edge Function.
--
-- Security design:
--   1. `repository_items` stores only non-secret metadata (`credential_username`,
--      `has_credential_password`) and keeps existing SELECT RLS policies intact.
--   2. Encrypted ciphertexts and unique per-record nonces (`iv`) live in a
--      separate locked-down `repository_credential_secrets` table with RLS
--      enabled and ZERO client policies (accessible exclusively to `service_role`).
--   3. Triggers prevent authenticated PostgREST clients from inserting/updating
--      Credentials entries directly, ensuring passwords are always encrypted
--      server-side before storage and never stored in plaintext.
-- ============================================================================

-- 1. Extend repository_items schema & allow 'Credentials' category
ALTER TABLE public.repository_items
  DROP CONSTRAINT IF EXISTS repository_items_category_check;

ALTER TABLE public.repository_items
  ADD CONSTRAINT repository_items_category_check CHECK (
    category IN (
      'Credentials',
      'Useful Links',
      'Instructions',
      'Business Information',
      'Project Resources',
      'Other'
    )
  );

ALTER TABLE public.repository_items
  ADD COLUMN IF NOT EXISTS credential_username text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS has_credential_password boolean NOT NULL DEFAULT false;

-- 2. Locked-down table for AES-256-GCM encrypted credential payloads
CREATE TABLE IF NOT EXISTS public.repository_credential_secrets (
  item_id uuid PRIMARY KEY REFERENCES public.repository_items(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  ciphertext text NOT NULL CHECK (char_length(ciphertext) > 0),
  iv text NOT NULL CHECK (char_length(iv) > 0),
  key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repo_credential_secrets_updated_at ON public.repository_credential_secrets;
CREATE TRIGGER trg_repo_credential_secrets_updated_at
  BEFORE UPDATE ON public.repository_credential_secrets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repo_credential_secrets_ws
  ON public.repository_credential_secrets (workspace_id);

-- Strict lock-down: zero client access via PostgREST; Edge Function service_role only
ALTER TABLE public.repository_credential_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repository_credential_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.repository_credential_secrets TO service_role;

-- 3. Prevent direct unencrypted client writes for 'Credentials' items
CREATE OR REPLACE FUNCTION public.guard_repository_item_credentials()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.category = 'Credentials' OR COALESCE(OLD.category, '') = 'Credentials')
     AND auth.uid() IS NOT NULL
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Credentials must be created and updated through the encrypted repository-credentials Edge Function.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_repo_item_credentials ON public.repository_items;
CREATE TRIGGER trg_guard_repo_item_credentials
  BEFORE INSERT OR UPDATE ON public.repository_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_repository_item_credentials();

NOTIFY pgrst, 'reload schema';
