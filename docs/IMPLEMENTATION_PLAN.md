# WorkSphere — Implementation Plan

**Timeline:** 14 December 2026 – 17 December 2026 (Target Live Deployment: Evening of 16 December 2026)

---

## Schedule Overview

| Phase | Scope | Target Window | Deliverable Gate |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Planning, Docs, Branding, Schema, Project Scaffold | 14 Dec 2026 | Approved architecture, docs, SVGs, SQL migrations, installed deps |
| **Phase 1** | Auth, RBAC, Layout Shell, Projects CRUD | 14–15 Dec 2026 | Working auth, workspace isolation, project creation & detail route |
| **Phase 2** | Tasks, 4-Column Kanban, Live Dashboard Charts, Comms, Documents | 15 Dec 2026 | Code Complete & Preview-Verified (Live Supabase pending `.env`) |
| **Phase 3** | Approval Workflow, Subtasks, Templates, Calendar, Notifications | 15–16 Dec 2026 | Code Complete & Preview-Verified (Live Supabase pending `.env`) |
| **Phase 4** | Health Score, Team Workload, AI Planner, Reports & CSV, Gantt | 16 Dec 2026 | Code Complete & Preview-Verified (Live Supabase & Gemini key pending) |
| **Phase 5** | Testing (Vitest + Playwright), Security Audit, Vercel + Supabase Deploy | 16 Dec 2026 (Eve) | Verified production build & live deployed URL |
| **Phase 6** | Screenshots, Demo Script, Submission Package | 17 Dec 2026 | Final submission-ready documentation and live demo |

---

## Detailed Phase Breakdown

### Phase 0 — Planning and Setup (Current Phase)
- Inspect `D:\Work Sphere` and confirm local tooling (`Node.js`, `npm`, `Git`).
- Initialize Git repository with strict `.gitignore` and `.env.example`.
- Author PRD, TRD, Database Schema (with Mermaid ER diagram), Design System, Security Spec, Test Plan, and Feature Checklist.
- Create original geometric SVG brand assets (`logo.svg`, `logo-light.svg`, `logo-dark.svg`, `logomark.svg`, `favicon.svg`).
- Author modular SQL migrations (`0001_initial_schema.sql`, `0002_rls_policies.sql`, `0003_functions_and_triggers.sql`, `0004_storage_policies.sql`) and `supabase/seed.sql`.
- Initialize `package.json`, `vite.config.ts`, `tailwind.config.ts`, `tsconfig.json`, and install verified packages.

### Phase 1 — Core Foundation (Code Complete; Awaiting Live `.env` Verification)
- Configured Supabase browser client (`src/lib/supabase.ts`) with `isSupabaseConfigured` guard and `AuthContext` resolving user, profile, workspace memberships, and role.
- Implemented `/login`, `/register`, and `/reset-password` with React Hook Form + Zod, protected route onboarding (`Create Workspace` or `Load Demo Workspace`), and safe optional demo quick-fill.
- Built Deep Forest Green collapsible sidebar, mobile slide-over drawer, topbar with live project search, persistent in-app Notification popover, and user profile menu.
- Implemented `OverviewPage` connected to live Supabase queries (`projects`, `tasks`, `activity_logs`), `ProjectsPage` (CRUD, search, status/priority filters, confirmation dialogs), `ProjectDetailPage`, and `SettingsPage`.
- Added migration `0005_grants_and_hardening.sql` for atomic workspace creation and tightened `SECURITY DEFINER` function grants.

### Phase 2 — Mandatory Functionality (P0 Priority)
- Implement `TeamPage` (directory, invite/assign members to workspace/projects, role controls).
- Implement `Tasks` service, Zod validators (`due_date >= start_date`), Task Form modal, and Task Detail Drawer.
- Build 4-column `KanbanBoard` (`To Do`, `In Progress`, `Under Review`, `Completed`) with `dnd-kit`, keyboard accessibility, status dropdown fallback, and optimistic rollback.
- Wire `OverviewPage` dashboard to live PostgreSQL metrics (ensuring Overdue is computed as a subset of Pending, never double-counted) and Recharts visualizations.
- Implement `task_comments`, `progress_updates`, `project_discussions`, and Supabase Realtime listeners.
- Implement `DocumentsPage` and Project Documents tab backed by private Supabase Storage bucket `project-documents` and signed URLs.

### Phase 3 — Professional Enhancements
- Implement `submit_task_for_review` and `review_task_decision` UI + RPC workflow enforcing reviewer authority and recording feedback.
- Implement `subtasks` checklist inside Task Detail Drawer.
- Implement 7 Suro Bharati Sangeet Kala Kendra project templates with editable task preview before creation.
- Implement `CalendarPage` with start dates, deadlines, project milestones, and overdue markers.
- Implement `NotificationPopover` and unread badge with real-time inserts.
- Implement global search modal (`Ctrl/Cmd + K`) and `activity_logs` timeline.

### Phase 4 — Standout Features
- Implement `src/lib/project-health.ts` and integrate Health Score badges + factor breakdown popovers across Dashboard and Projects.
- Implement Team Workload Analytics panel on `TeamPage` and `OverviewPage`.
- Implement server-side Gemini endpoint (`api/ai-planner.ts` & `supabase/functions/ai-project-planner/index.ts`) and `AIAssistantPage` with editable JSON review before saving.
- Implement `ReportsPage` with filters, WorkSphere-branded print layout, and CSV download.
- Add simple Gantt-style timeline tab inside `ProjectDetailPage` if P0–P2 are verified green.

### Phase 5 & 6 — Testing, Deployment & Submission
- Execute Vitest suite and Playwright E2E flows across roles.
- Run `npm run build` and audit bundle for zero leaked secrets.
- Apply SQL migrations and synthetic seed to live Supabase project; configure Vercel environment variables and deploy.
- Smoke-test live URL across all roles, capture dashboard/module screenshots, and finalize submission notes.
