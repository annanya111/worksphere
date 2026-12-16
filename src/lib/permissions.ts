import type { Project, Task, TaskPriority, WorkspaceRole } from "@/types/database";
import { isDueWithinDays, isTaskOverdue } from "@/lib/date-formatting";

export interface DashboardMetrics {
  totalProjects: number;
  activeProjects: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  underReviewTasks: number;
  completionRate: number;
}

export function calculateProjectProgress(tasks: Pick<Task, "status">[]): number {
  if (tasks.length === 0) return 0;
  const completed = tasks.filter((task) => task.status === "completed").length;
  return Math.round((completed / tasks.length) * 100);
}

export function isTaskAssignedToUser(
  task: Pick<Task, "assignee_id" | "assignees"> & { assignee_ids?: string[] },
  userId?: string | null
): boolean {
  if (!userId) return false;
  if (task.assignee_id === userId) return true;
  if (task.assignee_ids?.includes(userId)) return true;
  return Boolean(task.assignees?.some((a) => a.id === userId));
}

const PRIORITY_SORT_WEIGHT: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * A non-completed task needs attention when it is Urgent priority (regardless of
 * deadline or assignee), overdue, or due within the next 48 hours.
 */
export function isTaskNeedsAttention(
  task: Pick<Task, "status" | "priority" | "due_date">,
  referenceDate: Date = new Date()
): boolean {
  if (task.status === "completed") return false;
  return (
    task.priority === "urgent" ||
    isTaskOverdue(task.due_date, task.status, referenceDate) ||
    isDueWithinDays(task.due_date, task.status, 2, referenceDate)
  );
}

function getAttentionTier(
  task: Pick<Task, "status" | "priority" | "due_date">,
  referenceDate: Date
): number {
  const overdue = isTaskOverdue(task.due_date, task.status, referenceDate);
  const urgent = task.priority === "urgent";
  if (overdue && urgent) return 0;
  if (overdue) return 1;
  if (urgent) return 2;
  return 3;
}

export function sortAttentionTasks<
  T extends Pick<Task, "status" | "priority" | "due_date"> & {
    created_at?: string;
    title?: string;
  },
>(tasks: T[], referenceDate: Date = new Date()): T[] {
  return [...tasks].sort((a, b) => {
    const tierDiff =
      getAttentionTier(a, referenceDate) - getAttentionTier(b, referenceDate);
    if (tierDiff !== 0) return tierDiff;

    const prioDiff =
      PRIORITY_SORT_WEIGHT[a.priority] - PRIORITY_SORT_WEIGHT[b.priority];
    if (prioDiff !== 0) return prioDiff;

    if (a.due_date && b.due_date) {
      const dateCmp = a.due_date.localeCompare(b.due_date);
      if (dateCmp !== 0) return dateCmp;
    } else if (a.due_date && !b.due_date) {
      return -1;
    } else if (!a.due_date && b.due_date) {
      return 1;
    }

    if (a.created_at && b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return (a.title ?? "").localeCompare(b.title ?? "");
  });
}

/**
 * Computes workspace dashboard metrics from unique task records.
 * Multi-assignee tasks are counted once regardless of assignee count.
 */
export function computeDashboardMetrics(
  projects: Pick<Project, "status">[],
  tasks: Pick<Task, "status" | "due_date">[],
  referenceDate: Date = new Date()
): DashboardMetrics {
  const totalProjects = projects.length;
  const activeProjects = projects.filter((p) => p.status === "active").length;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const pendingTasks = tasks.filter((t) => t.status !== "completed").length;
  const overdueTasks = tasks.filter((t) =>
    isTaskOverdue(t.due_date, t.status, referenceDate)
  ).length;
  const underReviewTasks = tasks.filter((t) => t.status === "under_review").length;
  const completionRate =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    totalProjects,
    activeProjects,
    totalTasks,
    completedTasks,
    pendingTasks,
    overdueTasks,
    underReviewTasks,
    completionRate,
  };
}

export function canCreateProjects(role?: WorkspaceRole | null): boolean {
  return role === "admin" || role === "project_manager";
}

export function canDeleteProjects(role?: WorkspaceRole | null): boolean {
  return role === "admin";
}

export function canManageProject(
  role?: WorkspaceRole | null,
  managerId?: string | null,
  currentUserId?: string | null
): boolean {
  if (role === "admin") return true;
  if (role === "project_manager") {
    return !managerId || managerId === currentUserId;
  }
  return false;
}

export function canContribute(role?: WorkspaceRole | null): boolean {
  return role === "admin" || role === "project_manager" || role === "team_member";
}

export function canAccessAdminPortal(role?: WorkspaceRole | null): boolean {
  return role === "admin";
}

export function canManageEmployees(role?: WorkspaceRole | null): boolean {
  return role === "admin";
}

export function validateAdminMutationGuard(params: {
  members: Array<{ id: string; user_id: string; role: WorkspaceRole; is_active: boolean }>;
  targetMemberId: string;
  targetUserId: string;
  currentUserId: string;
  nextRole: WorkspaceRole;
  nextIsActive: boolean;
}): string | null {
  if (params.targetUserId === params.currentUserId && !params.nextIsActive) {
    return "You cannot deactivate your own administrator account.";
  }
  const target = params.members.find((m) => m.id === params.targetMemberId);
  if (!target) return "Employee membership not found.";
  const isLosingAdmin =
    target.role === "admin" &&
    target.is_active &&
    (params.nextRole !== "admin" || !params.nextIsActive);
  if (isLosingAdmin) {
    const otherActiveAdmins = params.members.filter(
      (m) => m.id !== params.targetMemberId && m.role === "admin" && m.is_active
    );
    if (otherActiveAdmins.length === 0) {
      return "Cannot deactivate or demote the last active company administrator.";
    }
  }
  return null;
}

export function getRoleLabel(role?: WorkspaceRole | null): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "project_manager":
      return "Project Manager";
    case "team_member":
      return "Employee";
    case "viewer":
      return "Viewer";
    default:
      return "Employee";
  }
}
