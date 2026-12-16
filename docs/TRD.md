# WorkSphere — Technical Requirements Document (TRD)

**Version:** 1.0  
**Target Stack:** React 18 + Vite + TypeScript + Tailwind CSS + Supabase + Google Gemini API + Vercel

---

## 1. System Architecture Overview

WorkSphere follows a modern **Jamstack / BaaS + Edge** architecture:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        Client (Vercel / Vite SPA)                       │
│  React 18 + TypeScript + Tailwind CSS + shadcn/ui + React Router v6     │
│  TanStack Query (Server Cache) + React Hook Form + Zod + dnd-kit        │
└───────────────┬───────────────────────────────┬─────────────────────────┘
                │ HTTPS / WSS                   │ HTTPS (Authenticated JWT)
                ▼                               ▼
┌───────────────────────────────┐ ┌───────────────────────────────────────┐
│      Supabase Platform        │ │   Server-Side AI Proxy Endpoint       │
│  • Supabase Auth (JWT/Session)│ │   (Vercel Serverless / Supabase Edge) │
│  • PostgreSQL + RLS Policies  │ │   • Verifies Supabase JWT & Role      │
│  • Storage (Private Buckets)  │ │   • Rate-limits requests per user     │
│  • Realtime (Postgres Changes)│ │   • Calls Google Gemini API           │
└───────────────────────────────┘ │   • Validates JSON output via Zod     │
                                  └───────────────────────────────────────┘
```

### Architectural Rationale
1. **Supabase (PostgreSQL + Auth + Storage + Realtime):** Provides enterprise-grade relational integrity, Row Level Security (RLS) enforced at the database engine layer, private object storage with signed URLs, and WebSocket real-time synchronization within free-tier limits.
2. **React + Vite + TypeScript:** Delivers fast HMR during development, strict type safety across API contracts and forms, and optimized static asset bundling for Vercel deployment.
3. **TanStack Query:** Eliminates manual loading/error boilerplate, provides stale-while-revalidate caching, supports optimistic updates with rollback (critical for Kanban drag-and-drop), and simplifies cache invalidation after mutations.
4. **Server-Side AI Proxy (`/api/ai-planner` & `supabase/functions/ai-project-planner`):** Ensures `GEMINI_API_KEY` never enters the browser bundle. Both a Supabase Edge Function implementation and a Vercel Serverless Function implementation are maintained in the repository so deployment works smoothly whether deployed via Vercel Git integration or Supabase CLI.

---

## 2. Technology Stack & Versions

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Core** | React `^18.3.1`, Vite `^6.0.x`, TypeScript `^5.6.x` | UI runtime, fast bundler, static typing |
| **Styling & UI** | Tailwind CSS `^3.4.x`, Radix UI (`shadcn/ui` pattern), `lucide-react` | Editorial design system, accessible components, crisp iconography |
| **Routing** | `react-router-dom` `^6.28.x` | Nested authenticated layouts, protected routes, URL-driven drawers/tabs |
| **Data Fetching** | `@tanstack/react-query` `^5.62.x`, `@supabase/supabase-js` `^2.47.x` | Query caching, mutations, optimistic Kanban updates, Supabase client |
| **Forms & Validation** | `react-hook-form`, `@hookform/resolvers`, `zod` | Schema-driven client and server-side validation |
| **Interactivity & Charts** | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `recharts`, `date-fns` | Accessible drag-and-drop Kanban, analytical charts, date math |
| **AI Integration** | Google Gemini API (`gemini-2.5-flash` via REST / `@google/genai` server-side) | Structured project planning, summarization, overdue risk analysis |
| **Testing** | `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test` | Unit, component, integration, and E2E verification |
| **Hosting** | Vercel (Frontend + Serverless API) + Supabase (DB, Auth, Storage, Realtime) | Zero-cost free-tier compatible production deployment |

---

## 3. Proposed Repository & Folder Structure

```text
D:\Work Sphere\
├── .env.example
├── .gitignore
├── README.md
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── tailwind.config.ts
├── postcss.config.js
├── vite.config.ts
├── vercel.json
├── docs/
│   ├── PRD.md
│   ├── TRD.md
│   ├── DATABASE_SCHEMA.md
│   ├── DESIGN_SYSTEM.md
│   ├── FEATURE_CHECKLIST.md
│   ├── IMPLEMENTATION_PLAN.md
│   ├── SECURITY.md
│   └── TEST_PLAN.md
├── public/
│   ├── favicon.svg
│   └── branding/
│       ├── logo.svg
│       ├── logo-light.svg
│       ├── logo-dark.svg
│       └── logomark.svg
├── api/
│   └── ai-planner.ts                # Vercel Serverless Function (Gemini proxy)
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql
│   │   ├── 0002_rls_policies.sql
│   │   ├── 0003_functions_and_triggers.sql
│   │   ├── 0004_storage_policies.sql
│   │   ├── 0005_grants_and_hardening.sql
│   │   └── 0006_task_progress_and_templates.sql
│   ├── seed.sql                     # Synthetic demonstration data (Suro Bharati)
│   └── functions/
│       └── ai-project-planner/
│           └── index.ts             # Supabase Edge Function equivalent
├── tests/
│   ├── unit/                        # Vitest unit & health-score / validation tests
│   └── e2e/                         # Playwright E2E role & workflow specs
└── src/
    ├── preview/
    │   └── previewStore.ts          # Local-only dev preview store (disabled in production)
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── types/
    │   ├── database.ts              # Typed DB entities & enums
    │   └── domain.ts                # Computed domain types (health, workload, AI)
    ├── lib/
    │   ├── supabase.ts              # Supabase browser client (anon key only)
    │   ├── utils.ts                 # cn(), formatting, CSV export helpers
    │   ├── permissions.ts           # UI permission helpers mirroring RLS
    │   ├── project-health.ts        # Rule-based project health score engine
    │   └── validators/              # Zod schemas (auth, project, task, document, ai)
    ├── contexts/
    │   └── AuthContext.tsx          # Session, profile, active workspace & role state
    ├── hooks/
    │   ├── useDashboard.ts
    │   ├── useProjects.ts
    │   ├── useTasks.ts
    │   ├── useTeam.ts
    │   ├── useDocuments.ts
    │   ├── useNotifications.ts
    │   ├── useDiscussions.ts
    │   └── useRealtimeSync.ts
    ├── components/
    │   ├── ui/                      # Reusable shadcn/ui accessible primitives
    │   ├── layout/                  # Sidebar, Topbar, MobileNav, ProtectedRoute, GlobalSearch
    │   ├── branding/                # WorkSphereLogo component
    │   ├── dashboard/               # KPI cards, Recharts graphs, Health badges, Activity feed
    │   ├── projects/                # Project cards, modals, template picker, health tooltip
    │   ├── kanban/                  # KanbanBoard, KanbanColumn, TaskCard, TaskDetailDrawer
    │   ├── tasks/                   # TaskForm, SubtasksList, ReviewModal, ProgressUpdates
    │   ├── documents/               # UploadDropzone, DocumentTable, PreviewDialog
    │   ├── communication/           # CommentsThread, ProjectDiscussions
    │   ├── notifications/           # NotificationPopover
    │   └── ai/                      # AIPlannerPanel, AIPlanReviewEditor
    └── pages/
        ├── auth/                    # LoginPage, RegisterPage, ResetPasswordPage
        ├── OverviewPage.tsx
        ├── ProjectsPage.tsx
        ├── ProjectDetailPage.tsx
        ├── MyTasksPage.tsx
        ├── TeamPage.tsx
        ├── CalendarPage.tsx
        ├── DocumentsPage.tsx
        ├── MessagesPage.tsx
        ├── ReportsPage.tsx
        ├── AIAssistantPage.tsx
        └── SettingsPage.tsx
