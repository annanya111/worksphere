import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { isDueWithinDays, isTaskOverdue } from "@/lib/date-formatting";
import type { Profile, WorkspaceRole } from "@/types/database";

export interface TeamMemberWithWorkload {
  id: string;
  user_id: string;
  role: WorkspaceRole;
  is_active: boolean;
  deactivated_at: string | null;
  joined_at: string;
  profile: Profile;
  assignedProjectsCount: number;
  activeTasksCount: number;
  completedTasksCount: number;
  overdueTasksCount: number;
  upcomingDeadlinesCount: number;
}

async function callAdminEmployeesEndpoint(
  accessToken: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const sendRequest = async (url: string, headers: Record<string, string>) => {
    return fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  };

  let res = await sendRequest("/api/admin-employees", {
    "Content-Type": "application/json",
    Authorization: `Bearer ${accessToken}`,
  });

  // Fallback to Supabase Edge Function if local Vite dev isn't proxying Vercel /api routes
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (
    (res.status === 404 || res.status === 405 || res.status === 503) &&
    supabaseUrl &&
    supabaseAnonKey
  ) {
    res = await sendRequest(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/admin-employees`, {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      apikey: supabaseAnonKey,
    });
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `Employee management request failed (${res.status}). Ensure /api/admin-employees or Edge Function admin-employees is configured with SUPABASE_SERVICE_ROLE_KEY.`
    );
  }
  return data;
}

export function useTeamDirectory() {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["team-directory", activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<TeamMemberWithWorkload[]> => {
      const wsId = activeWorkspace!.id;
      const [membersRes, tasksRes, assigneesRes, projMembersRes] =
        await Promise.all([
          supabase
            .from("workspace_members")
            .select("id, user_id, role, is_active, deactivated_at, joined_at, profile:profiles(*)")
            .eq("workspace_id", wsId)
            .order("joined_at", { ascending: true }),
          supabase
            .from("tasks")
            .select("id, assignee_id, status, due_date")
            .eq("workspace_id", wsId),
          supabase
            .from("task_assignees")
            .select("task_id, user_id")
            .eq("workspace_id", wsId),
          supabase
            .from("project_members")
            .select("user_id, project_id, project:projects!inner(workspace_id)")
            .eq("project.workspace_id", wsId),
        ]);

      if (membersRes.error) throw membersRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (assigneesRes.error) throw assigneesRes.error;
      if (projMembersRes.error) throw projMembersRes.error;

      const assigneesByTask = new Map<string, Set<string>>();
      for (const t of tasksRes.data ?? []) {
        const set = new Set<string>();
        if (t.assignee_id) set.add(t.assignee_id);
        assigneesByTask.set(t.id, set);
      }
      for (const ta of assigneesRes.data ?? []) {
        const set = assigneesByTask.get(ta.task_id) ?? new Set<string>();
        set.add(ta.user_id);
        assigneesByTask.set(ta.task_id, set);
      }

      return (membersRes.data ?? []).map((wm: Record<string, unknown>) => {
        const uid = wm.user_id as string;
        const prof = wm.profile as Profile;
        const userTasks = (tasksRes.data ?? []).filter((t) =>
          assigneesByTask.get(t.id)?.has(uid)
        );
        const projSet = new Set(
          (projMembersRes.data ?? [])
            .filter((pm: Record<string, unknown>) => pm.user_id === uid)
            .map((pm: Record<string, unknown>) => pm.project_id as string)
        );
        const memberActive = wm.is_active !== false && prof?.is_active !== false;

        return {
          id: wm.id as string,
          user_id: uid,
          role: wm.role as WorkspaceRole,
          is_active: memberActive,
          deactivated_at: (wm.deactivated_at as string | null) ?? null,
          joined_at: wm.joined_at as string,
          profile: prof,
          assignedProjectsCount: projSet.size,
          activeTasksCount: userTasks.filter((t) => t.status !== "completed").length,
          completedTasksCount: userTasks.filter((t) => t.status === "completed").length,
          overdueTasksCount: userTasks.filter((t) =>
            isTaskOverdue(t.due_date, t.status)
          ).length,
          upcomingDeadlinesCount: userTasks.filter((t) =>
            isDueWithinDays(t.due_date, t.status, 7)
          ).length,
        };
      });
    },
  });
}

export function useTeamMutations() {
  const { activeWorkspace, activeRole, session } = useAuth();
  const queryClient = useQueryClient();

  const invalidateAllTeamQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    void queryClient.invalidateQueries({ queryKey: ["workspace-members"] });
    void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
  };

  const createEmployee = useMutation({
    mutationFn: async (params: {
      fullName: string;
      email: string;
      temporaryPassword: string;
      department: string;
      jobTitle: string;
      role: WorkspaceRole;
    }) => {
      if (!activeWorkspace || !session?.access_token) {
        throw new Error("Active session required.");
      }
      if (activeRole !== "admin") {
        throw new Error("Only company Administrators can create employee accounts.");
      }
      return callAdminEmployeesEndpoint(session.access_token, {
        action: "create",
        workspaceId: activeWorkspace.id,
        ...params,
      });
    },
    onSuccess: invalidateAllTeamQueries,
  });

  const updateEmployee = useMutation({
    mutationFn: async (params: {
      memberId: string;
      userId: string;
      fullName: string;
      department: string;
      jobTitle: string;
      role: WorkspaceRole;
      isActive: boolean;
    }) => {
      if (!activeWorkspace || !session?.access_token) {
        throw new Error("Active session required.");
      }
      if (activeRole !== "admin") {
        throw new Error("Only company Administrators can update employee access.");
      }
      return callAdminEmployeesEndpoint(session.access_token, {
        action: "update",
        workspaceId: activeWorkspace.id,
        ...params,
      });
    },
    onSuccess: invalidateAllTeamQueries,
  });

  const resetEmployeePassword = useMutation({
    mutationFn: async (params: {
      userId: string;
      temporaryPassword: string;
    }) => {
      if (!activeWorkspace || !session?.access_token) {
        throw new Error("Active session required.");
      }
      if (activeRole !== "admin") {
        throw new Error("Only company Administrators can reset employee passwords.");
      }
      return callAdminEmployeesEndpoint(session.access_token, {
        action: "reset_password",
        workspaceId: activeWorkspace.id,
        ...params,
      });
    },
    onSuccess: invalidateAllTeamQueries,
  });

  return { createEmployee, updateEmployee, resetEmployeePassword };
}
