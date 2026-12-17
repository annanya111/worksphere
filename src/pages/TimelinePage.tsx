import * as React from "react";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import { useTasks, useUpdateTask } from "@/hooks/useTasks";
import { useToast } from "@/contexts/ToastContext";
import { ProjectGanttTimeline } from "@/components/timeline/ProjectGanttTimeline";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Task } from "@/types/database";

export function TimelinePage() {
  const { toast } = useToast();
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();
  const [projectFilter, setProjectFilter] = React.useState("all");
  const { data: tasks = [] } = useTasks(
    projectFilter === "all" ? undefined : projectFilter
  );
  const updateTask = useUpdateTask();

  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl text-forest sm:text-3xl">
            Project Timeline &amp; Execution Planner
          </h1>
          <p className="text-sm text-ink-secondary">
            Schedule tasks across dates, inspect daily execution agendas, and track overdue milestones.
          </p>
        </div>

        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger className="w-full bg-white sm:w-60" aria-label="Filter timeline by project">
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
      </div>

      <ProjectGanttTimeline
        tasks={tasks}
        members={members}
        showProjectName={projectFilter === "all"}
        onSelectTask={(t) => setSelectedTaskId(t.id)}
      />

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
        isSubmitting={updateTask.isPending}
        onSubmit={async (values) => {
          if (!editingTask) return;
          try {
            await updateTask.mutateAsync({
              taskId: editingTask.id,
              updates: {
                project_id: values.project_id || null,
                title: values.title,
                description: values.description,
                status: values.status,
                priority: values.priority,
                start_date: values.start_date || null,
                due_date: values.due_date || null,
                assignee_id: values.assignee_ids[0] ?? values.assignee_id ?? null,
                assignee_ids: values.assignee_ids,
                reviewer_id: values.reviewer_id || null,
                progress_percent: values.progress_percent,
                labelsText: values.labelsText,
                requires_approval: values.requires_approval,
                is_personal: values.is_personal,
                recurrence_rule: values.recurrence_rule ?? null,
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
