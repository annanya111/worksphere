# WorkSphere

**Plan. Connect. Achieve.**

WorkSphere is a **multi-tenant, company-based collaborative task & project management platform**. Each organization operates in a strictly isolated workspace with administrator-provisioned accounts, dual authentication portals (`/admin/login` and `/employee/login`), shared multi-assignee tasks, Kanban tracking, optional review workflows, private document management, and live analytics.

---

## Key Features

- **Multi-Tenant Organization Isolation:** Multiple independent companies share the same platform while remaining strictly isolated through PostgreSQL Row Level Security (RLS), tenant-scoped queries, and private Storage paths.
- **Dual Authentication Portals & Admin Sign Up with Real 8-Digit Email OTP:**
  - `/login` offers **Employee Login** (`/employee/login`) and **Admin Login** (`/admin/login`).
  - `/admin/login` includes **"New to WorkSphere? Sign Up"** -> `/admin/signup`. Company Admins verify a real **8-digit email OTP** via Supabase Auth before an empty workspace is created (`complete_admin_signup_workspace`), preventing duplicate corporate domain claims and never granting automatic access to existing workspaces by domain.
  - **Zero public employee registration:** Employee accounts are created exclusively by company administrators in **Overview / Team (`Add Employee`)** via `/api/admin-employees` or Supabase Edge Function `admin-employees`, with mandatory temporary-password change on first sign-in.
- **Administrator Management Console (inside Team & Settings):** Create employee accounts, reset temporary passwords, edit profiles & roles, activate/deactivate accounts (protecting the last active admin), and update organization settings via server-side `/api/admin-employees` (or Supabase Edge Function `admin-employees`).
- **Unified Everyday Tasks & Multi-Assignee Collaboration:** Compact List & 4-stage `dnd-kit` Kanban Board (`To Do`, `In Progress`, `Under Review`, `Completed`) with standalone to-dos, shared multi-member assignment (`task_assignees`), task watchers, `@mentions`, manual reminders (15-min cooldown), recurring occurrences on completion, and optional reviewer approval.
- **Shared Knowledge Repository & Encrypted Credentials Vault:** Two-tab **Repository** (`/repository`) featuring searchable Knowledge Base entries (`Useful Links`, `Instructions`, `Business Information`, `Project Resources`, `Other`, plus AES-256-GCM encrypted `Credentials` via the `repository-credentials` Edge Function and `REPOSITORY_VAULT_KEY` secret) and private **Documents** (`project-documents` Storage bucket with MIME/10 MB limits and signed URLs).
- **Overview & Reports:** Real-time unique task metrics (Pending, Overdue, Completed, Active Projects, Needs Attention across Urgent/Overdue/48h deadlines, Assigned to Me via `task_assignees`, Team Tasks across To Do / In Progress / Under Review) with CSV export and printable reports.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Radix UI (`shadcn/ui`), Lucide React
- **State & Forms:** TanStack Query, React Router, React Hook Form, Zod
- **Visualization & Interaction:** Recharts, dnd-kit, date-fns
- **Backend:** Supabase (PostgreSQL, Auth, Auth Admin API, Private Storage, Realtime, RLS)
- **Server-Side APIs:** Vercel Serverless Function (`/api/admin-employees`) & Supabase Edge Functions (`admin-employees`, `repository-credentials`)
- **Testing & Deployment:** Vitest, Playwright, Vercel

---

## Database Setup & Migrations

Run **either** the single idempotent consolidated script `supabase/consolidated_setup.sql` in **Supabase SQL Editor -> New query**, **or** run each migration file in exact numerical order (via SQL Editor or Supabase CLI `supabase db push`), followed optionally by `supabase/seed.sql` (which seeds only reusable project templates — zero mock projects or employees):

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rls_policies.sql`
3. `supabase/migrations/0003_functions_and_triggers.sql`
4. `supabase/migrations/0004_storage_policies.sql`
5. `supabase/migrations/0005_grants_and_hardening.sql`
6. `supabase/migrations/0006_task_progress_and_templates.sql`
7. `supabase/migrations/0007_shared_tasks_collaboration.sql`
8. `supabase/migrations/0008_multi_tenant_company_auth.sql`
9. `supabase/migrations/0009_admin_signup_otp.sql`
10. `supabase/migrations/0010_fix_rls_recursion.sql`
11. `supabase/migrations/0011_fix_rls_insert_returning_and_collab.sql`
12. `supabase/migrations/0012_complete_mandatory_fixes.sql`
13. `supabase/migrations/0013_shared_knowledge_repository.sql`
14. `supabase/migrations/0014_fix_tasks_rls_and_assignees.sql`
15. `supabase/migrations/0015_fix_storage_rls.sql`
16. `supabase/migrations/0016_repository_credentials_vault.sql`
17. Optional: `supabase/seed.sql` (reusable `project_templates` only)

---

## Environment Configuration

Copy `.env.example` to `.env`:

- **Frontend (Vite):**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_APP_NAME=WorkSphere`
  - `VITE_APP_URL=http://localhost:5173`
