# WorkSphere — Test & Verification Plan

---

## 1. Testing Strategy

WorkSphere uses a layered verification strategy matching P0–P2 requirements:

| Layer | Tool | Focus |
| :--- | :--- | :--- |
| **Unit Tests** | Vitest | Zod schemas (date range validation, file validation), Project Health Score engine, Dashboard aggregation math (Pending vs Overdue subset), Role permission helpers, CSV escaping |
| **Component Tests** | Vitest + React Testing Library | Status badges (non-color accessibility), Project Form validation, Review Decision modal |
| **End-to-End Tests** | Playwright | Login/Logout, Protected routes, Project creation, Task CRUD, Kanban drag-and-drop & rollback, Review submission & approval, Document upload/download, Role access restrictions |
| **Manual / Security Verification** | Supabase + Browser DevTools | Cross-workspace RLS isolation, Viewer write rejection, non-manager approval block, `GEMINI_API_KEY` absence in `dist/` bundle |

---

## 2. Core Test Cases

### 2.1 Multi-Tenant Authentication, Provisioning & Access Control
1. Provision Company A and Company B via `scripts/provision-company.mjs` and confirm both start with empty workspaces (`0` projects, `0` tasks, zero dashboard counts).
2. Unauthenticated visit to `/overview` or `/projects` redirects to `/login` (offering Employee Login & Admin Login, with zero demo mode or public registration).
3. Employee attempting `/admin/login` is rejected and signed out cleanly.
4. Admin A creates two employees via `/team` (`Create employee account`); employees sign in at `/employee/login` and are forced to change their temporary password on first login.
5. Admin A resets an employee password (`must_change_password = true`) or deactivates an employee (`is_active = false`); deactivated employees are immediately blocked across existing sessions, REST API calls, and Storage.
6. Admin A cannot deactivate self or demote/deactivate the last active Admin.
7. Company B users querying Company A projects, tasks, profiles, or Storage signed URLs receive `0` rows / `403`.

### 2.2 Dashboard & Metrics Integrity
1. Given 10 tasks (3 `completed`, 4 `in_progress` [2 overdue], 2 `todo` [1 overdue], 1 `under_review` [0 overdue]):
   - Total Tasks = `10`
   - Completed = `3`
   - Pending = `7` (`4 + 2 + 1`)
   - Overdue = `3` (`2 + 1`, strictly a subset of Pending)
   - Under Review = `1`
2. Creating or completing a task updates dashboard KPIs and project completion percentage immediately.
3. Project with `0` tasks displays `0%` progress without `NaN` or division errors.

### 2.3 Task Management & Kanban Board
1. Submitting a task with `due_date < start_date` fails form validation and DB constraint.
2. Dragging a task from `To Do` to `In Progress` persists across page reload.
3. Changing status via the accessible status dropdown updates PostgreSQL and activity logs.
4. Simulated network/RLS failure during drag-and-drop reverts the card back to its previous column and shows an error toast.

### 2.4 Task Approval Workflow
1. Team Member submits an `In Progress` task for review → status becomes `Under Review`, row added to `task_reviews` (`submitted`), notification created for Project Manager.
2. Project Manager requests changes with feedback → status returns to `In Progress`, feedback visible in task history, assignee notified.
3. Project Manager approves → status becomes `Completed`, `completed_at` populated, project progress increases.

### 2.5 Document Management
1. Uploading an invalid file type (e.g., `.exe`) or file > 10 MB is rejected before upload.
2. Uploading a valid `.pdf` / `.png` stores object in private bucket `project-documents`, writes metadata row in `documents`, and generates a working signed download URL.
3. Unauthorized user cannot request a signed URL for another project/workspace.

### 2.6 AI Project Planner
1. Missing `GEMINI_API_KEY` displays a non-blocking status banner while keeping all other modules functional.
2. Valid natural-language prompt returns Zod-validated JSON tasks for user preview/editing before saving.
