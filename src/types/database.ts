export type WorkspaceRole = "admin" | "project_manager" | "team_member" | "viewer";
export type ProjectStatus = "active" | "on_hold" | "completed" | "archived";
export type TaskStatus = "todo" | "in_progress" | "under_review" | "completed";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type ReviewDecision = "submitted" | "approved" | "changes_requested";
export type RecurrenceRule = "daily" | "weekly" | "monthly";
export type RepositoryCategory =
  | "Credentials"
  | "Useful Links"
  | "Instructions"
  | "Business Information"
  | "Project Resources"
  | "Other";
export type RepositoryVisibility = "private" | "company" | "selected";

export type DocumentCategory =
  | "General"
  | "Planning"
  | "Event"
  | "Finance"
  | "Academic"
  | "Design"
  | "Report";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  department: string;
  job_title: string;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  contact_email: string;
  industry: string;
  location: string;
  website: string;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  is_active: boolean;
  deactivated_at: string | null;
  joined_at: string;
  profile?: Profile;
}

export interface Project {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  priority: TaskPriority;
  start_date: string | null;
  end_date: string | null;
  manager_id: string | null;
  created_by: string | null;
  template_key: string | null;
  is_restricted: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  manager?: Profile | null;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  project_role: "lead" | "contributor" | "observer";
  added_at: string;
  profile?: Profile;
}

export interface TaskAssignee {
  id: string;
  workspace_id: string;
  task_id: string;
  user_id: string;
  assigned_by: string | null;
  assigned_at: string;
  profile?: Profile | null;
}

export interface TaskWatcher {
  id: string;
  workspace_id: string;
  task_id: string;
  user_id: string;
  created_at: string;
  profile?: Profile | null;
}

export interface Task {
  id: string;
  workspace_id: string;
  project_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  start_date: string | null;
  due_date: string | null;
  labels: string[];
  position: number;
  progress_percent: number;
  assignee_id: string | null;
  reviewer_id: string | null;
  created_by: string | null;
  requires_approval: boolean;
  is_personal: boolean;
  recurrence_rule: RecurrenceRule | null;
  recurrence_parent_id: string | null;
  recurrence_occurrence_date: string | null;
  personal_notes: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  assignee?: Profile | null;
  assignees?: Profile[];
  watcher_ids?: string[];
  reviewer?: Profile | null;
  project?: Pick<Project, "id" | "name"> | null;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  position: number;
  created_at: string;
}

export interface TaskComment {
  id: string;
  workspace_id: string;
  task_id: string;
  author_id: string;
  parent_comment_id: string | null;
  content: string;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url" | "job_title"> | null;
}

export interface ProgressUpdate {
  id: string;
  workspace_id: string;
  project_id: string | null;
  task_id: string | null;
  author_id: string;
  title: string;
  work_completed: string;
  blockers: string;
  next_steps: string;
  summary: string;
  percent_complete: number;
  status_snapshot: TaskStatus | null;
  created_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url" | "job_title"> | null;
  task?: Pick<Task, "id" | "title"> | null;
  project?: Pick<Project, "id" | "name"> | null;
}

export interface ProjectDiscussion {
  id: string;
  workspace_id: string;
  project_id: string;
  author_id: string;
  parent_id: string | null;
  title: string | null;
  body: string;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url" | "job_title"> | null;
  project?: Pick<Project, "id" | "name"> | null;
}

export interface DocumentRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  task_id: string | null;
  uploaded_by: string;
  name: string;
  category: DocumentCategory;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
  updated_at: string;
  uploader?: Pick<Profile, "id" | "full_name" | "avatar_url"> | null;
  project?: Pick<Project, "id" | "name"> | null;
  task?: Pick<Task, "id" | "title"> | null;
}

export interface TaskReview {
  id: string;
  workspace_id: string;
  task_id: string;
  submitted_by: string | null;
  reviewer_id: string | null;
  decision: ReviewDecision;
  feedback: string;
  created_at: string;
  reviewer?: Pick<Profile, "id" | "full_name"> | null;
  submitter?: Pick<Profile, "id" | "full_name"> | null;
}

export interface NotificationItem {
  id: string;
  workspace_id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  link_path: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface ActivityLogItem {
  id: string;
  workspace_id: string;
  project_id: string | null;
  task_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor?: Pick<Profile, "id" | "full_name" | "avatar_url"> | null;
  project?: Pick<Project, "id" | "name"> | null;
}

export interface TemplateTaskSpec {
  title: string;
  description: string;
  priority: TaskPriority;
  relative_start_day: number;
  relative_due_day: number;
  labels: string[];
  subtasks?: string[];
}

export interface ProjectTemplate {
  id: string;
  workspace_id: string | null;
  key: string;
  name: string;
  category: string;
  description: string;
  default_tasks: TemplateTaskSpec[];
  is_system: boolean;
  created_at: string;
}

export interface RepositoryItem {
  id: string;
  workspace_id: string;
  project_id: string | null;
  title: string;
  category: RepositoryCategory;
  description: string;
  website_url: string;
  tags: string[];
  visibility: RepositoryVisibility;
  credential_username?: string;
  has_credential_password?: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  creator?: Pick<Profile, "id" | "full_name" | "avatar_url" | "department"> | null;
  project?: Pick<Project, "id" | "name"> | null;
  shared_members?: Pick<Profile, "id" | "full_name" | "avatar_url" | "email">[];
  shared_user_ids?: string[];
}

export type SupportCategory =
  | "Bug Report"
  | "Technical Issue"
  | "Complaint"
  | "Feature Request"
  | "General Feedback"
  | "Other";

export type SupportPriority = "low" | "medium" | "high" | "urgent";

export type SupportStatus =
  | "open"
  | "in_progress"
  | "awaiting_response"
  | "resolved"
  | "closed";

export interface SupportTicket {
  id: string;
  ticket_ref: string;
  workspace_id: string;
  requester_id: string;
  category: SupportCategory;
  subject: string;
  description: string;
  priority: SupportPriority;
  status: SupportStatus;
  current_page: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportTicketReply {
  id: string;
  ticket_id: string;
  author_id?: string;
  author_role: "user" | "developer";
  message: string;
  created_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url" | "email"> | null;
}

export interface SupportTicketInternalNote {
  id: string;
  ticket_id: string;
  author_id: string;
  note: string;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface SupportTicketAuditLog {
  id: string;
  ticket_id: string | null;
  actor_id: string | null;
  actor_role: "user" | "developer" | "system";
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DeveloperSupportTicketSummary extends SupportTicket {
  company_name: string;
  requester?: Pick<
    Profile,
    "id" | "full_name" | "email" | "avatar_url" | "department" | "job_title"
  > | null;
  reply_count?: number;
}
