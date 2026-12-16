import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type {
  Profile,
  Project,
  ProjectMember,
  Task,
  TaskPriority,
  WorkspaceMember,
} from "@/types/database";
import type { ProjectFormValues } from "@/lib/validators/project";

export interface ProjectWithStats extends Project {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  progressPercent: number;
  memberAvatars: Profile[];
  memberIds: string[];
}

export function useWorkspaceMembers() {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["workspace-members", activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_members")
        .select(
          "id, workspace_id, user_id, role, is_active, deactivated_at, joined_at, profile:profiles(*)"
        )
        .eq("workspace_id", activeWorkspace!.id)
        .eq("is_active", true)
        .order("joined_at", { ascending: true });

      if (error) throw error;
      return (data ?? []) as unknown as WorkspaceMember[];
    },
  });
}

export function useProjects() {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["projects", activeWorkspace?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<ProjectWithStats[]> => {
      const today = new Date().toISOString().slice(0, 10);
      const wsId = activeWorkspace!.id;
      const [projectsRes, tasksRes, pmRes] = await Promise.all([
        supabase
          .from("projects")
          .select("*, manager:profiles!projects_manager_id_fkey(*)")
          .eq("workspace_id", wsId)
          .order("updated_at", { ascending: false }),
        supabase
          .from("tasks")
          .select("id, project_id, status, due_date")
          .eq("workspace_id", wsId)
          .not("project_id", "is", null),
        supabase
          .from("project_members")
          .select(
            "project_id, user_id, profile:profiles(*), project:projects!inner(workspace_id)"
          )
          .eq("project.workspace_id", wsId)
          .limit(500),
      ]);

      if (projectsRes.error) throw projectsRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (pmRes.error) throw pmRes.error;

      const tasksByProject = new Map<
        string,
        { total: number; completed: number; pending: number; overdue: number }
      >();

      for (const task of tasksRes.data ?? []) {
        if (!task.project_id) continue;
        const current = tasksByProject.get(task.project_id) ?? {
          total: 0,
          completed: 0,
          pending: 0,
          overdue: 0,
        };
        current.total += 1;
        if (task.status === "completed") {
          current.completed += 1;
        } else {
          current.pending += 1;
          if (task.due_date && task.due_date < today) {
            current.overdue += 1;
          }
        }
        tasksByProject.set(task.project_id, current);
      }

      const membersByProj = new Map<string, Profile[]>();
      const memberIdsByProj = new Map<string, string[]>();
      for (const row of (pmRes.data ?? []) as Record<string, unknown>[]) {
        const pid = row.project_id as string;
        const uid = row.user_id as string;
        const prof = row.profile as Profile | null;
        if (uid) {
          const idList = memberIdsByProj.get(pid) ?? [];
          if (!idList.includes(uid)) idList.push(uid);
          memberIdsByProj.set(pid, idList);
        }
        if (!prof) continue;
        const list = membersByProj.get(pid) ?? [];
        if (!list.some((p) => p.id === prof.id)) list.push(prof);
        membersByProj.set(pid, list);
      }

      return ((projectsRes.data ?? []) as unknown as Project[]).map((project) => {
        const stats = tasksByProject.get(project.id) ?? {
          total: 0,
          completed: 0,
          pending: 0,
          overdue: 0,
        };
        const progressPercent =
          stats.total === 0 ? 0 : Math.round((stats.completed / stats.total) * 100);
        const avatars = [...(membersByProj.get(project.id) ?? [])];
        if (project.manager && !avatars.some((p) => p.id === project.manager!.id)) {
          avatars.unshift(project.manager);
        }
        const memberIds = Array.from(
          new Set([
            ...(project.manager_id ? [project.manager_id] : []),
            ...(memberIdsByProj.get(project.id) ?? []),
          ])
        );
        return {
          ...project,
          totalTasks: stats.total,
          completedTasks: stats.completed,
          pendingTasks: stats.pending,
          overdueTasks: stats.overdue,
          progressPercent,
          memberAvatars: avatars,
          memberIds,
        };
      });
    },
  });
}

