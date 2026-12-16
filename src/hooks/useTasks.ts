import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, addMonths, addWeeks, format, parseISO } from "date-fns";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type {
  Profile,
  ReviewDecision,
  Subtask,
  Task,
  TaskReview,
} from "@/types/database";
import type { TaskFormValues } from "@/lib/validators/task";

function hydrateLiveTasks(
  rawTasks: Record<string, unknown>[],
  assigneesRows: Record<string, unknown>[],
  watcherRows: Record<string, unknown>[]
): Task[] {
  const assigneesByTask = new Map<string, Profile[]>();
  for (const row of assigneesRows) {
    const tId = row.task_id as string;
    const prof = row.profile as Profile | null;
    if (!prof) continue;
    const list = assigneesByTask.get(tId) ?? [];
    if (!list.some((p) => p.id === prof.id)) list.push(prof);
    assigneesByTask.set(tId, list);
  }

  const watchersByTask = new Map<string, string[]>();
  for (const row of watcherRows) {
    const tId = row.task_id as string;
    const uId = row.user_id as string;
    const list = watchersByTask.get(tId) ?? [];
    if (!list.includes(uId)) list.push(uId);
    watchersByTask.set(tId, list);
  }

  return rawTasks.map((raw) => {
    const task = raw as unknown as Task;
    const merged = [...(assigneesByTask.get(task.id) ?? [])];
    if (task.assignee && !merged.some((p) => p.id === task.assignee!.id)) {
      merged.unshift(task.assignee);
    }
    return {
      ...task,
      assignees: merged,
      watcher_ids: watchersByTask.get(task.id) ?? [],
    };
  });
}

export function useTasks(projectId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["tasks", activeWorkspace?.id, projectId ?? "all"],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<Task[]> => {
      const wsId = activeWorkspace!.id;
      let taskQuery = supabase
        .from("tasks")
        .select(
          "*, assignee:profiles!tasks_assignee_id_fkey(*), reviewer:profiles!tasks_reviewer_id_fkey(*), project:projects(id, name)"
        )
        .eq("workspace_id", wsId)
        .order("position", { ascending: true });

      if (projectId) {
        taskQuery = taskQuery.eq("project_id", projectId);
      }

      const [tasksRes, assigneesRes, watchersRes] = await Promise.all([
        taskQuery,
        supabase
          .from("task_assignees")
          .select("task_id, user_id, profile:profiles!task_assignees_user_id_fkey(*)")
          .eq("workspace_id", wsId),
        supabase
          .from("task_watchers")
          .select("task_id, user_id")
          .eq("workspace_id", wsId),
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (assigneesRes.error) throw assigneesRes.error;
      if (watchersRes.error) throw watchersRes.error;

      return hydrateLiveTasks(
        (tasksRes.data ?? []) as Record<string, unknown>[],
        (assigneesRes.data ?? []) as Record<string, unknown>[],
        (watchersRes.data ?? []) as Record<string, unknown>[]
      );
    },
  });
}

export function useTaskSubtasksAndReviews(taskId?: string) {
  return useQuery({
    queryKey: ["task-extras", taskId],
    enabled: Boolean(taskId),
    queryFn: async () => {
      const [subRes, revRes] = await Promise.all([
        supabase
          .from("subtasks")
          .select("*")
          .eq("task_id", taskId!)
          .order("position", { ascending: true }),
        supabase
          .from("task_reviews")
          .select(
            "*, reviewer:profiles!task_reviews_reviewer_id_fkey(id, full_name), submitter:profiles!task_reviews_submitted_by_fkey(id, full_name)"
          )
          .eq("task_id", taskId!)
          .order("created_at", { ascending: false }),
      ]);

      if (subRes.error) throw subRes.error;
      if (revRes.error) throw revRes.error;

      return {
        subtasks: (subRes.data ?? []) as Subtask[],
        reviews: (revRes.data ?? []) as unknown as TaskReview[],
      };
    },
  });
}

