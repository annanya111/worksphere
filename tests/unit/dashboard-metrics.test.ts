import { describe, expect, it } from "vitest";
import {
  calculateProjectProgress,
  canContribute,
  canCreateProjects,
  canDeleteProjects,
  canManageProject,
  computeDashboardMetrics,
  isTaskAssignedToUser,
  isTaskNeedsAttention,
  sortAttentionTasks,
} from "@/lib/permissions";
import { isTaskOverdue } from "@/lib/date-formatting";

describe("Dashboard & Progress Metrics", () => {
  const referenceDate = new Date("2026-12-14T12:00:00Z");

  it("handles empty projects and zero tasks without NaN", () => {
    const metrics = computeDashboardMetrics([], [], referenceDate);
    expect(metrics).toEqual({
      totalProjects: 0,
      activeProjects: 0,
      totalTasks: 0,
      completedTasks: 0,
      pendingTasks: 0,
      overdueTasks: 0,
      underReviewTasks: 0,
      completionRate: 0,
    });
    expect(calculateProjectProgress([])).toBe(0);
  });

  it("computes overdue as a strict subset of pending and never double-counts", () => {
    const projects = [
      { status: "active" as const },
      { status: "completed" as const },
      { status: "archived" as const },
    ];
    const tasks = [
      // Completed with past due date -> NOT overdue, NOT pending
      { status: "completed" as const, due_date: "2026-12-01" },
      // Completed on time
      { status: "completed" as const, due_date: "2026-12-20" },
      // To Do past due -> pending + overdue
      { status: "todo" as const, due_date: "2026-12-10" },
      // In Progress past due -> pending + overdue
      { status: "in_progress" as const, due_date: "2026-12-13" },
      // Under Review future due -> pending + underReview, NOT overdue
      { status: "under_review" as const, due_date: "2026-12-22" },
      // To Do without due date -> pending, NOT overdue
      { status: "todo" as const, due_date: null },
    ];

    const metrics = computeDashboardMetrics(projects, tasks, referenceDate);
    expect(metrics.totalProjects).toBe(3);
    expect(metrics.activeProjects).toBe(1);
    expect(metrics.totalTasks).toBe(6);
    expect(metrics.completedTasks).toBe(2);
    expect(metrics.pendingTasks).toBe(4);
    expect(metrics.overdueTasks).toBe(2);
    expect(metrics.underReviewTasks).toBe(1);
    expect(metrics.completedTasks + metrics.pendingTasks).toBe(metrics.totalTasks);
    expect(metrics.completionRate).toBe(33);
  });

  it("treats tasks due today as not overdue yet", () => {
    expect(isTaskOverdue("2026-12-14", "in_progress", referenceDate)).toBe(false);
    expect(isTaskOverdue("2026-12-13", "in_progress", referenceDate)).toBe(true);
    expect(isTaskOverdue("2026-12-10", "completed", referenceDate)).toBe(false);
  });
});

describe("Role-Based Permission Helpers", () => {
  it("enforces create, manage, delete, and contribute permissions by role", () => {
    expect(canCreateProjects("admin")).toBe(true);
    expect(canCreateProjects("project_manager")).toBe(true);
    expect(canCreateProjects("team_member")).toBe(false);
    expect(canCreateProjects("viewer")).toBe(false);

    expect(canDeleteProjects("admin")).toBe(true);
    expect(canDeleteProjects("project_manager")).toBe(false);
    expect(canDeleteProjects("team_member")).toBe(false);

    expect(canManageProject("admin", "other-user", "u1")).toBe(true);
    expect(canManageProject("project_manager", "u1", "u1")).toBe(true);
    expect(canManageProject("project_manager", "u2", "u1")).toBe(false);
    expect(canManageProject("team_member", "u1", "u1")).toBe(false);

    expect(canContribute("team_member")).toBe(true);
    expect(canContribute("viewer")).toBe(false);
  });
});

describe("Needs Attention Filtering, Sorting & Multi-Assignee Matching", () => {
  const referenceDate = new Date("2026-12-16T17:15:00Z");

  it("includes Urgent tasks regardless of deadline or assignee (e.g., 'do work' due Dec 25), overdue tasks, and 48h deadlines", () => {
    const doWork = {
      id: "t-do-work",
      title: "do work",
      status: "todo" as const,
      priority: "urgent" as const,
      due_date: "2026-12-25",
    };
    const urgentNoDeadline = {
      id: "t-urgent-nodate",
      title: "Urgent unscheduled",
      status: "in_progress" as const,
      priority: "urgent" as const,
      due_date: null,
    };
    const dueWithin48h = {
      id: "t-48h",
      title: "Due in 48h",
      status: "todo" as const,
      priority: "medium" as const,
      due_date: "2026-12-18",
    };
    const overdue = {
      id: "t-overdue",
      title: "Past due",
      status: "in_progress" as const,
      priority: "high" as const,
      due_date: "2026-12-14",
    };
    const overdueAndUrgent = {
      id: "t-overdue-urgent",
      title: "Past due urgent",
      status: "todo" as const,
      priority: "urgent" as const,
      due_date: "2026-12-15",
    };
    const completedUrgent = {
      id: "t-done",
      title: "Completed urgent",
      status: "completed" as const,
      priority: "urgent" as const,
      due_date: "2026-12-10",
    };
    const futureLow = {
      id: "t-later",
      title: "Future normal",
      status: "todo" as const,
      priority: "low" as const,
      due_date: "2026-12-25",
    };

    expect(isTaskNeedsAttention(doWork, referenceDate)).toBe(true);
    expect(isTaskNeedsAttention(urgentNoDeadline, referenceDate)).toBe(true);
    expect(isTaskNeedsAttention(dueWithin48h, referenceDate)).toBe(true);
    expect(isTaskNeedsAttention(overdue, referenceDate)).toBe(true);
    expect(isTaskNeedsAttention(completedUrgent, referenceDate)).toBe(false);
    expect(isTaskNeedsAttention(futureLow, referenceDate)).toBe(false);

    const sorted = sortAttentionTasks(
      [futureLow, doWork, dueWithin48h, overdue, urgentNoDeadline, overdueAndUrgent, completedUrgent]
        .filter((t) => isTaskNeedsAttention(t, referenceDate)),
      referenceDate
    );

    expect(sorted.map((t) => t.id)).toEqual([
      "t-overdue-urgent",
      "t-overdue",
      "t-do-work",
      "t-urgent-nodate",
      "t-48h",
    ]);
  });

  it("matches tasks assigned through task_assignees (multi-assignee)", () => {
    const task = {
      assignee_id: "user-1",
      assignee_ids: ["user-1", "user-sohini"],
      assignees: [{ id: "user-1" } as never, { id: "user-sohini" } as never],
    };
    expect(isTaskAssignedToUser(task, "user-1")).toBe(true);
    expect(isTaskAssignedToUser(task, "user-sohini")).toBe(true);
    expect(isTaskAssignedToUser(task, "user-other")).toBe(false);
  });
});
