# WorkSphere — Product Requirements Document (PRD)

**Product Name:** WorkSphere  
**Tagline:** *Plan. Connect. Achieve.*  
**Client / Assignment Organization:** Suro Bharati Sangeet Kala Kendra  
**Target Submission Date:** 17 December 2026 (Deployment Readiness Target: 16 December 2026 Evening)  
**Document Version:** 1.0  

---

## 1. Executive Summary

**WorkSphere** is a full-stack, role-based project management and team collaboration platform built to help organizations plan initiatives, allocate tasks with clear accountability, track execution across structured workflows, communicate within context, and manage project documents from one unified workspace.

Designed as a production-grade engineering submission for **Suro Bharati Sangeet Kala Kendra**, WorkSphere models real-world operational workflows typical of an educational and cultural institution—such as organizing annual cultural festivals, managing student admissions, coordinating examinations, issuing certificates, running workshops, and maintaining institutional web properties—using realistic synthetic demonstration data.

---

## 2. Problem Statement

Educational and cultural organizations frequently coordinate cross-functional teams (administrators, program coordinators, faculty/staff, and reviewers) using fragmented spreadsheets, email threads, and disconnected file folders. This leads to:

- Unclear ownership and missed deadlines.
- No centralized visibility into pending vs. overdue deliverables.
- Lack of structured review/approval before marking tasks complete.
- Scattered communication and misplaced event/administrative documents.

WorkSphere solves these problems with a centralized PostgreSQL-backed workspace featuring strict role-based access control, interactive Kanban execution, structured task reviews, contextual discussions, private document storage, and actionable analytics.

---

## 3. Target Users & Personas (RBAC)

| Role | Description | Key Capabilities |
| :--- | :--- | :--- |
| **Admin** | Workspace owner / organizational head | Full workspace governance, member management & role assignment, create/archive/delete any project, assign Project Managers, manage all tasks, access all reports and workspace settings. |
| **Project Manager** | Program or event coordinator | Manage assigned/authorized projects, create and assign tasks, set start dates/deadlines/priorities, review submitted tasks, approve or request changes, view project reports, use AI Project Planner. |
| **Team Member** | Staff, faculty, or operational contributor | View authorized projects and assigned tasks, update task progress (`To Do` → `In Progress`), submit tasks for review (`Under Review`), post comments & progress updates, upload authorized project documents. |
| **Viewer** | Stakeholder / observer | Read-only access to authorized projects, tasks, timelines, discussions, and approved documents. |

---

## 4. Functional Scope & Prioritization

### P0 — Mandatory Assignment Requirements
1. **Project Creation & Management:** Full CRUD, archiving, priority, start/end dates, manager assignment, team membership, progress calculation (`completed_tasks / total_tasks`).
2. **Task Management & Allocation:** Create, edit, assign, reassign, duplicate, delete tasks with title, description, assignee, reviewer, creator, start date, due date (`due_date >= start_date` validated), priority (`Low`, `Medium`, `High`, `Urgent`), labels, subtasks, comments, attachments, and progress updates.
3. **Mandatory 4-Stage Status Workflow:** `To Do`, `In Progress`, `Under Review`, `Completed`.
4. **Interactive Kanban Board:** Drag-and-drop via `dnd-kit`, accessible status dropdown fallback, optimistic updates with automatic rollback on failure, search & filtering, task detail drawer, quick add.
5. **Team Communication & Progress Updates:** Project discussion threads, task-level comments with replies, structured progress updates, real-time synchronization via Supabase Realtime, persistent activity history.
6. **Document Management:** Private Supabase Storage bucket with RLS policies, signed URL downloads, file-type & size validation (`PDF`, `DOCX`, `XLSX`, `PNG`, `JPG`), categories, metadata rename, search/filter, authorized deletion.
7. **Dynamic Dashboard:** Real-time database aggregates showing Total Projects, Active Projects, Total Tasks, Completed Tasks, Pending Tasks (all non-completed tasks), Overdue Tasks (subset of pending tasks past due date), Tasks Under Review, upcoming deadlines, project completion percentages, task distribution chart, completion trend chart, recent activity, team workload summary, and project health indicators.

### P1 — Security, Usability & Professional Workflow Enhancements
8. **Authentication & Onboarding:** Login, registration/controlled onboarding, password reset, session persistence, protected routes, profile management, and safe isolated demo accounts for recruiter evaluation.
9. **Task Approval Workflow:** Team members submit work (`In Progress` → `Under Review`); authorized reviewers (`Admin` / `Project Manager`) approve (`Under Review` → `Completed`) or request changes (`Under Review` → `In Progress` with mandatory feedback), persisted in `task_reviews`.
10. **Team Management & Workload View:** Member directory, role/department filters, member profile & task breakdown, transparent task-count workload metrics (active, completed, overdue, upcoming).
11. **Calendar & Timeline:** Unified calendar showing task start dates, task deadlines, project deadlines, and overdue markers, with click-to-open navigation.
12. **Notification Centre:** Persistent in-app notifications (assignments, reassignments, review submissions, approvals, change requests, comments, approaching/overdue deadlines) with unread count and mark-as-read.
13. **Organization-Specific Project Templates:** 7 reusable templates tailored to Suro Bharati Sangeet Kala Kendra (Annual Cultural Festival, Student Admissions, Examination Management, Certificate Distribution, Workshop Management, Website Maintenance, Custom Project) with preview & edit before creation.

### P2 — Standout Engineering Features
14. **Project Health Score:** Transparent, rule-based calculation (`On Track`, `Needs Attention`, `At Risk`) derived from completion rate, overdue ratio, and upcoming deadline pressure, with explainable factor breakdown.
15. **AI Project Planner (Gemini API):** Server-side Gemini endpoint generating structured JSON project plans (description, tasks, priorities, durations, subtasks, milestones) with schema validation, user review/editing before saving, rate limiting, and graceful degradation if unconfigured.
16. **Reports & Analytics:** Project progress, task status, overdue task, and team workload reports with date-range & project filters, WorkSphere-branded print view, and CSV export.

### P3 — Optional Enhancements (If Schedule Permits)
17. **Gantt-Style Project Timeline** inside project detail views.
18. **PDF Report Export** alongside print-to-PDF and CSV export.

---

## 5. Non-Functional Requirements

- **Security:** Workspace-level isolation via PostgreSQL Row Level Security (RLS), server-side validation for sensitive workflows, private storage buckets, zero client-exposed secrets.
- **Accessibility:** WCAG AA contrast ratios, keyboard-navigable Kanban and dialogs, status communicated via icons/labels in addition to color.
- **Reliability:** Graceful loading skeletons, meaningful empty states, toast feedback, optimistic UI rollback on server errors.
- **Performance:** Indexed queries, TanStack Query caching & invalidation, code-split routes.

---

## 6. Out of Scope / Explicit Guardrails

- Email notification delivery is **not** claimed unless an SMTP/provider integration is explicitly configured and verified; in-app notifications are clearly labeled as in-app.
- No actual student, faculty, or employee personal records are used—all demonstration data is synthetic.
- No unauthenticated access to production workspaces or admin keys.
