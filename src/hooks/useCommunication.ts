import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type {
  ActivityLogItem,
  NotificationItem,
  ProgressUpdate,
  ProjectDiscussion,
  TaskComment,
  TaskStatus,
} from "@/types/database";

export function useProjectDiscussions(projectId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["project-discussions", activeWorkspace?.id, projectId ?? "all"],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<ProjectDiscussion[]> => {
      let query = supabase
        .from("project_discussions")
        .select(
          "*, author:profiles!project_discussions_author_id_fkey(id, full_name, avatar_url, job_title), project:projects(id, name)"
        )
        .eq("workspace_id", activeWorkspace!.id)
        .order("created_at", { ascending: false });

      if (projectId) {
        query = query.eq("project_id", projectId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ProjectDiscussion[];
    },
  });
}

export function useTaskComments(taskId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["task-comments", taskId],
    enabled: Boolean(taskId && activeWorkspace?.id),
    queryFn: async (): Promise<TaskComment[]> => {
      const { data, error } = await supabase
        .from("task_comments")
        .select(
          "*, author:profiles!task_comments_author_id_fkey(id, full_name, avatar_url, job_title)"
        )
        .eq("task_id", taskId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as TaskComment[];
    },
  });
}

export function useProgressUpdates(projectId?: string, taskId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: [
      "progress-updates",
      activeWorkspace?.id,
      projectId ?? "all",
      taskId ?? "all",
    ],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<ProgressUpdate[]> => {
      let query = supabase
        .from("progress_updates")
        .select(
          "*, author:profiles!progress_updates_author_id_fkey(id, full_name, avatar_url, job_title), project:projects(id, name), task:tasks(id, title)"
        )
        .eq("workspace_id", activeWorkspace!.id)
        .order("created_at", { ascending: false });

      if (projectId) query = query.eq("project_id", projectId);
      if (taskId) query = query.eq("task_id", taskId);

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ProgressUpdate[];
    },
  });
}