export function useCreateTask() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (values: TaskFormValues) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const labels = (values.labelsText ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const rawIds = [
        ...(values.assignee_ids ?? []),
        ...(values.assignee_id ? [values.assignee_id] : []),
      ].filter(Boolean);
      const assigneeIds = Array.from(new Set(rawIds));
      const primaryAssignee =
        values.assignee_id && assigneeIds.includes(values.assignee_id)
          ? values.assignee_id
          : (assigneeIds[0] ?? null);
      const projectId = values.project_id || null;
      const taskId = crypto.randomUUID();

      // Insert without RETURNING first so pre-0014 deployments never trigger
      // the SELECT USING snapshot trap during INSERT ... RETURNING, while still
      // enforcing full tasks_insert_contributors WITH CHECK RLS rules.
      const { error } = await supabase.from("tasks").insert({
        id: taskId,
        workspace_id: activeWorkspace.id,
        project_id: projectId,
        title: values.title,
        description: values.description ?? "",
        status: values.status,
        priority: values.priority,
        start_date: values.start_date || null,
        due_date: values.due_date || null,
        labels,
        progress_percent: values.progress_percent,
        assignee_id: primaryAssignee,
        reviewer_id: values.reviewer_id || null,
        created_by: user.id,
        requires_approval: values.requires_approval ?? false,
        is_personal: values.is_personal ?? false,
        recurrence_rule: values.recurrence_rule ?? null,
        personal_notes: values.personal_notes ?? "",
      });

      if (error) throw error;

      if (assigneeIds.length > 0) {
        const { error: assignErr } = await supabase.from("task_assignees").insert(
          assigneeIds.map((uid) => ({
            workspace_id: activeWorkspace.id,
            task_id: taskId,
            user_id: uid,
            assigned_by: user.id,
          }))
        );
        if (assignErr) {
          await supabase
            .from("tasks")
            .delete()
            .eq("id", taskId)
            .eq("workspace_id", activeWorkspace.id);
          throw assignErr;
        }
      }

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: projectId,
        task_id: taskId,
        actor_id: user.id,
        action: "task_created",
        entity_type: "task",
        entity_id: taskId,
        metadata: { name: values.title },
      });

      const { data: createdTask, error: fetchErr } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .eq("workspace_id", activeWorkspace.id)
        .single();

      if (fetchErr) throw fetchErr;
      return createdTask as Task;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

async function createNextLiveRecurringOccurrence(
  task: Task,
  userId: string
): Promise<void> {
  if (!task.recurrence_rule) return;
  const parentId = task.recurrence_parent_id ?? task.id;
  const baseDate = parseISO(task.due_date ?? format(new Date(), "yyyy-MM-dd"));
  const nextDate =
    task.recurrence_rule === "daily"
      ? addDays(baseDate, 1)
      : task.recurrence_rule === "weekly"
        ? addWeeks(baseDate, 1)
        : addMonths(baseDate, 1);
  const nextIso = format(nextDate, "yyyy-MM-dd");

  const nextTaskId = crypto.randomUUID();
  const { error } = await supabase
    .from("tasks")
    .insert({
      id: nextTaskId,
      workspace_id: task.workspace_id,
      project_id: task.project_id,
      title: task.title,
      description: task.description,
      status: "todo",
      priority: task.priority,
      start_date: task.start_date ? nextIso : null,
      due_date: nextIso,
      labels: task.labels,
      progress_percent: 0,
      assignee_id: task.assignee_id,
      reviewer_id: task.reviewer_id,
      created_by: userId,
      requires_approval: task.requires_approval,
      is_personal: task.is_personal,
      recurrence_rule: task.recurrence_rule,
      recurrence_parent_id: parentId,
      recurrence_occurrence_date: nextIso,
    });

  if (error) return;

  const assigneeIds = Array.from(
    new Set([
      ...(task.assignee_id ? [task.assignee_id] : []),
      ...(task.assignees?.map((a) => a.id) ?? []),
    ])
  );
  if (assigneeIds.length > 0) {
    await supabase.from("task_assignees").insert(
      assigneeIds.map((uid) => ({
        workspace_id: task.workspace_id,
        task_id: nextTaskId,
        user_id: uid,
        assigned_by: userId,
      }))
    );
  }
}

