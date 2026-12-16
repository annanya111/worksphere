import * as React from "react";
import { Plus, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import {
  useCreateTask,
  useTaskApprovalActions,
  useTasks,
  useUpdateTask,
} from "@/hooks/useTasks";
import {
  canContribute,
  canCreateProjects,
  canManageProject,
} from "@/lib/permissions";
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
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";

export function KanbanPage() {
  const { activeRole, user } = useAuth();
  const { toast } = useToast();
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();

  const [projectFilter, setProjectFilter] = React.useState("all");
  const [assigneeFilter, setAssigneeFilter] = React.useState("all");
  const [priorityFilter, setPriorityFilter] = React.useState("all");
  const [search, setSearch] = React.useState("");

  const {
    data: tasks = [],
    isLoading,
    error,
    refetch,
  } = useTasks(projectFilter === "all" ? undefined : projectFilter);

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const { submitForReview } = useTaskApprovalActions();

  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [defaultStatus, setDefaultStatus] = React.useState<TaskStatus>("todo");
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);

  const filteredTasks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (assigneeFilter !== "all" && t.assignee_id !== assigneeFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, assigneeFilter, priorityFilter, search]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;
  const canContrib = canContribute(activeRole);
  const canCreate = canCreateProjects(activeRole);
  const canManage = canManageProject(activeRole, null, user?.id);

  const handleStatusChange = async (task: Task, nextStatus: TaskStatus) => {
    try {
      if (nextStatus === "under_review" && !canManage) {
        await submitForReview.mutateAsync({
          taskId: task.id,
          note: "Submitted for review via Kanban",
        });
      } else {
        await updateTask.mutateAsync({
          taskId: task.id,
          updates: { status: nextStatus },
        });
      }
      toast({ title: "Task moved", variant: "success" });
    } catch (err) {
      toast({
        title: "Status update blocked",
        description:
          err instanceof Error
            ? err.message
            : "Insufficient permissions or review workflow violation.",
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">Kanban Board</h1>
          <p className="text-sm text-ink-secondary">
            Drag and drop tasks across To Do, In Progress, Under Review, and Completed—or use the accessible status menu.
          </p>
        </div>

        {canCreate && projects.length > 0 && (
          <Button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setDefaultStatus("todo");
              setFormOpen(true);
            }}
          >
            <Plus aria-hidden="true" />
            Create task
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks across projects..."
            aria-label="Search Kanban tasks"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="w-48" aria-label="Filter by project">
              <SelectValue placeholder="All Projects" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger className="w-44" aria-label="Filter by assignee">
              <SelectValue placeholder="All Assignees" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Assignees</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.user_id} value={m.user_id}>
                    {m.profile?.full_name ?? m.profile?.email}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-36" aria-label="Filter by priority">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Priorities</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>{error instanceof Error ? error.message : "Failed to load Kanban."}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && tasks.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-96 rounded-2xl" />
          ))}
        </div>
      ) : (
        <KanbanBoard
          tasks={filteredTasks}
          canEdit={canContrib}
          canCreate={canCreate && projects.length > 0}
          onSelectTask={(t) => setSelectedTaskId(t.id)}
          onStatusChange={handleStatusChange}
          onQuickAdd={(status) => {
            setEditingTask(null);
            setDefaultStatus(status);
            setFormOpen(true);
          }}
        />
      )}

      <TaskDetailDrawer
        task={selectedTask}
        onClose={() => setSelectedTaskId(null)}
        onEditTask={(t) => {
          setEditingTask(t);
          setFormOpen(true);
        }}
      />

      <TaskFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingTask(null);
        }}
        projects={projects}
        members={members}
        defaultProjectId={projectFilter !== "all" ? projectFilter : projects[0]?.id}
        defaultStatus={defaultStatus}
        initialTask={editingTask}
        isSubmitting={createTask.isPending || updateTask.isPending}
        onSubmit={async (values: TaskFormValues) => {
          try {
            if (editingTask) {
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
            } else {
              await createTask.mutateAsync(values);
              toast({ title: "Task created", variant: "success" });
            }
            setFormOpen(false);
            setEditingTask(null);
          } catch (err) {
            toast({
              title: "Task action failed",
              description: err instanceof Error ? err.message : "Permission error.",
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
