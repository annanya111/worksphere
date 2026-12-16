# WorkSphere — Features & Workflow Summary

**Product:** WorkSphere (*Plan. Connect. Achieve.*)  
**Organization:** Suro Bharati Sangeet Kala Kendra  
**Stack:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router, React Hook Form, Zod, dnd-kit, Supabase (PostgreSQL, Auth, Private Storage, Realtime, Row Level Security), Vercel Serverless Functions  

---

## Core Implemented Features

1. **Multi-Tenant Organization Isolation & Role-Based Authentication**
   - Separate portals: **Admin Login** (`/admin/login`), **Company Admin Sign Up** with real 8-digit email OTP verification (`/admin/signup`), **Employee Login** (`/employee/login`), and **Password Recovery** (`/reset-password`).
   - Strict tenant isolation via PostgreSQL Row Level Security across all 17 domain tables and private Supabase Storage paths.
   - Zero public employee registration and zero hardcoded/demo workspace seeding in production.

2. **Dashboard Overview (`/overview`)**
   - Displays live PostgreSQL counts for **Pending Tasks**, **Overdue Tasks**, **Completed Tasks**, **Active Projects**, plus **To Do**, **In Progress**, **Under Review**, and **Completed** task counts.
   - Surfaces **Needs Attention Today**, **Assigned to Me**, **What the Team Is Working On**, **Project Progress**, and **Recent Workspace Activity** from real database records with empty-workspace handling.

3. **Project Management (`/projects`, `/projects/:projectId`)**
   - Create, edit, archive/restore, and delete projects (role-guarded) with start/end date validation, priority, project managers, member assignment, and optional cultural organization templates.
   - Project detail tabs: Overview, Tasks, Members, Discussion, Progress Updates, and Documents.

4. **Task Management & 4-Stage Kanban Board (`/tasks`)**
   - Supports standalone workspace tasks (title-only quick add) and project-linked tasks with optional start dates, due dates (`due_date >= start_date`), priorities (`low`, `medium`, `high`, `urgent`), labels, subtasks/checklists, and optional reviewer approval.
   - Multiple assignees (`task_assignees`), task watchers (`task_watchers`), compact list view with inline status updates, 4-column drag-and-drop Kanban board (`To Do`, `In Progress`, `Under Review`, `Completed`), search, filters, and a task detail drawer.

5. **Employee Management (`/team`)**
   - Company administrators create, edit, deactivate/reactivate, and reset temporary passwords for employee accounts via server-side `/api/admin-employees` (or Edge Function `admin-employees`) using `SUPABASE_SERVICE_ROLE_KEY`.
   - Enforces mandatory password change on first login and protects the last active company administrator.

6. **Communication, Reminders & Notifications**
   - Task comments with threaded replies, project discussion threads, progress updates (`progress_updates`), live Supabase Realtime sync, manual teammate reminders (with 15-minute cooldown), and persistent in-app Notification Centre.

7. **Shared Knowledge Repository & Private Documents (`/repository`)**
   - Unified **Knowledge Base** (searchable resource cards, categories, tags, optional project links, Private / Company-wide / Selected-employee sharing enforced by PostgreSQL RLS) and **Documents** tabs.
   - Private `project-documents` Supabase Storage bucket (10 MB limit, PDF/DOCX/XLSX/PNG/JPG) with category organization, rename/delete authorization, and short-lived signed URLs for previews and downloads.

8. **Calendar & Printable Reports (`/calendar`, `/reports`)**
   - Monthly calendar showing task start dates, task deadlines, overdue alerts, and project target dates.
   - Printable & CSV-exportable project/task/workload reports with WorkSphere branding.

---

## Standard User Workflow

1. **Company Onboarding:** Administrator registers at `/admin/signup`, verifies the 8-digit email OTP, and initializes an empty organization workspace.
2. **Team Setup:** Administrator opens **Team** -> **Add Employee** to create employee accounts with temporary passwords; each employee logs in at `/employee/login` and sets a personal password.
3. **Project & Task Execution:** Authorized contributors create projects and tasks (standalone or project-linked), assign multiple teammates, set priorities/deadlines, post comments/progress updates, attach project documents, and advance statuses (`To Do` -> `In Progress` -> `Under Review` -> `Completed`).
4. **Monitoring:** Dashboard KPIs, status breakdown cards, Calendar dates, and Reports update automatically from persisted PostgreSQL records.

---

## Deployment Checklist (Vercel + Supabase)

1. Execute Supabase migrations `0001` through `0011` (all `11` migrations in `supabase/migrations/`).
2. Configure **Vercel Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_NAME=WorkSphere`
   - `VITE_APP_URL=<your-vercel-url>`
   - `SUPABASE_SERVICE_ROLE_KEY` (Server-side only; never `VITE_` prefixed)
3. In **Supabase Authentication -> URL Configuration**, set **Site URL** to `<your-vercel-url>` and add `<your-vercel-url>/reset-password` to **Redirect URLs**.
4. Optionally deploy Edge Function fallback: `supabase functions deploy admin-employees` with `SUPABASE_SERVICE_ROLE_KEY` set in Supabase Edge Function secrets.