export function useUpdateTask() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskId,
      updates,
    }: {
      taskId: string;
      updates: Partial<Task> & { labelsText?: string; assignee_ids?: string[] };
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");

      const labels =
        updates.labelsText !== undefined
          ? updates.labelsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : updates.labels;

      const payload: Record<string, unknown> = { ...updates };
      delete payload.labelsText;
      delete payload.assignee_ids;
      delete payload.assignee;
      delete payload.assignees;
      delete payload.watcher_ids;
      delete payload.reviewer;
      delete payload.project;
      if (labels !== undefined) payload.labels = labels;
      if (updates.assignee_ids !== undefined) {
        const cleanIds = Array.from(new Set(updates.assignee_ids.filter(Boolean)));
        payload.assignee_id =
          updates.assignee_id && cleanIds.includes(updates.assignee_id)
            ? updates.assignee_id
            : (cleanIds[0] ?? null);
      }

      const { data: existingTask } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", taskId)
        .single();

      const { data, error } = await supabase
        .from("tasks")
        .update(payload)
        .eq("id", taskId)
        .eq("workspace_id", activeWorkspace.id)
        .select()
        .single();

      if (error) throw error;

      if (updates.assignee_ids !== undefined) {
        const nextIds = Array.from(new Set(updates.assignee_ids.filter(Boolean)));
        const { data: existingRows, error: existingAssignErr } = await supabase
          .from("task_assignees")
          .select("user_id")
          .eq("task_id", taskId);
        if (existingAssignErr) throw existingAssignErr;

        const existingIds = (existingRows ?? []).map((row) => row.user_id as string);
        const toRemove = existingIds.filter((uid) => !nextIds.includes(uid));
        const toAdd = nextIds.filter((uid) => !existingIds.includes(uid));

        if (toRemove.length > 0) {
          const { error: delAssignErr } = await supabase
            .from("task_assignees")
            .delete()
            .eq("task_id", taskId)
            .in("user_id", toRemove);
          if (delAssignErr) throw delAssignErr;
        }

        if (toAdd.length > 0) {
          const { error: insAssignErr } = await supabase.from("task_assignees").insert(
            toAdd.map((uid) => ({
              workspace_id: activeWorkspace.id,
              task_id: taskId,
              user_id: uid,
              assigned_by: user.id,
            }))
          );
          if (insAssignErr) throw insAssignErr;
        }
      }

      if (
        existingTask &&
        existingTask.status !== "completed" &&
        data.status === "completed" &&
        data.recurrence_rule
      ) {
        await createNextLiveRecurringOccurrence(data as Task, user.id);
      }

      return data as Task;
    },
    onMutate: async ({ taskId, updates }) => {
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const previous = queryClient.getQueriesData<Task[]>({ queryKey: ["tasks"] });
      queryClient.setQueriesData<Task[]>({ queryKey: ["tasks"] }, (old) =>
        old ? old.map((t) => (t.id === taskId ? { ...t, ...updates } : t)) : old
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useDuplicateTask() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task: Task) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const assigneeIds = Array.from(
        new Set([
          ...(task.assignee_id ? [task.assignee_id] : []),
          ...(task.assignees?.map((a) => a.id) ?? []),
        ])
      );

      const dupTaskId = crypto.randomUUID();
      const { error } = await supabase.from("tasks").insert({
        id: dupTaskId,
        workspace_id: activeWorkspace.id,
        project_id: task.project_id,
        title: `${task.title} (Copy)`,
        description: task.description,
        status: "todo",
        priority: task.priority,
        start_date: task.start_date,
        due_date: task.due_date,
        labels: task.labels,
        position: task.position + 50,
        progress_percent: 0,
        assignee_id: task.assignee_id,
        reviewer_id: task.reviewer_id,
        requires_approval: task.requires_approval,
        is_personal: task.is_personal,
        recurrence_rule: task.recurrence_rule,
        created_by: user.id,
      });
      if (error) throw error;

      if (assigneeIds.length > 0) {
        const { error: dupAssignErr } = await supabase.from("task_assignees").insert(
          assigneeIds.map((uid) => ({
            workspace_id: activeWorkspace.id,
            task_id: dupTaskId,
            user_id: uid,
            assigned_by: user.id,
          }))
        );
        if (dupAssignErr) {
          await supabase
            .from("tasks")
            .delete()
            .eq("id", dupTaskId)
            .eq("workspace_id", activeWorkspace.id);
          throw dupAssignErr;
        }
      }

      const { data: dupTask, error: fetchErr } = await supabase
        .from("tasks")
        .select("*")
        .eq("id", dupTaskId)
        .eq("workspace_id", activeWorkspace.id)
        .single();
      if (fetchErr) throw fetchErr;

      return dupTask as Task;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });
}

