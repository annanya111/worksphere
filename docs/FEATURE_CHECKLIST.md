# WorkSphere — Feature Checklist & Progress Tracker

**Status Legend:** `[ ]` Not Started | `[~]` Code Implemented / Unit & Static Verified (Awaiting Live Supabase `.env`) | `[x]` Completed & Verified

---

## Multi-Tenant Company Architecture & Auth
- [x] SQL migrations `0008_multi_tenant_company_auth.sql` & `0009_admin_signup_otp.sql` (company profile settings, `claimed_domain`, `complete_admin_signup_workspace` post-OTP RPC, `is_active`, `must_change_password`, active-user RLS helpers, last-admin trigger)
- [x] Dual login portals (`/login`, `/admin/login` with `"New to WorkSphere? Sign Up"`, `/employee/login` direct admin-created login) & OTP-verified `/admin/signup`
- [x] Protected server-side Company & Admin provisioning (`scripts/provision-company.mjs`) & Admin Employee Management API (`api/admin-employees.ts`, `supabase/functions/admin-employees/index.ts`)
- [x] Mandatory first-login temporary password change screen & immediate deactivated-account guard (`ProtectedRoute.tsx`, `AuthContext.tsx`)
- [x] Admin Employee Management console (`Add Employee` in `OverviewPage.tsx` & `TeamPage.tsx`: create, edit, reset password, activate/deactivate) & Admin Organization Settings (`SettingsPage.tsx`)

## Core Workspace & Assignment Features
- [x] Pure Supabase hooks (`useProjects`, `useTasks`, `useTeam`, `useDashboardSummary`, `useDocuments`, `useCommunication`, `useNotifications`, `useTemplates`) with zero mock data
- [x] Simplified 7-item Sidebar (`Overview`, `Projects`, `Tasks`, `Calendar`, `Documents`, `Team`, `Settings`)
- [x] Unified Tasks workspace (compact List + Kanban switcher, `All Tasks` / `My Tasks`, quick title-only add, standalone & recurring tasks, multi-assignee `task_assignees`, watchers, `@mentions`, reminders with 15-min cooldown, optional vs required review)
- [x] Simplified Overview dashboard (Pending, Overdue, Completed, Active Projects, Needs Attention Today, Assigned to Me, Team Activity, expandable Analytics & CSV/Print Reports)
- [x] Project Management (`ProjectsPage.tsx`, `ProjectDetailPage.tsx` 5 tabs, 7 optional cultural templates) & Private Document Storage

## Testing & Live Verification
- [x] TypeScript strict check (`npm.cmd run typecheck` — `0` errors) & Production build (`npm.cmd run build`)
- [x] Vitest unit & component tests (`tests/unit/*`, isolated test fixtures only)
- [x] Playwright auth portal, zero-demo check, responsiveness (`1440x900`, `768x1024`, `390x844`), and console error check
- [ ] Apply SQL migrations `0001`–`0008` + `seed.sql` to live Supabase & configure `.env`
- [ ] Run `scripts/provision-company.mjs` for Company A & Company B and execute live 16-scenario multi-tenant verification
- [ ] Deploy frontend + serverless endpoints (`/api/admin-employees`, `/api/ai-planner`) to Vercel & verify live URL
