import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import { useTasks, useUpdateTask } from "@/hooks/useTasks";
import { useToast } from "@/contexts/ToastContext";
import { isTaskOverdue } from "@/lib/date-formatting";
import { extractErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import type { Task } from "@/types/database";

export function CalendarPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data: tasks = [] } = useTasks();
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();
  const updateTask = useUpdateTask();

  const [currentMonth, setCurrentMonth] = React.useState(() => new Date());
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">
            Calendar &amp; Deadlines
          </h1>
          <p className="text-sm text-ink-secondary">
            Task start dates, deadlines, overdue alerts, and project target dates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-forest">
            {format(currentMonth, "MMMM yyyy")}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setCurrentMonth(new Date())}
          >
            Today
          </Button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-xs text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-forest" /> Project Deadline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-gold" /> Task Due / Start
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#9E2A2B]" /> Overdue Task
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#1B5E3F]" /> Completed Task
        </span>
      </div>

      {/* Calendar Grid */}
      <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-card">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-7 border-b border-line bg-ivory-soft/70 text-center text-xs font-semibold text-ink-secondary">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-2.5">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-line">
            {days.map((day) => {
              const iso = format(day, "yyyy-MM-dd");
              const dayTasks = tasks.filter(
                (t) => t.due_date === iso || t.start_date === iso
              );
              const dayProjects = projects.filter((p) => p.end_date === iso);
              const inMonth = isSameMonth(day, monthStart);
              const today = isToday(day);

              return (
                <div
                  key={iso}
                  className={cn(
                    "min-h-[112px] p-2 transition-colors",
                    !inMonth && "bg-ivory-soft/45 text-ink-secondary/60"
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-full text-xs font-medium",
                        today && "bg-forest text-ivory font-semibold"
                      )}
                    >
                      {format(day, "d")}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1">
                    {dayProjects.map((p) => (
                      <button
                        key={`proj-${p.id}`}
                        type="button"
                        onClick={() => navigate(`/projects/${p.id}`)}
                        className="truncate rounded bg-forest px-1.5 py-0.5 text-left text-[10px] font-medium text-ivory hover:bg-forest-secondary"
                        title={`Project Target: ${p.name}`}
                      >
                        ★ {p.name}
                      </button>
                    ))}

                    {dayTasks.slice(0, 3).map((t) => {
                      const overdue = isTaskOverdue(t.due_date, t.status);
                      const isDue = t.due_date === iso;
                      return (
                        <button
                          key={`${t.id}-${isDue ? "due" : "start"}`}
                          type="button"
                          onClick={() => setSelectedTaskId(t.id)}
                          className={cn(
                            "truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium",
                            t.status === "completed"
                              ? "bg-status-completedBg text-status-completedInk"
                              : overdue
                                ? "bg-status-overdueBg text-status-overdueInk"
                                : "bg-status-progressBg text-status-progressInk"
                          )}
                          title={`${isDue ? "Due" : "Starts"}: ${t.title}`}
                        >
                          {isDue ? "Due: " : "Start: "}
                          {t.title}
                        </button>
                      );
                    })}

                    {dayTasks.length > 3 && (
                      <span className="text-[10px] text-ink-secondary">
                        +{dayTasks.length - 3} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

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
              description: extractErrorMessage(err, "Could not update task."),
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
