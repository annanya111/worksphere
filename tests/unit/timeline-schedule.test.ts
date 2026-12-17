import { describe, expect, it } from "vitest";
import {
  classifyTaskScheduleState,
  computeGanttBarGeometry,
  getTaskProgressPercent,
  getTaskScheduleRange,
  getTimelineWindow,
  isTaskScheduledOnDate,
  stepTimelineDate,
} from "@/lib/timeline-schedule";

describe("timeline-schedule helpers", () => {
  it("normalizes task start and due date ranges and handles single-date or missing dates", () => {
    expect(getTaskScheduleRange({ start_date: null, due_date: null })).toBeNull();
    expect(
      getTaskScheduleRange({ start_date: "2026-12-18", due_date: null })
    ).toEqual({ startIso: "2026-12-18", endIso: "2026-12-18" });
    expect(
      getTaskScheduleRange({ start_date: null, due_date: "2026-12-20" })
    ).toEqual({ startIso: "2026-12-20", endIso: "2026-12-20" });
    expect(
      getTaskScheduleRange({ start_date: "2026-12-22", due_date: "2026-12-18" })
    ).toEqual({ startIso: "2026-12-18", endIso: "2026-12-22" });
  });

  it("classifies completed, overdue, upcoming, and ongoing tasks accurately", () => {
    const today = "2026-12-17";
    expect(
      classifyTaskScheduleState(
        { status: "completed", start_date: "2026-12-10", due_date: "2026-12-12" },
        today
      )
    ).toBe("completed");
    expect(
      classifyTaskScheduleState(
        { status: "in_progress", start_date: "2026-12-10", due_date: "2026-12-16" },
        today
      )
    ).toBe("overdue");
    expect(
      classifyTaskScheduleState(
        { status: "todo", start_date: "2026-12-20", due_date: "2026-12-24" },
        today
      )
    ).toBe("upcoming");
    expect(
      classifyTaskScheduleState(
        { status: "in_progress", start_date: "2026-12-15", due_date: "2026-12-20" },
        today
      )
    ).toBe("ongoing");
  });

  it("matches tasks scheduled on a selected date across multi-day spans", () => {
    const task = { start_date: "2026-12-15", due_date: "2026-12-19" };
    expect(isTaskScheduledOnDate(task, "2026-12-14")).toBe(false);
    expect(isTaskScheduledOnDate(task, "2026-12-15")).toBe(true);
    expect(isTaskScheduledOnDate(task, "2026-12-17")).toBe(true);
    expect(isTaskScheduledOnDate(task, "2026-12-19")).toBe(true);
    expect(isTaskScheduledOnDate(task, "2026-12-20")).toBe(false);
  });

  it("computes clamped Gantt bar geometry across daily, weekly, and monthly windows", () => {
    const anchor = new Date(2026, 11, 17); // Dec 17, 2026
    const week = getTimelineWindow(anchor, "week");
    expect(week.days).toHaveLength(7);
    expect(week.startIso).toBe("2026-12-14");
    expect(week.endIso).toBe("2026-12-20");

    const geom = computeGanttBarGeometry(
      { startIso: "2026-12-12", endIso: "2026-12-18" },
      week.startIso,
      week.endIso
    );
    expect(geom.visible).toBe(true);
    expect(geom.continuesBefore).toBe(true);
    expect(geom.continuesAfter).toBe(false);
    expect(geom.leftPct).toBe(0);
    expect(Math.round(geom.widthPct)).toBe(Math.round((5 / 7) * 100));

    const outOfWindow = computeGanttBarGeometry(
      { startIso: "2026-12-25", endIso: "2026-12-28" },
      week.startIso,
      week.endIso
    );
    expect(outOfWindow.visible).toBe(false);

    const nextWeek = stepTimelineDate(anchor, "week", 1);
    expect(getTimelineWindow(nextWeek, "week").startIso).toBe("2026-12-21");
  });

  it("normalizes task completion percentage cleanly", () => {
    expect(getTaskProgressPercent({ status: "completed", progress_percent: 40 })).toBe(100);
    expect(getTaskProgressPercent({ status: "in_progress", progress_percent: 65 })).toBe(65);
    expect(getTaskProgressPercent({ status: "todo", progress_percent: -10 })).toBe(0);
  });
});