export function useActivityLogs(projectId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["activity-logs", activeWorkspace?.id, projectId ?? "all"],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<ActivityLogItem[]> => {
      let query = supabase
        .from("activity_logs")
        .select(
          "*, actor:profiles!activity_logs_actor_id_fkey(id, full_name, avatar_url), project:projects(id, name)"
        )
        .eq("workspace_id", activeWorkspace!.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (projectId) {
        query = query.eq("project_id", projectId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ActivityLogItem[];
    },
  });
}

export function useCommunicationMutations() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  const createDiscussion = useMutation({
    mutationFn: async (params: {
      projectId: string;
      title?: string | null;
      body: string;
      parentId?: string | null;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");

      const { error } = await supabase.from("project_discussions").insert({
        workspace_id: activeWorkspace.id,
        project_id: params.projectId,
        author_id: user.id,
        parent_id: params.parentId ?? null,
        title: params.title ?? null,
        body: params.body,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-discussions"] });
    },
  });

  const updateDiscussion = useMutation({
    mutationFn: async (params: {
      id: string;
      title?: string | null;
      body: string;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const payload: Record<string, unknown> = { body: params.body };
      if (params.title !== undefined) payload.title = params.title;
      const { error } = await supabase
        .from("project_discussions")
        .update(payload)
        .eq("id", params.id)
        .eq("author_id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-discussions"] });
    },
  });

  const deleteDiscussion = useMutation({
    mutationFn: async (id: string) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const { error } = await supabase
        .from("project_discussions")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-discussions"] });
    },
  });

  const addTaskComment = useMutation({
    mutationFn: async (params: {
      taskId: string;
      projectId: string | null;
      content: string;
      parentCommentId?: string | null;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");

      const { error } = await supabase.from("task_comments").insert({
        workspace_id: activeWorkspace.id,
        task_id: params.taskId,
        author_id: user.id,
        parent_comment_id: params.parentCommentId ?? null,
        content: params.content,
      });
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-comments", vars.taskId] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const updateTaskComment = useMutation({
    mutationFn: async (params: {
      id: string;
      taskId: string;
      content: string;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const { error } = await supabase
        .from("task_comments")
        .update({ content: params.content })
        .eq("id", params.id)
        .eq("author_id", user.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-comments", vars.taskId] });
    },
  });

  const deleteTaskComment = useMutation({
    mutationFn: async (params: { id: string; taskId: string }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const { error } = await supabase
        .from("task_comments")
        .delete()
        .eq("id", params.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-comments", vars.taskId] });
    },
  });

  const postProgressUpdate = useMutation({
    mutationFn: async (params: {
      projectId: string | null;
      taskId?: string | null;
      title?: string;
      workCompleted?: string;
      blockers?: string;
      nextSteps?: string;
      summary?: string;
      percentComplete: number;
      statusSnapshot?: TaskStatus | null;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");

      const resolvedSummary =
        params.summary?.trim() ||
        params.workCompleted?.trim() ||
        params.title?.trim() ||
        "Progress update";

      const { error } = await supabase.from("progress_updates").insert({
        workspace_id: activeWorkspace.id,
        project_id: params.projectId,
        task_id: params.taskId ?? null,
        author_id: user.id,
        title: params.title?.trim() ?? "",
        work_completed: params.workCompleted?.trim() ?? "",
        blockers: params.blockers?.trim() ?? "",
        next_steps: params.nextSteps?.trim() ?? "",
        summary: resolvedSummary,
        percent_complete: params.percentComplete,
        status_snapshot: params.statusSnapshot ?? null,
      });
      if (error) throw error;

      if (params.taskId) {
        await supabase
          .from("tasks")
          .update({ progress_percent: params.percentComplete })
          .eq("id", params.taskId);
      }

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: params.projectId,
        task_id: params.taskId ?? null,
        actor_id: user.id,
        action: "posted_progress_update",
        entity_type: params.taskId ? "task" : "project",
        entity_id: params.taskId ?? params.projectId,
        metadata: {
          percent: params.percentComplete,
          name: params.title?.trim() || resolvedSummary,
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["progress-updates"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  return {
    createDiscussion,
    updateDiscussion,
    deleteDiscussion,
    addTaskComment,
    updateTaskComment,
    deleteTaskComment,
    postProgressUpdate,
  };
}

export function useRealtimeSync() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  React.useEffect(() => {
    if (!activeWorkspace?.id || !user?.id) return;

    const wsId = activeWorkspace.id;
    const uid = user.id;
    const notifKey = ["notifications", wsId, uid] as const;

    const channel = supabase
      .channel(`worksphere-ws-${wsId}-${uid}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `workspace_id=eq.${wsId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["tasks"] });
          void queryClient.invalidateQueries({ queryKey: ["projects"] });
          void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
          void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "task_assignees",
          filter: `workspace_id=eq.${wsId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["tasks"] });
          void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
          void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "task_comments",
          filter: `workspace_id=eq.${wsId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["task-comments"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "progress_updates",
          filter: `workspace_id=eq.${wsId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["progress-updates"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "project_discussions",
          filter: `workspace_id=eq.${wsId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["project-discussions"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${uid}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const incoming = payload.new as NotificationItem;
            if (incoming?.workspace_id === wsId) {
              queryClient.setQueryData<NotificationItem[]>(notifKey, (old) => {
                const list = old ?? [];
                if (list.some((n) => n.id === incoming.id)) return list;
                return [incoming, ...list].slice(0, 50);
              });
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as NotificationItem;
            if (updated?.workspace_id === wsId) {
              queryClient.setQueryData<NotificationItem[]>(notifKey, (old) =>
                old ? old.map((n) => (n.id === updated.id ? updated : n)) : old
              );
            }
          } else if (payload.eventType === "DELETE") {
            const deletedId = (payload.old as { id?: string })?.id;
            if (deletedId) {
              queryClient.setQueryData<NotificationItem[]>(notifKey, (old) =>
                old ? old.filter((n) => n.id !== deletedId) : old
              );
            }
          }
          void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeWorkspace?.id, user?.id, queryClient]);
}
