import { differenceInDays, format, max, min, parseISO } from "date-fns";
import { CalendarRange } from "lucide-react";
import { cn } from "@/lib/cn";
import { isTaskOverdue } from "@/lib/date-formatting";
import { EmptyState } from "@/components/ui/empty-state";
import { TaskStatusBadge } from "@/components/ui/status-badges";
import type { Task } from "@/types/database";

export function ProjectGanttTimeline({
  tasks,
  onSelectTask,
}: {
  tasks: Task[];
  onSelectTask: (task: Task) => void;
}) {
  const scheduledTasks = tasks.filter((t) => Boolean(t.start_date || t.due_date));

  if (scheduledTasks.length === 0) {
    return (
      <EmptyState
        icon={<CalendarRange className="size-5" />}
        title="No scheduled dates for timeline"
        description="Add start dates or deadlines to tasks to visualize their timeline span."
      />
    );
  }

  const parsedDates = scheduledTasks.flatMap((t) => {
    const arr: Date[] = [];
    if (t.start_date) arr.push(parseISO(t.start_date));
    if (t.due_date) arr.push(parseISO(t.due_date));
    return arr;
  });

  const minDate = min(parsedDates);
  const maxDate = max(parsedDates);
  const totalSpan = Math.max(7, differenceInDays(maxDate, minDate) + 1);

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white p-4 shadow-card">
      <div className="mb-3 flex items-center justify-between text-xs text-ink-secondary">
        <span>Window start: {format(minDate, "dd MMM yyyy")}</span>
        <span>Window end: {format(maxDate, "dd MMM yyyy")}</span>
      </div>

      <div className="min-w-[640px] divide-y divide-line">
        {scheduledTasks.map((task) => {
          const start = parseISO(task.start_date ?? task.due_date!);
          const end = parseISO(task.due_date ?? task.start_date!);
          const offsetDays = Math.max(0, differenceInDays(start, minDate));
          const durationDays = Math.max(1, differenceInDays(end, start) + 1);
          const leftPct = Math.min(95, (offsetDays / totalSpan) * 100);
          const widthPct = Math.max(4, Math.min(100 - leftPct, (durationDays / totalSpan) * 100));
          const overdue = isTaskOverdue(task.due_date, task.status);

          const barColor =
            task.status === "completed"
              ? "bg-forest-secondary"
              : overdue
                ? "bg-[#9E2A2B]"
                : task.status === "under_review"
                  ? "bg-[#D97724]"
                  : task.status === "in_progress"
                    ? "bg-gold"
                    : "bg-[#78847C]";

          return (
            <div
              key={task.id}
              className="grid grid-cols-12 items-center gap-3 py-3 text-xs"
            >
              <button
                type="button"
                onClick={() => onSelectTask(task)}
                className="col-span-4 truncate text-left font-medium text-ink hover:text-forest hover:underline"
              >
                {task.title}
              </button>

              <div className="col-span-6">
                <div className="relative h-6 w-full rounded-full bg-ivory-soft">
                  <div
                    className={cn(
                      "absolute top-1 h-4 rounded-full transition-all",
                      barColor
                    )}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    title={`${task.title}: ${task.start_date ?? "?"} → ${task.due_date ?? "?"}`}
                  />
                </div>
              </div>

              <div className="col-span-2 flex justify-end">
                <TaskStatusBadge status={task.status} isOverdue={overdue} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
