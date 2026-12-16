import type { Project, Task } from "@/types/database";
import { isDueWithinDays, isTaskOverdue } from "@/lib/date-formatting";

export type HealthStatus = "On Track" | "Needs Attention" | "At Risk";

export interface ProjectHealthResult {
  score: number;
  status: HealthStatus;
  completionRate: number;
  overdueCount: number;
  upcomingDueSoonCount: number;
  factors: string[];
}

/**
 * Transparent rule-based project health calculation.
 * Never fabricates arbitrary percentages: every point deduction is itemized in `factors`.
 */
export function evaluateProjectHealth(
  project: Pick<Project, "status" | "end_date">,
  tasks: Pick<Task, "status" | "due_date">[],
  referenceDate: Date = new Date()
): ProjectHealthResult {
  if (tasks.length === 0) {
    return {
      score: 100,
      status: "On Track",
      completionRate: 0,
      overdueCount: 0,
      upcomingDueSoonCount: 0,
      factors: ["No tasks added yet — baseline status is On Track."],
    };
  }

  const completed = tasks.filter((t) => t.status === "completed").length;
  const completionRate = Math.round((completed / tasks.length) * 100);

  if (project.status === "completed" || completed === tasks.length) {
    return {
      score: 100,
      status: "On Track",
      completionRate: 100,
      overdueCount: 0,
      upcomingDueSoonCount: 0,
      factors: ["All project tasks are completed."],
    };
  }

  const overdueCount = tasks.filter((t) =>
    isTaskOverdue(t.due_date, t.status, referenceDate)
  ).length;

  const upcomingDueSoonCount = tasks.filter(
    (t) =>
      t.status === "todo" &&
      isDueWithinDays(t.due_date, t.status, 3, referenceDate)
  ).length;

  let score = 100;
  const factors: string[] = [];

  if (overdueCount > 0) {
    const overduePenalty = Math.min(55, Math.round((overdueCount / tasks.length) * 80));
    score -= overduePenalty;
    factors.push(
      `${overdueCount} overdue ${overdueCount === 1 ? "task" : "tasks"} (-${overduePenalty} pts)`
    );
  }

  if (upcomingDueSoonCount > 0) {
    const soonPenalty = Math.min(20, upcomingDueSoonCount * 8);
    score -= soonPenalty;
    factors.push(
      `${upcomingDueSoonCount} unstarted task(s) due within 3 days (-${soonPenalty} pts)`
    );
  }

  const todayIso = referenceDate.toISOString().slice(0, 10);
  if (project.end_date && project.end_date < todayIso && completed < tasks.length) {
    score -= 25;
    factors.push("Project target end date has passed with open tasks (-25 pts)");
  }

  if (factors.length === 0) {
    factors.push(
      `${completionRate}% task completion with zero overdue deliverables.`
    );
  }

  score = Math.max(0, Math.min(100, score));
  const status: HealthStatus =
    score >= 75 ? "On Track" : score >= 50 ? "Needs Attention" : "At Risk";

  return {
    score,
    status,
    completionRate,
    overdueCount,
    upcomingDueSoonCount,
    factors,
  };
}
