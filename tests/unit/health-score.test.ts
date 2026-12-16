import { describe, expect, it } from "vitest";
import { evaluateProjectHealth } from "@/lib/project-health";
import {
  canAccessAdminPortal,
  canManageEmployees,
  computeDashboardMetrics,
  isTaskAssignedToUser,
  validateAdminMutationGuard,
} from "@/lib/permissions";
import type { Task } from "@/types/database";

describe("Rule-Based Project Health Score", () => {
  const refDate = new Date("2026-12-14T12:00:00Z");

  it("handles empty projects cleanly as On Track with 0% completion", () => {
    const res = evaluateProjectHealth({ status: "active", end_date: null }, [], refDate);
    expect(res.status).toBe("On Track");
    expect(res.score).toBe(100);
    expect(res.completionRate).toBe(0);
    expect(res.factors[0]).toContain("No tasks added yet");
  });

  it("downgrades health transparently when tasks are overdue or end_date passed", () => {
    const res = evaluateProjectHealth(
      { status: "active", end_date: "2026-12-10" },
      [
        { status: "in_progress", due_date: "2026-12-08" },
        { status: "todo", due_date: "2026-12-09" },
      ],
      refDate
    );
    expect(res.status).toBe("At Risk");
    expect(res.score).toBeLessThan(50);
    expect(res.overdueCount).toBe(2);
    expect(res.factors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Multi-Tenant Admin Guards & Shared Task Accounting", () => {
  it("restricts Admin Portal and employee account management strictly to active admins", () => {
    expect(canAccessAdminPortal("admin")).toBe(true);
    expect(canAccessAdminPortal("project_manager")).toBe(false);
    expect(canAccessAdminPortal("team_member")).toBe(false);
    expect(canAccessAdminPortal("viewer")).toBe(false);

    expect(canManageEmployees("admin")).toBe(true);
    expect(canManageEmployees("team_member")).toBe(false);
  });

  it("prevents deactivating self or demoting/deactivating the last active company admin", () => {
    const singleAdminMembers = [
      { id: "m1", user_id: "u1", role: "admin" as const, is_active: true },
      { id: "m2", user_id: "u2", role: "team_member" as const, is_active: true },
    ];

    expect(
      validateAdminMutationGuard({
        members: singleAdminMembers,
        targetMemberId: "m1",
        targetUserId: "u1",
        currentUserId: "u1",
        nextRole: "admin",
        nextIsActive: false,
      })
    ).toContain("your own administrator account");

    expect(
      validateAdminMutationGuard({
        members: singleAdminMembers,
        targetMemberId: "m1",
        targetUserId: "u1",
        currentUserId: "u-other",
        nextRole: "team_member",
        nextIsActive: true,
      })
    ).toContain("last active company administrator");

    const twoAdmins = [
      ...singleAdminMembers,
      { id: "m3", user_id: "u3", role: "admin" as const, is_active: true },
    ];
    expect(
      validateAdminMutationGuard({
        members: twoAdmins,
        targetMemberId: "m3",
        targetUserId: "u3",
        currentUserId: "u1",
        nextRole: "team_member",
        nextIsActive: false,
      })
    ).toBeNull();
  });

  it("counts unique shared tasks once and checks multi-assignee membership", () => {
    const sharedTask = {
      id: "task-1",
      status: "in_progress",
      due_date: "2026-12-20",
      assignee_id: "u1",
      assignees: [{ id: "u1" }, { id: "u2" }],
    } as unknown as Task;

    expect(isTaskAssignedToUser(sharedTask, "u1")).toBe(true);
    expect(isTaskAssignedToUser(sharedTask, "u2")).toBe(true);
    expect(isTaskAssignedToUser(sharedTask, "u3")).toBe(false);

    const metrics = computeDashboardMetrics(
      [{ status: "active" }],
      [sharedTask],
      new Date("2026-12-14T12:00:00Z")
    );
    expect(metrics.totalTasks).toBe(1);
    expect(metrics.pendingTasks).toBe(1);
  });
});
