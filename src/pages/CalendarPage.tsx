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
import { ChevronLeft, ChevronRight, FolderKanban } from "lucide-react";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import { useTasks, useUpdateTask } from "@/hooks/useTasks";
import { useToast } from "@/contexts/ToastContext";
import { formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import { extractErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { PriorityBadge, TaskStatusBadge } from "@/components/ui/status-badges";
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
  const [selectedDateIso, setSelectedDateIso] = React.useState(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const handleMonthChange = (nextMonth: Date) => {
    setCurrentMonth(nextMonth);
    const today = new Date();
    setSelectedDateIso(
      isSameMonth(nextMonth, today)
        ? format(today, "yyyy-MM-dd")
        : format(startOfMonth(nextMonth), "yyyy-MM-dd")
    );
  };

  const selectedDateObj = React.useMemo(() => {
    const [y, m, d] = selectedDateIso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [selectedDateIso]);

  const selectedDayTasks = React.useMemo(
    () =>
      tasks.filter(
        (t) => t.due_date === selectedDateIso || t.start_date === selectedDateIso
      ),
    [tasks, selectedDateIso]
  );

  const selectedDayProjects = React.useMemo(
    () => projects.filter((p) => p.end_date === selectedDateIso),
    [projects, selectedDateIso]
  );

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl text-forest sm:text-3xl">
            Calendar &amp; Deadlines
          </h1>
          <p className="text-xs text-ink-secondary sm:text-sm">
            Task start dates, deadlines, overdue alerts, and project target dates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-9"
            aria-label="Previous month"
            onClick={() => handleMonthChange(subMonths(currentMonth, 1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[125px] flex-1 text-center text-sm font-semibold text-forest sm:min-w-[140px] sm:flex-none">
            {format(currentMonth, "MMMM yyyy")}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-9"
            aria-label="Next month"
            onClick={() => handleMonthChange(addMonths(currentMonth, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleMonthChange(new Date())}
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

      {/* Mobile Compact 7-Column Calendar + Selected Day Agenda */}
      <div className="flex flex-col gap-4 md:hidden">
        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
          <div className="grid grid-cols-7 border-b border-line bg-ivory-soft/70 text-center text-[11px] font-semibold text-ink-secondary">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1 p-1.5">
            {days.map((day) => {
              const iso = format(day, "yyyy-MM-dd");
              const dayTasks = tasks.filter(
                (t) => t.due_date === iso || t.start_date === iso
              );
              const dayProjects = projects.filter((p) => p.end_date === iso);
              const inMonth = isSameMonth(day, monthStart);
              const today = isToday(day);
              const isSelected = iso === selectedDateIso;

              const hasProject = dayProjects.length > 0;
              const hasOverdue = dayTasks.some((t) =>
                isTaskOverdue(t.due_date, t.status)
              );
              const hasActive = dayTasks.some(
                (t) =>
                  t.status !== "completed" &&
                  !isTaskOverdue(t.due_date, t.status)
              );
              const hasCompleted = dayTasks.some(
                (t) => t.status === "completed"
              );

              return (
                <button
                  key={iso}
                  type="button"
                  aria-label={format(day, "EEEE, MMMM d, yyyy")}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDateIso(iso)}
                  className={cn(
                    "flex h-11 flex-col items-center justify-center gap-1 rounded-xl text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary",
                    !inMonth && "text-ink-secondary/45",
                    isSelected && "bg-forest font-semibold text-ivory",
                    !isSelected &&
                      today &&
                      "border border-forest bg-gold/25 font-semibold text-forest",
                    !isSelected && !today && "hover:bg-ivory-soft"
                  )}
                >
                  <span className="leading-none">{format(day, "d")}</span>
                  <span className="flex h-1.5 items-center gap-0.5">
                    {hasProject && (
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          isSelected ? "bg-gold" : "bg-forest"
                        )}
                      />
                    )}
                    {hasOverdue && (
                      <span className="size-1.5 rounded-full bg-[#9E2A2B]" />
                    )}
                    {hasActive && (
                      <span className="size-1.5 rounded-full bg-gold" />
                    )}
                    {hasCompleted && (
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          isSelected ? "bg-ivory" : "bg-[#1B5E3F]"
                        )}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Agenda */}
        <section
          aria-label="Selected day agenda"
          className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-card"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
            <div>
              <h2 className="text-sm font-semibold text-forest">
                {format(selectedDateObj, "EEEE, MMM d, yyyy")}
              </h2>
              <p className="text-[11px] text-ink-secondary">
                {isToday(selectedDateObj) ? "Today · " : ""}
                {selectedDayTasks.length + selectedDayProjects.length} scheduled item
                {selectedDayTasks.length + selectedDayProjects.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          {selectedDayProjects.length === 0 && selectedDayTasks.length === 0 ? (
            <p className="py-4 text-center text-xs text-ink-secondary">
              No tasks or deadlines scheduled for this date.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {selectedDayProjects.map((p) => (
                <li key={`mob-proj-${p.id}`}>
                  <button
                    type="button"
                    onClick={() => navigate(`/projects/${p.id}`)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-ivory-soft/60 px-3 py-2.5 text-left transition-colors hover:bg-ivory-soft"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FolderKanban className="size-4 shrink-0 text-forest" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-forest">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-ink-secondary">
                          Project target date
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}

              {selectedDayTasks.map((t) => {
                const overdue = isTaskOverdue(t.due_date, t.status);
                const isDue = t.due_date === selectedDateIso;
                return (
                  <li key={`mob-task-${t.id}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedTaskId(t.id)}
                      className="flex w-full flex-col gap-2 rounded-xl border border-line bg-white p-3 text-left transition-colors hover:bg-ivory-soft/60"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{t.title}</p>
                        <p className="mt-0.5 truncate text-xs text-ink-secondary">
                          {t.project?.name ?? "Standalone task"} ·{" "}
                          {isDue
                            ? `Due ${formatShortDate(t.due_date)}`
                            : `Starts ${formatShortDate(t.start_date)}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={t.priority} />
                        <TaskStatusBadge status={t.status} isOverdue={overdue} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Desktop & Tablet Full Monthly Calendar Grid */}
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-white shadow-card md:block">
        <div className="w-full min-w-0">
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