export function useDeleteTask() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task: Pick<Task, "id" | "project_id" | "created_by">) => {
      if (!activeWorkspace) throw new Error("Organization required.");

      const { error } = await supabase
        .from("tasks")
        .delete()
        .eq("id", task.id)
        .eq("workspace_id", activeWorkspace.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["team-directory"] });
    },
  });
}

export function useTaskApprovalActions() {
  const queryClient = useQueryClient();

  const submitForReview = useMutation({
    mutationFn: async ({ taskId, note }: { taskId: string; note?: string }) => {
      const { data, error } = await supabase.rpc("submit_task_for_review", {
        p_task_id: taskId,
        p_note: note ?? "",
      });
      if (error) throw error;
      return data as Task;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["task-extras"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const decideReview = useMutation({
    mutationFn: async ({
      taskId,
      decision,
      feedback,
    }: {
      taskId: string;
      decision: Extract<ReviewDecision, "approved" | "changes_requested">;
      feedback: string;
    }) => {
      const { data, error } = await supabase.rpc("review_task_decision", {
        p_task_id: taskId,
        p_decision: decision,
        p_feedback: feedback,
      });
      if (error) throw error;
      return data as Task;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["task-extras"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  return { submitForReview, decideReview };
}

export function useTaskCollaborationActions() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  const toggleWatch = useMutation({
    mutationFn: async ({
      taskId,
      watching,
    }: {
      taskId: string;
      watching: boolean;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");

      if (watching) {
        const { error } = await supabase
          .from("task_watchers")
          .delete()
          .eq("task_id", taskId)
          .eq("user_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("task_watchers").insert({
          workspace_id: activeWorkspace.id,
          task_id: taskId,
          user_id: user.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  const sendReminder = useMutation({
    mutationFn: async ({
      taskId,
      recipientId,
      note,
    }: {
      taskId: string;
      recipientId: string;
      note?: string;
    }) => {
      const { error } = await supabase.rpc("send_task_reminder", {
        p_task_id: taskId,
        p_recipient_id: recipientId,
        p_note: note ?? "",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    },
  });

  return { toggleWatch, sendReminder };
}

export function useSubtaskActions() {
  const queryClient = useQueryClient();

  const addSubtask = useMutation({
    mutationFn: async ({ taskId, title }: { taskId: string; title: string }) => {
      const { error } = await supabase
        .from("subtasks")
        .insert({ task_id: taskId, title });
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-extras", vars.taskId] });
    },
  });

  const toggleSubtask = useMutation({
    mutationFn: async ({
      subtaskId,
      taskId,
      isCompleted,
    }: {
      subtaskId: string;
      taskId: string;
      isCompleted: boolean;
    }) => {
      void taskId;
      const { error } = await supabase
        .from("subtasks")
        .update({ is_completed: isCompleted })
        .eq("id", subtaskId);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-extras", vars.taskId] });
    },
  });

  const deleteSubtask = useMutation({
    mutationFn: async ({
      subtaskId,
      taskId,
    }: {
      subtaskId: string;
      taskId: string;
    }) => {
      void taskId;
      const { error } = await supabase
        .from("subtasks")
        .delete()
        .eq("id", subtaskId);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["task-extras", vars.taskId] });
    },
  });

  return { addSubtask, toggleSubtask, deleteSubtask };
}
