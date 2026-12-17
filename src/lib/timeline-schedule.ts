import {
  addDays,
  addMonths,
  addWeeks,
  differenceInDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Task } from "@/types/database";

export type TimelineViewMode = "day" | "week" | "month";
export type TaskScheduleState = "completed" | "overdue" | "ongoing" | "upcoming";

export interface TaskDateSpan {
  startIso: string;
  endIso: string;
}

export function toLocalIsoDate(date: Date = new Date()): string {
  return format(date, "yyyy-MM-dd");
}

export function getTaskScheduleRange(
  task: Pick<Task, "start_date" | "due_date">
): TaskDateSpan | null {
  const rawStart = task.start_date || task.due_date;
  const rawEnd = task.due_date || task.start_date;
  if (!rawStart || !rawEnd) return null;
  if (rawEnd < rawStart) {
    return { startIso: rawEnd, endIso: rawStart };
  }
  return { startIso: rawStart, endIso: rawEnd };
}

export function classifyTaskScheduleState(
  task: Pick<Task, "status" | "start_date" | "due_date">,
  todayIso: string = toLocalIsoDate()
): TaskScheduleState {
  if (task.status === "completed") return "completed";
  if (task.due_date && task.due_date < todayIso) return "overdue";

  const range = getTaskScheduleRange(task);
  if (range && range.startIso > todayIso && task.status === "todo") {
    return "upcoming";
  }
  return "ongoing";
}

export function getTaskProgressPercent(
  task: Pick<Task, "status" | "progress_percent">
): number {
  if (task.status === "completed") return 100;
  return Math.max(0, Math.min(100, task.progress_percent ?? 0));
}

export function isTaskScheduledOnDate(
  task: Pick<Task, "start_date" | "due_date">,
  targetIso: string
): boolean {
  const range = getTaskScheduleRange(task);
  if (!range) return false;
  return range.startIso <= targetIso && targetIso <= range.endIso;
}

export function getTimelineWindow(
  anchorDate: Date,
  viewMode: TimelineViewMode
): {
  start: Date;
  end: Date;
  startIso: string;
  endIso: string;
  days: Date[];
  label: string;
} {
  const dayStart = startOfDay(anchorDate);

  if (viewMode === "day") {
    return {
      start: dayStart,
      end: dayStart,
      startIso: toLocalIsoDate(dayStart),
      endIso: toLocalIsoDate(dayStart),
      days: [dayStart],
      label: format(dayStart, "EEE, dd MMM yyyy"),
    };
  }

  if (viewMode === "week") {
    const start = startOfWeek(dayStart, { weekStartsOn: 1 });
    const end = endOfWeek(dayStart, { weekStartsOn: 1 });
    return {
      start,
      end,
      startIso: toLocalIsoDate(start),
      endIso: toLocalIsoDate(end),
      days: eachDayOfInterval({ start, end }),
      label: `${format(start, "dd MMM")} – ${format(end, "dd MMM yyyy")}`,
    };
  }

  const start = startOfMonth(dayStart);
  const end = endOfMonth(dayStart);
  return {
    start,
    end,
    startIso: toLocalIsoDate(start),
    endIso: toLocalIsoDate(end),
    days: eachDayOfInterval({ start, end }),
    label: format(start, "MMMM yyyy"),
  };
}

export function stepTimelineDate(
  anchorDate: Date,
  viewMode: TimelineViewMode,
  direction: -1 | 1
): Date {
  if (viewMode === "day") return addDays(anchorDate, direction);
  if (viewMode === "week") return addWeeks(anchorDate, direction);
  return addMonths(anchorDate, direction);
}

export interface GanttBarGeometry {
  visible: boolean;
  leftPct: number;
  widthPct: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export function computeGanttBarGeometry(
  span: TaskDateSpan,
  windowStartIso: string,
  windowEndIso: string
): GanttBarGeometry {
  if (span.endIso < windowStartIso || span.startIso > windowEndIso) {
    return {
      visible: false,
      leftPct: 0,
      widthPct: 0,
      continuesBefore: false,
      continuesAfter: false,
    };
  }

  const winStart = parseISO(windowStartIso);
  const winEnd = parseISO(windowEndIso);
  const totalDays = Math.max(1, differenceInDays(winEnd, winStart) + 1);

  const clampedStartIso = span.startIso < windowStartIso ? windowStartIso : span.startIso;
  const clampedEndIso = span.endIso > windowEndIso ? windowEndIso : span.endIso;

  const offsetDays = Math.max(0, differenceInDays(parseISO(clampedStartIso), winStart));
  const durationDays = Math.max(
    1,
    differenceInDays(parseISO(clampedEndIso), parseISO(clampedStartIso)) + 1
  );

  const leftPct = (offsetDays / totalDays) * 100;
  const widthPct = Math.max(
    100 / totalDays,
    Math.min(100 - leftPct, (durationDays / totalDays) * 100)
  );

  return {
    visible: true,
    leftPct,
    widthPct,
    continuesBefore: span.startIso < windowStartIso,
    continuesAfter: span.endIso > windowEndIso,
  };
}
