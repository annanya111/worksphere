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