```

---

## 4. Key Engineering Mechanics

### 4.1 Dashboard & Task Aggregation Rules
- **Total Tasks:** Count of all non-deleted tasks in the active workspace (or user-scoped view).
- **Completed Tasks:** `status = 'completed'`.
- **Pending Tasks:** `status IN ('todo', 'in_progress', 'under_review')` (every non-completed task).
- **Overdue Tasks:** `status != 'completed' AND due_date < CURRENT_DATE` (strictly a subset of Pending tasks).
- **Tasks Under Review:** `status = 'under_review'`.
- **Project Progress:** `total_tasks === 0 ? 0 : Math.round((completed_tasks / total_tasks) * 100)`.

### 4.2 Optimistic Kanban & Approval Integrity
- Moving a task between `To Do` and `In Progress` or submitting to `Under Review` uses optimistic React Query updates and triggers a server-side validation check.
- Moving a task out of `Under Review` to `Completed` (approval) or back to `In Progress` (request changes) executes a PostgreSQL RPC (`review_task_decision`) that:
  1. Verifies the caller is an `admin` or `project_manager` in that workspace/project.
  2. Inserts an immutable row in `task_reviews` (reviewer_id, decision, feedback, created_at).
  3. Updates `tasks.status` atomically.
  4. Inserts a notification for the assignee and writes an entry to `activity_logs`.
- If a direct table update attempts to bypass review without authorization, PostgreSQL RLS / trigger rejects the update and the UI rolls back cleanly with an explanatory toast.

### 4.3 Rule-Based Project Health Score
Evaluated deterministically in `src/lib/project-health.ts`:
- **Empty / No-Tasks Project:** Marked as `On Track` (or `No Tasks Yet` indicator without fabricated percentages).
- **Scoring Deductions from 100:**
  - Overdue Ratio penalty: up to `-50` points (`overdue_count / active_or_total * 60`).
  - Upcoming At-Risk Deadlines (due within 48h and still `todo`): up to `-25` points.
  - Schedule Slippage (past project `end_date` with incomplete tasks): `-30` points.
- **Thresholds:** `>= 75` → **On Track**, `50–74` → **Needs Attention**, `< 50` → **At Risk**.
- Every score exposes the exact factor breakdown in a tooltip/popover.

### 4.4 Real-Time Synchronization
- Subscribes to Supabase Realtime `postgres_changes` filtered by `workspace_id` for `tasks`, `task_comments`, `progress_updates`, `project_discussions`, and `notifications` (filtered by `user_id`), invalidating only affected TanStack Query keys.

### 4.5 AI Integration Architecture
- Client sends `{ prompt, actionType, projectContext }` with Supabase `Authorization: Bearer <access_token>` header to `/api/ai-planner` (or Edge Function).
- Server verifies JWT via Supabase Auth, verifies role (`admin` or `project_manager`), checks recent AI calls in `activity_logs` for rate limiting (e.g., max 15 requests/hour/user), strips any PII, calls Gemini API (`responseMimeType: "application/json"`), validates the JSON against a strict Zod schema, and returns structured output.
- If `GEMINI_API_KEY` is missing or Gemini returns 429/5xx, the endpoint returns a structured `{ available: false, reason }` or HTTP 503/429 error so the UI informs the user cleanly while keeping all other modules 100% operational.
