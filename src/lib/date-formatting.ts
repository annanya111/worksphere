import { format, isBefore, parseISO, startOfDay, addDays } from "date-fns";

export function formatShortDate(dateValue?: string | null): string {
  if (!dateValue) return "—";
  try {
    return format(parseISO(dateValue), "dd MMM yyyy");
  } catch {
    return "—";
  }
}

export function formatRelativeTimestamp(isoTimestamp: string): string {
  try {
    return format(parseISO(isoTimestamp), "dd MMM, HH:mm");
  } catch {
    return "";
  }
}

export function isTaskOverdue(
  dueDate: string | null | undefined,
  status: string,
  referenceDate: Date = new Date()
): boolean {
  if (!dueDate || status === "completed") return false;
  try {
    const due = startOfDay(parseISO(dueDate));
    const today = startOfDay(referenceDate);
    return isBefore(due, today);
  } catch {
    return false;
  }
}

export function isDueWithinDays(
  dueDate: string | null | undefined,
  status: string,
  days: number,
  referenceDate: Date = new Date()
): boolean {
  if (!dueDate || status === "completed") return false;
  try {
    const due = startOfDay(parseISO(dueDate));
    const today = startOfDay(referenceDate);
    const horizon = addDays(today, days);
    return !isBefore(due, today) && !isBefore(horizon, due);
  } catch {
    return false;
  }
}
