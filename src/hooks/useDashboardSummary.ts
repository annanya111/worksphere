import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO, subDays } from "date-fns";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { ActivityLogItem, Profile, Project, Task } from "@/types/database";
import {
  computeDashboardMetrics,
  isTaskAssignedToUser,
  isTaskNeedsAttention,
  sortAttentionTasks,
} from "@/lib/permissions";
import { isTaskOverdue } from "@/lib/date-formatting";
import { evaluateProjectHealth, type ProjectHealthResult } from "@/lib/project-health";

export interface ProjectProgressSummary {
  id: string;
  name: string;
  status: Project["status"];
  end_date: string | null;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  progressPercent: number;
  health: ProjectHealthResult;
}

export interface StatusChartDatum {
  name: string;
  value: number;
  color: string;
}

export interface TrendChartDatum {
  date: string;
  completed: number;
  created: number;
}

export type HydratedDashboardTask = Task & { assignee_ids: string[] };

export function useDashboardSummary() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;

  // Keep Overview synchronized in real time when tasks, assignments, or projects change
  React.useEffect(() => {
    if (!wsId || typeof supabase.channel !== "function") return;

    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    };

    const channel = supabase
      .channel(`worksphere-overview-${wsId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `workspace_id=eq.${wsId}`,
        },
        invalidateAll
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "task_assignees",
          filter: `workspace_id=eq.${wsId}`,
        },
        invalidateAll
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: `workspace_id=eq.${wsId}`,
        },
        invalidateAll
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [wsId, queryClient]);

  return useQuery({
    queryKey: ["dashboard-summary", wsId, user?.id],
    enabled: Boolean(wsId),
    queryFn: async () => {
      const workspaceId = wsId!;
      const [projectsRes, tasksRes, assigneesRes, activityRes] =
        await Promise.all([
          supabase
            .from("projects")
            .select("id, name, status, priority, start_date, end_date")
            .eq("workspace_id", workspaceId)
            .order("updated_at", { ascending: false }),
          supabase
            .from("tasks")
            .select(
              "id, project_id, title, status, priority, due_date, completed_at, created_at, assignee_id, is_personal, project:projects(id, name), assignee:profiles!tasks_assignee_id_fkey(id, full_name, avatar_url)"
            )
            .eq("workspace_id", workspaceId)
            .order("due_date", { ascending: true, nullsFirst: false }),
          supabase
            .from("task_assignees")
            .select(
              "task_id, user_id, profile:profiles!task_assignees_user_id_fkey(id, full_name, avatar_url)"
            )
            .eq("workspace_id", workspaceId),
          supabase
            .from("activity_logs")
            .select(
              "id, workspace_id, project_id, task_id, actor_id, action, entity_type, entity_id, metadata, created_at, actor:profiles!activity_logs_actor_id_fkey(id, full_name, avatar_url)"
            )
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: false })
            .limit(8),
        ]);

      if (projectsRes.error) throw projectsRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (assigneesRes.error) throw assigneesRes.error;
      if (activityRes.error) throw activityRes.error;

      const assigneesMap = new Map<string, Profile[]>();
      const assigneeIdsMap = new Map<string, string[]>();

      for (const r of (assigneesRes.data ?? []) as Record<string, unknown>[]) {
        const tid = r.task_id as string;
        const uid = r.user_id as string | undefined;
        const prof = r.profile as Profile | null;

        if (uid) {
          const ids = assigneeIdsMap.get(tid) ?? [];
          if (!ids.includes(uid)) ids.push(uid);
          assigneeIdsMap.set(tid, ids);
        }

        if (prof) {
          const list = assigneesMap.get(tid) ?? [];
          if (!list.some((p) => p.id === prof.id)) list.push(prof);
          assigneesMap.set(tid, list);
        }
      }

      const projects = (projectsRes.data ?? []) as unknown as Project[];

      // Deduplicate tasks by ID and merge primary + multi-assignee records
      const taskMap = new Map<string, HydratedDashboardTask>();
      for (const t of (tasksRes.data ?? []) as unknown as Task[]) {
        if (taskMap.has(t.id)) continue;
        const mergedProfiles = [...(assigneesMap.get(t.id) ?? [])];
        if (t.assignee && !mergedProfiles.some((p) => p.id === t.assignee!.id)) {
          mergedProfiles.unshift(t.assignee);
        }
        const mergedIds = Array.from(
          new Set([
            ...(t.assignee_id ? [t.assignee_id] : []),
            ...(assigneeIdsMap.get(t.id) ?? []),
          ])
        );
        taskMap.set(t.id, {
          ...t,
          assignees: mergedProfiles,
          assignee_ids: mergedIds,
        });
      }
      const tasks = Array.from(taskMap.values());
      const activities = (activityRes.data ?? []) as unknown as ActivityLogItem[];

      // Unique task totals (each task counted once even with multiple assignees)
      const metrics = computeDashboardMetrics(projects, tasks);

      const projectProgress: ProjectProgressSummary[] = projects
        .filter((p) => p.status !== "archived")
        .slice(0, 6)
        .map((project) => {
          const projTasks = tasks.filter((t) => t.project_id === project.id);
          const completed = projTasks.filter((t) => t.status === "completed").length;
          const overdue = projTasks.filter((t) =>
            isTaskOverdue(t.due_date, t.status)
          ).length;
          return {
            id: project.id,
            name: project.name,
            status: project.status,
            end_date: project.end_date,
            totalTasks: projTasks.length,
            completedTasks: completed,
            overdueTasks: overdue,
            progressPercent:
              projTasks.length === 0
                ? 0
                : Math.round((completed / projTasks.length) * 100),
            health: evaluateProjectHealth(project, projTasks),
          };
        });

      const statusDistribution: StatusChartDatum[] = [
        {
          name: "To Do",
          value: tasks.filter((t) => t.status === "todo").length,
          color: "#78847C",
        },
        {
          name: "In Progress",
          value: tasks.filter((t) => t.status === "in_progress").length,
          color: "#F4CF55",
        },
        {
          name: "Under Review",
          value: tasks.filter((t) => t.status === "under_review").length,
          color: "#D97724",
        },
        {
          name: "Completed",
          value: tasks.filter((t) => t.status === "completed").length,
          color: "#245542",
        },
      ];

      const trendData: TrendChartDatum[] = Array.from({ length: 7 }).map((_, idx) => {
        const dayDate = subDays(new Date(), 6 - idx);
        const dayIso = format(dayDate, "yyyy-MM-dd");
        const completedCount = tasks.filter(
          (t) =>
            t.completed_at && format(parseISO(t.completed_at), "yyyy-MM-dd") === dayIso
        ).length;
        const createdCount = tasks.filter(
          (t) =>
            t.created_at && format(parseISO(t.created_at), "yyyy-MM-dd") === dayIso
        ).length;
        return {
          date: format(dayDate, "dd MMM"),
          completed: completedCount,
          created: createdCount,
        };
      });

      const now = new Date();
      const needsAttention = sortAttentionTasks(
        tasks.filter((t) => isTaskNeedsAttention(t, now)),
        now
      ).slice(0, 8);

      const upcomingDeadlines = tasks
        .filter((t) => t.status !== "completed" && Boolean(t.due_date))
        .slice(0, 6);

      const myAssignedTasks = sortAttentionTasks(
        tasks.filter(
          (t) => isTaskAssignedToUser(t, user?.id) && t.status !== "completed"
        ),
        now
      ).slice(0, 6);

      // Shared Team Tasks across To Do, In Progress, and Under Review
      const teamRecentTasks = sortAttentionTasks(
        tasks.filter((t) => t.status !== "completed" && !t.is_personal),
        now
      ).slice(0, 6);

      return {
        metrics,
        projectProgress,
        statusDistribution,
        trendData,
        needsAttention,
        needsAttentionToday: needsAttention,
        upcomingDeadlines,
        myAssignedTasks,
        teamRecentTasks,
        recentActivity: activities,
      };
    },
  });
}
