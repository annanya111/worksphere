import * as React from "react";
import { ListChecks, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import {
  useCreateTask,
  useTaskApprovalActions,
  useTasks,
  useUpdateTask,
} from "@/hooks/useTasks";
import { canContribute, canManageProject } from "@/lib/permissions";
import { formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import type { Task, TaskStatus } from "@/types/database";
import type { TaskFormValues } from "@/lib/validators/task";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { PriorityBadge, TaskStatusBadge } from "@/components/ui/status-badges";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";

export function MyTasksPage() {
  const { user, activeRole } = useAuth();
  const { toast } = useToast();
  const { data: tasks = [], isLoading, error, refetch } = useTasks();
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const { submitForReview } = useTaskApprovalActions();

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("open");
  const [sortBy, setSortBy] = React.useState<"due" | "priority">("due");
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);

  const myTasks = React.useMemo(() => {
    const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => t.assignee_id === user?.id)
      .filter((t) => {
        if (statusFilter === "open") return t.status !== "completed";
        if (statusFilter === "overdue") return isTaskOverdue(t.due_date, t.status);
        if (statusFilter !== "all") return t.status === statusFilter;
        return true;
      })
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          (t.project?.name ?? "").toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === "priority") {
          return priorityRank[a.priority] - priorityRank[b.priority];
        }
        return (a.due_date ?? "9999-12-31").localeCompare(
          b.due_date ?? "9999-12-31"
        );
      });
  }, [tasks, user?.id, statusFilter, search, sortBy]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;
  const canContrib = canContribute(activeRole);
  const canManage = canManageProject(activeRole, null, user?.id);

  const handleQuickStatus = async (task: Task, nextStatus: TaskStatus) => {
    try {
      if (nextStatus === "under_review" && !canManage) {
        await submitForReview.mutateAsync({ taskId: task.id });
      } else {
        await updateTask.mutateAsync({
          taskId: task.id,
          updates: { status: nextStatus },
        });
      }
      toast({ title: "Task status updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Status update blocked",
        description: err instanceof Error ? err.message : "Permission error.",
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-forest">My Tasks</h1>
        <p className="text-sm text-ink-secondary">
          Track every deliverable assigned to your account across active projects.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your tasks..."
            aria-label="Search my tasks"
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40" aria-label="Filter status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="open">Pending (Open)</SelectItem>
                <SelectItem value="overdue">Overdue Only</SelectItem>
                <SelectItem value="todo">To Do</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="under_review">Under Review</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="all">All Assigned</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={(v) => setSortBy(v as "due" | "priority")}
          >
            <SelectTrigger className="w-36" aria-label="Sort tasks">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="due">Sort: Earliest Due</SelectItem>
                <SelectItem value="priority">Sort: Priority</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>{error instanceof Error ? error.message : "Failed to load tasks."}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && tasks.length === 0 ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : myTasks.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-5" />}
          title="No matching tasks assigned to you"
          description="Switch the filter to All Assigned or visit the Kanban board to view workspace tasks."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-ivory-soft/70 text-xs font-semibold text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {myTasks.map((task) => {
                const overdue = isTaskOverdue(task.due_date, task.status);
                return (
                  <tr key={task.id} className="hover:bg-ivory-soft/40">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedTaskId(task.id)}
                        className="text-left font-medium text-forest hover:underline"
                      >
                        {task.title}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {task.project?.name ?? "Project"}
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={task.priority} />
                    </td>
                    <td className="px-4 py-3">
                      <TaskStatusBadge status={task.status} isOverdue={overdue} />
                    </td>
                    <td
                      className={`px-4 py-3 text-xs ${
                        overdue
                          ? "font-semibold text-status-overdueInk"
                          : "text-ink-secondary"
                      }`}
                    >
                      {formatShortDate(task.due_date)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canContrib ? (
                        <select
                          aria-label={`Change status for ${task.title}`}
                          value={task.status}
                          onChange={(e) =>
                            void handleQuickStatus(task, e.target.value as TaskStatus)
                          }
                          className="rounded-lg border border-line bg-ivory-soft/70 px-2 py-1 text-xs"
                        >
                          <option value="todo">To Do</option>
                          <option value="in_progress">In Progress</option>
                          <option value="under_review">Under Review</option>
                          <option value="completed">Completed</option>
                        </select>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedTaskId(task.id)}
                        >
                          View
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <TaskDetailDrawer
        task={selectedTask}
        onClose={() => setSelectedTaskId(null)}
        onEditTask={(t) => {
          setEditingTask(t);
          setEditOpen(true);
        }}
      />

      <TaskFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        projects={projects}
        members={members}
        initialTask={editingTask}
        isSubmitting={createTask.isPending || updateTask.isPending}
        onSubmit={async (values: TaskFormValues) => {
          if (!editingTask) return;
          try {
            await updateTask.mutateAsync({
              taskId: editingTask.id,
              updates: {
                title: values.title,
                description: values.description,
                status: values.status,
                priority: values.priority,
                start_date: values.start_date || null,
                due_date: values.due_date || null,
                assignee_id: values.assignee_id || null,
                reviewer_id: values.reviewer_id || null,
                progress_percent: values.progress_percent,
                labelsText: values.labelsText,
              },
            });
            toast({ title: "Task updated", variant: "success" });
            setEditOpen(false);
          } catch (err) {
            toast({
              title: "Update failed",
              description: err instanceof Error ? err.message : "Error",
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
