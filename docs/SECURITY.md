# WorkSphere — Multi-Tenant Security Architecture & Controls

---

## 1. Threat Model & Core Security Principles

WorkSphere is a **multi-tenant** platform where multiple independent companies operate on the same deployment.

**Core Principle:** The frontend adapts UI visibility for usability, **never** as a security boundary. All data reads, writes, account provisioning, file transfers, and AI calls are enforced on the backend via Supabase Auth JWTs, PostgreSQL Row Level Security (RLS), Storage RLS, active-membership verification, and server-side service-role functions.

---

## 2. Authentication, Portals & Account Lifecycle

- **Dual Portals & Admin Sign Up (`/admin/signup`):**
  - `/admin/login`: Verifies Supabase Auth credentials and confirms an active `'admin'` membership in the user's organization; non-admins are signed out immediately. Includes `"New to WorkSphere? Sign Up"` -> `/admin/signup`.
  - `/admin/signup`: Sends a real 8-digit email OTP via `supabase.auth.signUp`. Only AFTER `verifyOtp({ type: "signup" })` confirms mailbox ownership (`auth.users.email_confirmed_at IS NOT NULL`) does `complete_admin_signup_workspace()` create a new empty company workspace and `'admin'` membership. Corporate email domains are restricted to one organization claim (`claimed_domain`) and never auto-join existing companies.
  - `/employee/login`: Direct Company Email + Password sign-in for administrator-created accounts (`Accounts are created by your administrator.`). No public employee registration or first-login OTP.
- **Protected Initial Provisioning:** `scripts/provision-company.mjs` uses `SUPABASE_SERVICE_ROLE_KEY` exclusively server-side to create an organization and its initial `'admin'`. Self-service workspace creation (`workspaces_insert_authenticated`, `create_workspace_for_user`, and `provision_demo_workspace`) is disabled/revoked in `0008_multi_tenant_company_auth.sql`.
- **Mandatory First-Login Password Change:** Admin-provisioned and admin-reset accounts set `profiles.must_change_password = true`. `ProtectedRoute` gates workspace access until the user sets a personal password and executes `complete_first_login_password_change()`.
- **Immediate Deactivation Enforcement:** Deactivating an employee sets `profiles.is_active = false`, `workspace_members.is_active = false`, and updates Supabase Auth `ban_duration`. Every RLS helper function (`is_workspace_member`, `get_workspace_role`, `is_project_accessible`, `can_manage_project`, `can_contribute_to_project`, `is_task_accessible`, `can_modify_task`) requires `wm.is_active = true AND prof.is_active = true`, blocking deactivated users even with an existing JWT.
- **No Plaintext Password Storage:** Passwords are handled strictly via Supabase Auth Admin APIs and never saved in `profiles`, `activity_logs`, or application tables.

---

## 3. Tenant Isolation & Admin Provisioning Security

- **Cross-Tenant Isolation:** Every business table (`projects`, `tasks`, `task_assignees`, `task_watchers`, `documents`, `task_comments`, `project_discussions`, `progress_updates`, `notifications`, `activity_logs`) is scoped by `workspace_id` and gated by `is_workspace_member(workspace_id)`. Profiles are visible only to active members of the same company.
- **Admin Endpoint Scoping (`/api/admin-employees` & `supabase/functions/admin-employees`):**
  - Requires a valid caller JWT.
  - Verifies the caller has an active `'admin'` role inside the specified `workspaceId`.
  - Rejects any update or password reset targeting a user outside the caller's organization (`404`).
  - Protects the **last active company administrator** from self-deactivation, demotion, or deletion (enforced both in endpoint validation and by PostgreSQL trigger `guard_last_active_admin()`).
- **Secret Isolation:** `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` are never prefixed with `VITE_` and never bundled into `dist/`.

---

## 4. Document Storage & AI Security

- **Private Bucket (`project-documents`):** `public = false`; uploads/downloads require `can_contribute_to_project` / `is_project_accessible` (which also enforce `is_active = true`), MIME whitelist (`PDF`, `DOCX`, `XLSX`, `PNG`, `JPG`), `<= 10 MB`, filename sanitization, and short-lived signed URLs (`180s`).
- **AI Endpoint (`/api/ai-planner`):** Authenticated + role-gated (`admin` or `project_manager`), rate-limited (`15/hour`), Zod-validated output, and degrades cleanly (`503`) if `GEMINI_API_KEY` is omitted.