export function useProjectDetail(projectId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["project-detail", activeWorkspace?.id, projectId],
    enabled: Boolean(activeWorkspace?.id && projectId),
    queryFn: async () => {
      const [projectRes, tasksRes, assigneesRes, watchersRes, membersRes] =
        await Promise.all([
          supabase
            .from("projects")
            .select("*, manager:profiles!projects_manager_id_fkey(*)")
            .eq("id", projectId!)
            .eq("workspace_id", activeWorkspace!.id)
            .single(),
          supabase
            .from("tasks")
            .select(
              "*, assignee:profiles!tasks_assignee_id_fkey(*), reviewer:profiles!tasks_reviewer_id_fkey(*)"
            )
            .eq("project_id", projectId!)
            .order("position", { ascending: true }),
          supabase
            .from("task_assignees")
            .select("task_id, user_id, profile:profiles!task_assignees_user_id_fkey(*)")
            .eq("workspace_id", activeWorkspace!.id),
          supabase
            .from("task_watchers")
            .select("task_id, user_id")
            .eq("workspace_id", activeWorkspace!.id),
          supabase
            .from("project_members")
            .select("id, project_id, user_id, project_role, added_at, profile:profiles(*)")
            .eq("project_id", projectId!),
        ]);

      if (projectRes.error) throw projectRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (assigneesRes.error) throw assigneesRes.error;
      if (watchersRes.error) throw watchersRes.error;
      if (membersRes.error) throw membersRes.error;

      const proj = projectRes.data as unknown as Project;
      const assigneesMap = new Map<string, Profile[]>();
      for (const r of (assigneesRes.data ?? []) as Record<string, unknown>[]) {
        const tid = r.task_id as string;
        const prof = r.profile as Profile | null;
        if (!prof) continue;
        const list = assigneesMap.get(tid) ?? [];
        if (!list.some((p) => p.id === prof.id)) list.push(prof);
        assigneesMap.set(tid, list);
      }

      const watchersMap = new Map<string, string[]>();
      for (const r of (watchersRes.data ?? []) as Record<string, unknown>[]) {
        const tid = r.task_id as string;
        const uid = r.user_id as string;
        const list = watchersMap.get(tid) ?? [];
        if (!list.includes(uid)) list.push(uid);
        watchersMap.set(tid, list);
      }

      const tasks = ((tasksRes.data ?? []) as unknown as Task[]).map((t) => {
        const merged = [...(assigneesMap.get(t.id) ?? [])];
        if (t.assignee && !merged.some((p) => p.id === t.assignee!.id)) {
          merged.unshift(t.assignee);
        }
        return {
          ...t,
          assignees: merged,
          watcher_ids: watchersMap.get(t.id) ?? [],
          project: { id: proj.id, name: proj.name },
        };
      });

      return {
        project: proj,
        tasks,
        members: (membersRes.data ?? []) as unknown as ProjectMember[],
      };
    },
  });
}

export function useCreateProject() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      payload: Omit<ProjectFormValues, "member_ids"> & {
        template_key?: string | null;
        member_ids?: string[];
        initial_tasks?: Array<{
          title: string;
          description: string;
          priority: TaskPriority;
          start_date?: string | null;
          due_date?: string | null;
          labels?: string[];
          subtasks?: string[];
        }>;
      }
    ) => {
      if (!activeWorkspace || !user) {
        throw new Error("Active organization is required.");
      }

      const memberIds = Array.from(
        new Set((payload.member_ids ?? []).filter(Boolean))
      );

      const { data, error } = await supabase.rpc("create_project_with_tasks", {
        p_workspace_id: activeWorkspace.id,
        p_name: payload.name,
        p_description: payload.description,
        p_priority: payload.priority,
        p_start_date: payload.start_date || null,
        p_end_date: payload.end_date || null,
        p_manager_id: payload.manager_id || user.id,
        p_template_key: payload.template_key ?? null,
        p_member_ids: memberIds,
        p_tasks: payload.initial_tasks ?? [],
      });
      if (error) throw error;
      return data as Project;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });
}

