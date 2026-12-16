# WorkSphere — Database Schema & Architecture

**Database Engine:** PostgreSQL 15+ (via Supabase)  
**Migration Strategy:** Version-controlled SQL files under `supabase/migrations/`

---

## 1. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    workspaces ||--o{ workspace_members : "has"
    profiles ||--o{ workspace_members : "belongs to"
    workspaces ||--o{ projects : "owns"
    workspaces ||--o{ project_templates : "defines"
    profiles ||--o{ projects : "creates / manages"
    projects ||--o{ project_members : "assigns"
    profiles ||--o{ project_members : "participates in"
    projects ||--o{ tasks : "contains"
    tasks ||--o{ task_assignees : "shared across"
    profiles ||--o{ task_assignees : "collaborates on"
    tasks ||--o{ task_watchers : "watched by"
    profiles ||--o{ task_watchers : "follows"
    tasks ||--o{ subtasks : "breaks down into"
    tasks ||--o{ task_comments : "has"
    tasks ||--o{ progress_updates : "tracks"
    tasks ||--o{ task_reviews : "reviewed via"
    projects ||--o{ project_discussions : "hosts"
    projects ||--o{ documents : "stores"
    tasks ||--o{ documents : "attaches"
    profiles ||--o{ notifications : "receives"
    workspaces ||--o{ activity_logs : "audits"

    workspaces {
        uuid id PK
        text name
        text slug UK
        text description
        text contact_email
        text industry
        text location
        text website
        boolean is_demo
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    profiles {
        uuid id PK
        text email UK
        text full_name
        text avatar_url
        text department
        text job_title
        boolean is_active
        boolean must_change_password
        timestamptz created_at
        timestamptz updated_at
    }

    workspace_members {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        workspace_role role
        boolean is_active
        timestamptz deactivated_at
        timestamptz joined_at
    }

    projects {
        uuid id PK
        uuid workspace_id FK
        text name
        text description
        project_status status
        task_priority priority
        date start_date
        date end_date
        uuid manager_id FK
        uuid created_by FK
        text template_key
        boolean is_restricted
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }

    project_members {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        text project_role
        timestamptz added_at
    }

    tasks {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK "nullable for standalone tasks"
        text title
        text description
        task_status status
        task_priority priority
        date start_date
        date due_date
        text[] labels
        integer position
        integer progress_percent
        uuid assignee_id FK
        uuid reviewer_id FK
        uuid created_by FK
        boolean requires_approval
        boolean is_personal
        text recurrence_rule "daily|weekly|monthly"
        uuid recurrence_parent_id FK
        date recurrence_occurrence_date
        text personal_notes
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    task_assignees {
        uuid id PK
        uuid task_id FK
        uuid user_id FK
        uuid assigned_by FK
        timestamptz assigned_at
    }

    task_watchers {
        uuid id PK
        uuid task_id FK
        uuid user_id FK
        timestamptz created_at
    }

    subtasks {
        uuid id PK
        uuid task_id FK
        text title
        boolean is_completed
        integer position
        timestamptz created_at
    }

    task_comments {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid author_id FK
        uuid parent_comment_id FK
        text content
        timestamptz created_at
        timestamptz updated_at
    }

    progress_updates {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid task_id FK
        uuid author_id FK
        text summary
        integer percent_complete
        text status_snapshot
        timestamptz created_at
    }

    project_discussions {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid author_id FK
        uuid parent_id FK
        text title
        text body
        timestamptz created_at
        timestamptz updated_at
    }

    documents {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid task_id FK
        uuid uploaded_by FK
        text name
        text category
        text storage_path UK
        text mime_type
        bigint file_size_bytes
        timestamptz created_at
        timestamptz updated_at
    }

    task_reviews {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid submitted_by FK
        uuid reviewer_id FK
        review_decision decision
        text feedback
        timestamptz created_at
    }

    notifications {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        text type
        text title
        text message
        text link_path
        boolean is_read
        timestamptz read_at
        timestamptz created_at
    }

    activity_logs {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid task_id FK
        uuid actor_id FK
        text action
        text entity_type
        uuid entity_id
        jsonb metadata
        timestamptz created_at
    }

    project_templates {
        uuid id PK
        uuid workspace_id FK
        text key
        text name
        text category
        text description
        jsonb default_tasks
        boolean is_system
        timestamptz created_at
    }
```

---

## 2. Custom PostgreSQL Enums

- `workspace_role`: `'admin'`, `'project_manager'`, `'team_member'`, `'viewer'`
- `project_status`: `'active'`, `'on_hold'`, `'completed'`, `'archived'`
- `task_status`: `'todo'`, `'in_progress'`, `'under_review'`, `'completed'`
- `task_priority`: `'low'`, `'medium'`, `'high'`, `'urgent'`
- `review_decision`: `'submitted'`, `'approved'`, `'changes_requested'`

---

## 3. Core Tables & Constraints

### 3.1 `profiles`
Linked 1:1 to `auth.users(id)` via `ON DELETE CASCADE`. Automatically provisioned by an `after insert on auth.users` database trigger (`handle_new_user`).

### 3.2 `workspaces` & `workspace_members`
- `workspaces.slug` is `UNIQUE`.
- `workspace_members` enforces `UNIQUE (workspace_id, user_id)` so a user has exactly one role per workspace.
- `is_demo` boolean flag clearly marks synthetic demonstration workspaces.

### 3.3 `projects` & `project_members`
- `projects.workspace_id` references `workspaces(id) ON DELETE CASCADE`.
- `projects.manager_id` references `profiles(id) ON DELETE SET NULL`.
- Check constraint: `CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)`.
- `project_members` enforces `UNIQUE (project_id, user_id)`.

### 3.4 `tasks` & `subtasks`
- `tasks` carries denormalized `workspace_id` (validated via trigger to match `projects.workspace_id`) for fast, index-backed RLS filtering without deep joins on every row scan.
- Check constraint: `CHECK (due_date IS NULL OR start_date IS NULL OR due_date >= start_date)`.
- `completed_at` is automatically stamped when `status = 'completed'` and cleared when reopened.
- `subtasks` references `tasks(id) ON DELETE CASCADE`.

### 3.5 Communication & Review Tables
- `task_comments`: Supports threaded replies via self-referential `parent_comment_id ON DELETE CASCADE`.
- `progress_updates`: Structured updates tied to a task and/or project, with `percent_complete CHECK (0..100)`.
- `project_discussions`: Supports top-level project threads (`parent_id IS NULL`) and nested replies (`parent_id` FK).
- `task_reviews`: Immutable audit trail of review submissions (`submitted`), approvals (`approved`), and change requests (`changes_requested`).

### 3.6 `documents`
- Stores metadata only (`name`, `category`, `storage_path`, `mime_type`, `file_size_bytes`); actual binary files live in a private Supabase Storage bucket (`project-documents`) organized as `<workspace_id>/<project_id>/<uuid>-<sanitized_filename>`.
- Check constraints enforce allowed MIME types and `file_size_bytes > 0 AND file_size_bytes <= 10485760` (10 MB configurable limit).

### 3.7 `notifications` & `activity_logs`
- `notifications`: User-scoped (`user_id`), indexed by `(user_id, is_read, created_at DESC)`.
- `activity_logs`: Workspace-scoped audit stream with JSONB metadata for project/task event timelines.

### 3.8 `project_templates`
- Stores both system-wide cultural/educational templates (`is_system = true`, `workspace_id IS NULL`) and optional workspace-custom templates (`workspace_id` set).
- `default_tasks` stores structured JSON array of `{ title, description, priority, relative_start_day, relative_due_day, labels, subtasks }`.

---

## 4. Transactional Database Functions (RPCs)

To prevent partial writes and enforce authorization atomically:
1. **`create_project_with_tasks(...)`**: Inserts a project, adds the creator/manager to `project_members`, optionally bulk-inserts tasks and subtasks from a template or AI plan, and logs activity in a single transaction.
2. **`submit_task_for_review(p_task_id uuid, p_note text)`**: Verifies assignee/team permission, transitions task from `in_progress`/`todo` to `under_review`, records a `'submitted'` row in `task_reviews`, notifies the reviewer/project manager, and writes an activity log.
3. **`review_task_decision(p_task_id uuid, p_decision review_decision, p_feedback text)`**: Verifies caller is `admin` or `project_manager`, requires non-empty `p_feedback` when `p_decision = 'changes_requested'`, updates task status (`completed` or `in_progress`), inserts `task_reviews`, notifies assignee, and writes an activity log.

---

## 5. Indexing Strategy

- Foreign keys and RLS predicates indexed:
  - `idx_workspace_members_user_workspace (user_id, workspace_id)`
  - `idx_projects_workspace_status (workspace_id, status)`
  - `idx_tasks_workspace_status_due (workspace_id, status, due_date)`
  - `idx_tasks_project_status_pos (project_id, status, position)`
  - `idx_tasks_assignee (assignee_id, status)`
  - `idx_notifications_user_unread (user_id, is_read, created_at DESC)`
  - `idx_activity_logs_workspace_created (workspace_id, created_at DESC)`
  - `idx_documents_project (project_id, category)`