- **Server-Side Secrets ONLY (never prefixed with `VITE_`):**
  - `SUPABASE_SERVICE_ROLE_KEY` — required by Vercel `/api/admin-employees`, `scripts/provision-company.mjs`, and Supabase Edge Functions
  - `REPOSITORY_VAULT_KEY` — 256-bit base64 secret stored **exclusively** in Supabase Edge Function secrets (`npx supabase secrets set REPOSITORY_VAULT_KEY=...`) for `repository-credentials`

---

## Supabase Auth, Email OTP & SMTP Setup

Before deploying or testing authentication live:

1. **Email Provider Settings (`Authentication -> Providers -> Email`):**
   - Keep **Email** provider **ON**.
   - Enable **Confirm email** (**ON**) so `supabase.auth.signUp()` issues a verification challenge before activating a session.
   - Set **OTP Expiration** (recommended `600` seconds / 10 minutes) and keep rate limits enabled (`60` seconds cooldown between OTP resends).
2. **8-Digit Email OTP Template (`Authentication -> Email Templates -> Confirm signup`):**
   - Replace the confirmation link body so the email clearly displays the 8-digit numeric token `{{ .Token }}`:
     ```html
     <h2>WorkSphere — Verify Your Company Email</h2>
     <p>Enter this 8-digit verification code in WorkSphere to finish creating your company workspace:</p>
     <p style="font-size: 24px; font-weight: 700; letter-spacing: 4px;">{{ .Token }}</p>
     <p>This code expires shortly. Email verification confirms mailbox ownership only.</p>
     ```
3. **Custom SMTP Settings (`Project Settings -> Authentication -> SMTP Settings`):**
   - Supabase's default built-in mailer is strictly rate-limited (intended only for basic testing). Enable **Custom SMTP** (e.g., Resend, Postmark, Amazon SES, or institutional SMTP relay) with Host, Port (`587` or `465`), Username, Password, Sender Email, and Sender Name (`WorkSphere`) so Admin Sign Up OTPs and password-recovery emails deliver reliably.
4. **URL Configuration (`Authentication -> URL Configuration`):**
   - Set **Site URL** to your Vercel deployment URL (or `http://localhost:5173` locally).
   - Add `<your-site>/reset-password` to **Redirect URLs** for Forgot Password recovery.

---

## Initial Company Provisioning (Two Supported Paths)

1. **Self-Serve Company Admin Sign Up (`/admin/signup`):**
   - Click **"New to WorkSphere? Sign Up"** on `/admin/login`, submit Company Name, Admin Full Name, Corporate Email, and Password, then verify the 8-digit email OTP (`complete_admin_signup_workspace`). Duplicate corporate domain claims are blocked.
2. **CLI Provisioning Script (`scripts/provision-company.mjs`):**
   - Optional server-side CLI using `SUPABASE_SERVICE_ROLE_KEY` for scripted onboarding:

```bash
node --env-file=.env scripts/provision-company.mjs ^
  --company "Suro Bharati Sangeet Kala Kendra" ^
  --email "admin@surobharati.org" ^
  --name "Ananya Sen" ^
  --password "StrongTempPassword1!" ^
  --industry "Cultural & Music Education" ^
  --location "Kolkata, India"
```

This creates:
1. The Supabase Auth administrator account (`email_confirm: true`),
2. The `profiles` row (`is_active: true`),
3. A clean, empty `workspaces` tenant (`0` projects, `0` tasks), and
4. An active `'admin'` row in `workspace_members` (with automatic rollback on partial failure).

Sign in at `/admin/login`, then manage employees inside **Team** (`/team`) and company profile settings inside **Settings** (`/settings`).

---

## Local Development & Testing

```bash
npm install
npm run typecheck
npm run build
npm test
npm run test:e2e
npm run dev
```

For full Vercel deployment, configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Environment Variables, and deploy `supabase/functions/admin-employees` / `api/admin-employees.ts`.