export function useUpdateProject() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      values,
    }: {
      id: string;
      values: ProjectFormValues;
    }) => {
      if (!activeWorkspace || !user) {
        throw new Error("Active organization is required.");
      }

      const payload = {
        name: values.name,
        description: values.description,
        status: values.status,
        priority: values.priority,
        start_date: values.start_date || null,
        end_date: values.end_date || null,
        manager_id: values.manager_id || null,
        archived_at:
          values.status === "archived" ? new Date().toISOString() : null,
      };
      const { data, error } = await supabase
        .from("projects")
        .update(payload)
        .eq("id", id)
        .eq("workspace_id", activeWorkspace.id)
        .select()
        .single();

      if (error) throw error;

      // Synchronize allocated project members on edit (manager stays 'lead')
      if (values.member_ids !== undefined) {
        const managerId = values.manager_id || null;
        const desiredContributors = Array.from(
          new Set(values.member_ids.filter((uid) => Boolean(uid) && uid !== managerId))
        );

        if (managerId) {
          const { error: mgrErr } = await supabase.from("project_members").upsert(
            {
              project_id: id,
              user_id: managerId,
              project_role: "lead",
            },
            { onConflict: "project_id,user_id" }
          );
          if (mgrErr) throw mgrErr;
        }

        const { data: existingMembers, error: fetchMemErr } = await supabase
          .from("project_members")
          .select("id, user_id, project_role")
          .eq("project_id", id);
        if (fetchMemErr) throw fetchMemErr;

        const desiredSet = new Set([
          ...(managerId ? [managerId] : []),
          ...desiredContributors,
        ]);

        const toRemove = (existingMembers ?? [])
          .filter((m) => !desiredSet.has(m.user_id))
          .map((m) => m.user_id);

        if (toRemove.length > 0) {
          const { error: delErr } = await supabase
            .from("project_members")
            .delete()
            .eq("project_id", id)
            .in("user_id", toRemove);
          if (delErr) throw delErr;
        }

        if (desiredContributors.length > 0) {
          const existingSet = new Set((existingMembers ?? []).map((m) => m.user_id));
          const toInsert = desiredContributors
            .filter((uid) => !existingSet.has(uid))
            .map((uid) => ({
              project_id: id,
              user_id: uid,
              project_role: "contributor" as const,
            }));
          if (toInsert.length > 0) {
            const { error: insErr } = await supabase
              .from("project_members")
              .insert(toInsert);
            if (insErr) throw insErr;
          }
        }
      }

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: id,
        actor_id: user.id,
        action: "project_updated",
        entity_type: "project",
        entity_id: id,
        metadata: { name: values.name, status: values.status },
      });

      return data as Project;
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({
        queryKey: ["project-detail", activeWorkspace?.id, variables.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });
}

export function useArchiveProject() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, archive }: { id: string; archive: boolean }) => {
      if (!activeWorkspace || !user) throw new Error("Organization required.");

      const { error } = await supabase
        .from("projects")
        .update({
          status: archive ? "archived" : "active",
          archived_at: archive ? new Date().toISOString() : null,
        })
        .eq("id", id)
        .eq("workspace_id", activeWorkspace.id);

      if (error) throw error;

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: id,
        actor_id: user.id,
        action: archive ? "project_archived" : "project_restored",
        entity_type: "project",
        entity_id: id,
        metadata: {},
      });
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({
        queryKey: ["project-detail", activeWorkspace?.id, variables.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });
}

export function useDeleteProject() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (projectId: string) => {
      if (!activeWorkspace) throw new Error("Organization required.");

      const { error } = await supabase
        .from("projects")
        .delete()
        .eq("id", projectId)
        .eq("workspace_id", activeWorkspace.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });
}

export function useManageProjectMember() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();

  const addMember = useMutation({
    mutationFn: async (params: {
      projectId: string;
      userId: string;
      projectRole: "lead" | "contributor" | "observer";
    }) => {
      const { error } = await supabase.from("project_members").upsert(
        {
          project_id: params.projectId,
          user_id: params.userId,
          project_role: params.projectRole,
        },
        { onConflict: "project_id,user_id" }
      );
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ["project-detail", activeWorkspace?.id, vars.projectId],
      });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });

  const removeMember = useMutation({
    mutationFn: async (params: { projectId: string; userId: string }) => {
      const { error } = await supabase
        .from("project_members")
        .delete()
        .eq("project_id", params.projectId)
        .eq("user_id", params.userId);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ["project-detail", activeWorkspace?.id, vars.projectId],
      });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });

  return { addMember, removeMember };
}
