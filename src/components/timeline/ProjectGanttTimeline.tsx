import * as React from "react";
import { format, isToday as isDateToday, parseISO } from "date-fns";
import {
  Calendar,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FolderKanban,
  Users,
} from "lucide-react";
import { cn, getInitials } from "@/lib/cn";
import { formatShortDate } from "@/lib/date-formatting";
import { isTaskAssignedToUser } from "@/lib/permissions";
import {
  classifyTaskScheduleState,
  computeGanttBarGeometry,
  getTaskProgressPercent,
  getTaskScheduleRange,
  getTimelineWindow,
  isTaskScheduledOnDate,
  stepTimelineDate,
  toLocalIsoDate,
  type TaskScheduleState,
  type TimelineViewMode,
} from "@/lib/timeline-schedule";
import { Avatar, AvatarFallback } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PriorityBadge, TaskStatusBadge } from "@/components/ui/status-badges";
import type { Task, WorkspaceMember } from "@/types/database";

interface ProjectGanttTimelineProps {
  tasks: Task[];
  members?: WorkspaceMember[];
  onSelectTask: (task: Task) => void;
  projectWindow?: { startDate?: string | null; endDate?: string | null };
  showProjectName?: boolean;
  emptyTitle?: string;
}

const SCHEDULE_STATE_META: Record<
  TaskScheduleState,
  {
    label: string;
    barBg: string;
    barFill: string;
    barText: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  completed: {
    label: "Completed",
    barBg: "bg-[#DDF2E5] border border-[#1B5E3F]/30",
    barFill: "bg-[#1B5E3F]",
    barText: "text-[#14472F]",
    badgeClass: "bg-status-completedBg text-status-completedInk border-[#1B5E3F]/20",
    dotClass: "bg-[#1B5E3F]",
  },
  ongoing: {
    label: "Ongoing",
    barBg: "bg-[#FDF3CD] border border-[#D4A92A]/50",
    barFill: "bg-gold",
    barText: "text-[#4A3B00]",
    badgeClass: "bg-status-progressBg text-status-progressInk border-[#D4A92A]/35",
    dotClass: "bg-gold",
  },
  upcoming: {
    label: "Upcoming",
    barBg: "bg-[#EAECE6] border border-[#78847C]/30",
    barFill: "bg-[#78847C]",
    barText: "text-[#24332B]",
    badgeClass: "bg-status-todoBg text-status-todoInk border-line",
    dotClass: "bg-[#78847C]",
  },
  overdue: {
    label: "Overdue",
    barBg: "bg-[#FBE4E4] border border-[#9E2A2B]/35",
    barFill: "bg-[#9E2A2B]",
    barText: "text-[#7A1D1E]",
    badgeClass: "bg-status-overdueBg text-status-overdueInk border-[#9E2A2B]/25",
    dotClass: "bg-[#9E2A2B]",
  },
};

function getTaskAssigneesList(task: Task) {
  if (task.assignees && task.assignees.length > 0) return task.assignees;
  return task.assignee ? [task.assignee] : [];
}

export function ProjectGanttTimeline({
  tasks,
  members = [],
  onSelectTask,
  projectWindow,
  showProjectName = false,
  emptyTitle = "No tasks yet for this timeline",
}: ProjectGanttTimelineProps) {
  const todayIso = toLocalIsoDate();

  const [viewMode, setViewMode] = React.useState<TimelineViewMode>("week");
  const [anchorDate, setAnchorDate] = React.useState<Date>(() => new Date());
  const [selectedDateIso, setSelectedDateIso] = React.useState<string>(() => todayIso);
  const [employeeFilter, setEmployeeFilter] = React.useState<string>("all");
  const [showUnscheduled, setShowUnscheduled] = React.useState<boolean>(true);

  const filteredTasks = React.useMemo(() => {
    if (employeeFilter === "all") return tasks;
    if (employeeFilter === "unassigned") {
      return tasks.filter((t) => getTaskAssigneesList(t).length === 0);
    }
    return tasks.filter((t) => isTaskAssignedToUser(t, employeeFilter));
  }, [tasks, employeeFilter]);

  const scheduledTasks = React.useMemo(
    () =>
      filteredTasks
        .filter((t) => Boolean(t.start_date || t.due_date))
        .sort((a, b) => {
          const ra = getTaskScheduleRange(a)!;
          const rb = getTaskScheduleRange(b)!;
          const cmp = ra.startIso.localeCompare(rb.startIso);
          return cmp !== 0 ? cmp : ra.endIso.localeCompare(rb.endIso);
        }),
    [filteredTasks]
  );

  const unscheduledTasks = React.useMemo(
    () => filteredTasks.filter((t) => !t.start_date && !t.due_date),
    [filteredTasks]
  );

  const windowInfo = React.useMemo(
    () => getTimelineWindow(anchorDate, viewMode),
    [anchorDate, viewMode]
  );

  const windowTasks = React.useMemo(
    () =>
      scheduledTasks.filter((t) => {
        const range = getTaskScheduleRange(t);
        if (!range) return false;
        return computeGanttBarGeometry(range, windowInfo.startIso, windowInfo.endIso).visible;
      }),
    [scheduledTasks, windowInfo.startIso, windowInfo.endIso]
  );

  const selectedDayTasks = React.useMemo(
    () => scheduledTasks.filter((t) => isTaskScheduledOnDate(t, selectedDateIso)),
    [scheduledTasks, selectedDateIso]
  );

  const stateCounts = React.useMemo(() => {
    const counts: Record<TaskScheduleState, number> = {
      ongoing: 0,
      upcoming: 0,
      completed: 0,
      overdue: 0,
    };
    for (const t of scheduledTasks) {
      counts[classifyTaskScheduleState(t, todayIso)] += 1;
    }
    return counts;
  }, [scheduledTasks, todayIso]);

  const handleSelectDate = (iso: string) => {
    setSelectedDateIso(iso);
    try {
      setAnchorDate(parseISO(iso));
    } catch {
      // ignore invalid iso
    }
  };

  const handleStep = (dir: -1 | 1) => {
    const next = stepTimelineDate(anchorDate, viewMode, dir);
    setAnchorDate(next);
    setSelectedDateIso(toLocalIsoDate(next));
  };

  const handleToday = () => {
    const now = new Date();
    setAnchorDate(now);
    setSelectedDateIso(toLocalIsoDate(now));
  };

  const handleViewModeChange = (nextMode: TimelineViewMode) => {
    setViewMode(nextMode);
    try {
      setAnchorDate(parseISO(selectedDateIso));
    } catch {
      // keep current anchor
    }
  };

  const jumpToNearestScheduled = () => {
    if (scheduledTasks.length === 0) return;
    const upcomingOrFirst =
      scheduledTasks.find((t) => {
        const r = getTaskScheduleRange(t);
        return r && r.endIso >= todayIso;
      }) ?? scheduledTasks[0];
    const targetRange = getTaskScheduleRange(upcomingOrFirst);
    if (!targetRange) return;
    handleSelectDate(targetRange.startIso);
  };

  const selectedDateObj = React.useMemo(() => {
    try {
      return parseISO(selectedDateIso);
    } catch {
      return new Date();
    }
  }, [selectedDateIso]);

  const todayColIdx = windowInfo.days.findIndex((d) => toLocalIsoDate(d) === todayIso);
  const todayMarkerLeftPct =
    todayColIdx >= 0 ? ((todayColIdx + 0.5) / windowInfo.days.length) * 100 : null;

  const renderAgendaTaskCard = (task: Task) => {
    const state = classifyTaskScheduleState(task, todayIso);
    const meta = SCHEDULE_STATE_META[state];
    const progress = getTaskProgressPercent(task);
    const assignees = getTaskAssigneesList(task);

    return (
      <button
        key={task.id}
        type="button"
        onClick={() => onSelectTask(task)}
        className="flex w-full flex-col gap-2.5 rounded-xl border border-line bg-white p-3.5 text-left transition-colors hover:border-forest-secondary hover:bg-ivory-soft/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{task.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
              {showProjectName && (
                <span className="inline-flex items-center gap-1 font-medium text-forest">
                  <FolderKanban className="size-3" aria-hidden="true" />
                  {task.project?.name ?? "Standalone task"}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3" aria-hidden="true" />
                {task.start_date ? formatShortDate(task.start_date) : "No start"} →{" "}
                {task.due_date ? formatShortDate(task.due_date) : "No deadline"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                meta.badgeClass
              )}
            >
              <span className={cn("size-1.5 rounded-full", meta.dotClass)} />
              {meta.label}
            </span>
            <PriorityBadge priority={task.priority} />
            <TaskStatusBadge status={task.status} isOverdue={state === "overdue"} />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-2">
          <div className="flex min-w-0 items-center gap-2">
            {assignees.length === 0 ? (
              <span className="text-xs text-ink-secondary">Unassigned</span>
            ) : (
              <>
                <div className="flex -space-x-1.5">
                  {assignees.slice(0, 3).map((p) => (
                    <Avatar key={p.id} className="size-5 ring-1 ring-white">
                      <AvatarFallback className="text-[9px]">
                        {getInitials(p.full_name)}
                      </AvatarFallback>
                    </Avatar>
                  ))}
                </div>
                <span className="truncate text-xs text-ink-secondary">
                  {assignees.map((a) => a.full_name).join(", ")}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-ivory-soft">
              <div
                className={cn("h-full rounded-full transition-all", meta.barFill)}
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="w-8 text-right text-[11px] font-semibold text-forest">
              {progress}%
            </span>
          </div>
        </div>
      </button>
    );
  };

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={<CalendarRange className="size-5" />}
        title={emptyTitle}
        description="Create project tasks with start dates or deadlines to plan schedules and track daily execution."
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Scheduler Controls Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-3.5 shadow-card sm:p-4">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          {/* Date Step & Today Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9"
              aria-label="Previous date range"
              onClick={() => handleStep(-1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[165px] text-center text-sm font-semibold text-forest">
              {windowInfo.label}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9"
              aria-label="Next date range"
              onClick={() => handleStep(1)}
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleToday}
            >
              Today
            </Button>
          </div>

          {/* View Switcher (Daily / Weekly / Monthly) + Employee Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl border border-line bg-ivory-soft p-0.5"
              role="group"
              aria-label="Timeline view mode"
            >
              {(
                [
                  { id: "day", label: "Daily" },
                  { id: "week", label: "Weekly" },
                  { id: "month", label: "Monthly" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={viewMode === mode.id}
                  onClick={() => handleViewModeChange(mode.id)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                    viewMode === mode.id
                      ? "bg-forest text-ivory shadow-sm"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <Users className="size-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />
              <select
                aria-label="Filter timeline by employee"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-forest-secondary"
              >
                <option value="all">All Employees</option>
                <option value="unassigned">Unassigned</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profile?.full_name ?? m.profile?.email ?? "Member"}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Status Legend & Optional Project Target Window */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
            {(["ongoing", "upcoming", "completed", "overdue"] as const).map((key) => {
              const meta = SCHEDULE_STATE_META[key];
              return (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2.5 rounded-full", meta.dotClass)} />
                  <span>
                    {meta.label} ({stateCounts[key]})
                  </span>
                </span>
              );
            })}
            {unscheduledTasks.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                <Clock className="size-3" aria-hidden="true" />
                Unscheduled ({unscheduledTasks.length})
              </span>
            )}
          </div>

          {(projectWindow?.startDate || projectWindow?.endDate) && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ivory-soft px-2.5 py-0.5 text-[11px] font-medium text-forest">
              <Calendar className="size-3" aria-hidden="true" />
              Project window: {formatShortDate(projectWindow.startDate)} →{" "}
              {formatShortDate(projectWindow.endDate)}
            </span>
          )}
        </div>
      </div>

      {/* Desktop & Tablet Interactive Gantt Chart */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-white shadow-card md:block">
        {scheduledTasks.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CalendarRange className="size-5" />}
              title="No scheduled tasks match this filter"
              description="Assign start dates or deadlines to tasks in Unscheduled Backlog below to plot them on the Gantt chart."
            />
          </div>
        ) : windowTasks.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-sm font-medium text-ink">
              No scheduled tasks overlap {windowInfo.label}.
            </p>
            <p className="text-xs text-ink-secondary">
              Switch views, use navigation arrows, or jump directly to your next scheduled task.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={jumpToNearestScheduled}>
              Jump to scheduled task
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div
              className={cn(
                "w-full",
                viewMode === "month" ? "min-w-[980px]" : "min-w-[680px]"
              )}
            >
              {/* Clickable Timeline Header */}
              <div className="grid grid-cols-12 border-b border-line bg-ivory-soft/75">
                <div className="col-span-4 flex items-center justify-between border-r border-line px-4 py-2.5 text-xs font-semibold text-forest">
                  <span>Task &amp; Assignees</span>
                  <span>Progress</span>
                </div>

                <div
                  className="col-span-8 grid divide-x divide-line/60"
                  style={{
                    gridTemplateColumns: `repeat(${windowInfo.days.length}, minmax(0, 1fr))`,
                  }}
                >
                  {windowInfo.days.map((day) => {
                    const iso = toLocalIsoDate(day);
                    const isToday = iso === todayIso;
                    const isSelected = iso === selectedDateIso;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => handleSelectDate(iso)}
                        aria-label={`Select date ${format(day, "EEEE, dd MMM yyyy")}`}
                        aria-pressed={isSelected}
                        className={cn(
                          "flex flex-col items-center justify-center py-2 text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary",
                          isSelected
                            ? "bg-forest font-semibold text-ivory"
                            : isToday
                              ? "bg-gold/30 font-semibold text-forest hover:bg-gold/45"
                              : "text-ink-secondary hover:bg-white hover:text-ink"
                        )}
                      >
                        <span className="text-[10px] uppercase tracking-wide opacity-80">
                          {viewMode === "month"
                            ? format(day, "EEEEE")
                            : format(day, "EEE")}
                        </span>
                        <span className="mt-0.5 leading-none">{format(day, "d")}</span>
                        {isToday && (
                          <span
                            className={cn(
                              "mt-1 h-1 w-3 rounded-full",
                              isSelected ? "bg-gold" : "bg-forest"
                            )}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gantt Rows */}
              <div className="divide-y divide-line">
                {windowTasks.map((task) => {
                  const range = getTaskScheduleRange(task)!;
                  const geom = computeGanttBarGeometry(
                    range,
                    windowInfo.startIso,
                    windowInfo.endIso
                  );
                  const state = classifyTaskScheduleState(task, todayIso);
                  const meta = SCHEDULE_STATE_META[state];
                  const progress = getTaskProgressPercent(task);
                  const assignees = getTaskAssigneesList(task);

                  return (
                    <div
                      key={task.id}
                      className="grid grid-cols-12 items-stretch hover:bg-ivory-soft/35"
                    >
                      {/* Task Meta Cell */}
                      <div className="col-span-4 flex items-center justify-between gap-2 border-r border-line px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onSelectTask(task)}
                            className="block max-w-full truncate text-left text-xs font-semibold text-ink hover:text-forest hover:underline"
                          >
                            {task.title}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {assignees.length > 0 ? (
                              <div className="flex items-center gap-1">
                                <div className="flex -space-x-1">
                                  {assignees.slice(0, 3).map((p) => (
                                    <Avatar key={p.id} className="size-4 ring-1 ring-white">
                                      <AvatarFallback className="text-[8px]">
                                        {getInitials(p.full_name)}
                                      </AvatarFallback>
                                    </Avatar>
                                  ))}
                                </div>
                                <span className="max-w-[90px] truncate text-[11px] text-ink-secondary">
                                  {assignees.length === 1
                                    ? assignees[0].full_name.split(" ")[0]
                                    : `${assignees.length} shared`}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-ink-secondary">Unassigned</span>
                            )}
                            <PriorityBadge priority={task.priority} />
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="text-xs font-semibold text-forest">
                            {progress}%
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.2 text-[10px] font-medium",
                              meta.badgeClass
                            )}
                          >
                            {meta.label}
                          </span>
                        </div>
                      </div>

                      {/* Timeline Track Cell */}
                      <div className="relative col-span-8 flex items-center px-1 py-2">
                        {/* Background Day Columns */}
                        <div
                          className="pointer-events-none absolute inset-0 grid divide-x divide-line/40"
                          style={{
                            gridTemplateColumns: `repeat(${windowInfo.days.length}, minmax(0, 1fr))`,
                          }}
                        >
                          {windowInfo.days.map((day) => {
                            const iso = toLocalIsoDate(day);
                            return (
                              <div
                                key={iso}
                                className={cn(
                                  iso === selectedDateIso && "bg-forest/[0.04]",
                                  iso === todayIso && iso !== selectedDateIso && "bg-gold/10"
                                )}
                              />
                            );
                          })}
                        </div>

                        {/* Vertical Today Indicator Line */}
                        {todayMarkerLeftPct !== null && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-gold"
                            style={{ left: `${todayMarkerLeftPct}%` }}
                          />
                        )}

                        {/* Interactive Gantt Bar */}
                        <div className="relative z-20 h-7 w-full">
                          <button
                            type="button"
                            onClick={() => onSelectTask(task)}
                            style={{
                              left: `${geom.leftPct}%`,
                              width: `${geom.widthPct}%`,
                            }}
                            title={`${task.title} (${formatShortDate(range.startIso)} → ${formatShortDate(range.endIso)}) · ${progress}%`}
                            className={cn(
                              "group absolute top-0.5 flex h-6 items-center overflow-hidden rounded-md px-2 text-left text-[11px] font-medium shadow-xs transition-all hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest",
                              meta.barBg,
                              meta.barText
                            )}
                          >
                            {/* Progress fill background */}
                            <span
                              aria-hidden="true"
                              className={cn(
                                "pointer-events-none absolute inset-y-0 left-0 opacity-25 transition-all",
                                meta.barFill
                              )}
                              style={{ width: `${progress}%` }}
                            />
                            <span className="relative z-10 flex w-full items-center justify-between gap-1 truncate">
                              <span className="truncate">
                                {geom.continuesBefore ? "← " : ""}
                                {task.title}
                                {geom.continuesAfter ? " →" : ""}
                              </span>
                              <span className="shrink-0 text-[10px] font-semibold opacity-80">
                                {progress}%
                              </span>
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Date Selector + Agenda Cards */}
      <div className="flex flex-col gap-3 md:hidden">
        <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-white p-3.5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-forest">Select Day</span>
            <input
              type="date"
              aria-label="Jump to date"
              value={selectedDateIso}
              onChange={(e) => {
                if (e.target.value) handleSelectDate(e.target.value);
              }}
              className="h-8 rounded-lg border border-line bg-ivory-soft/50 px-2 text-xs text-ink"
            />
          </div>

          <div
            className={cn(
              "grid gap-1",
              viewMode === "day"
                ? "grid-cols-1"
                : viewMode === "week"
                  ? "grid-cols-7"
                  : "grid-cols-7"
            )}
          >
            {windowInfo.days.map((day) => {
              const iso = toLocalIsoDate(day);
              const isToday = iso === todayIso;
              const isSelected = iso === selectedDateIso;
              const dayTasks = scheduledTasks.filter((t) => isTaskScheduledOnDate(t, iso));
              const hasOverdue = dayTasks.some(
                (t) => classifyTaskScheduleState(t, todayIso) === "overdue"
              );
              const hasOngoing = dayTasks.some(
                (t) => classifyTaskScheduleState(t, todayIso) === "ongoing"
              );
              const hasCompleted = dayTasks.some(
                (t) => classifyTaskScheduleState(t, todayIso) === "completed"
              );

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handleSelectDate(iso)}
                  aria-label={`Select date ${format(day, "EEEE, dd MMM yyyy")}`}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition-colors",
                    isSelected
                      ? "bg-forest font-semibold text-ivory"
                      : isToday
                        ? "border border-forest bg-gold/25 font-semibold text-forest"
                        : "border border-transparent bg-ivory-soft/45 text-ink hover:bg-ivory-soft"
                  )}
                >
                  <span className="text-[9px] uppercase opacity-80">
                    {format(day, "EEEEE")}
                  </span>
                  <span className="leading-none">{format(day, "d")}</span>
                  <span className="flex h-1.5 items-center gap-0.5">
                    {hasOverdue && <span className="size-1 rounded-full bg-[#9E2A2B]" />}
                    {hasOngoing && <span className="size-1 rounded-full bg-gold" />}
                    {hasCompleted && (
                      <span
                        className={cn(
                          "size-1 rounded-full",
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
      </div>

      {/* Daily Execution Agenda (Shared Desktop + Mobile) */}
      <section
        aria-label="Daily execution agenda"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-forest">
              <Calendar className="size-4" aria-hidden="true" />
              Daily Execution Agenda — {format(selectedDateObj, "EEEE, dd MMM yyyy")}
              {isDateToday(selectedDateObj) && <Badge variant="gold">Today</Badge>}
            </h3>
            <p className="text-xs text-ink-secondary">
              {selectedDayTasks.length} scheduled task
              {selectedDayTasks.length === 1 ? "" : "s"} active on this date. Click a task to inspect or update.
            </p>
          </div>
        </div>

        {selectedDayTasks.length === 0 ? (
          <p className="py-4 text-center text-xs text-ink-secondary">
            No scheduled tasks fall on {format(selectedDateObj, "dd MMM yyyy")}.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {selectedDayTasks.map((task) => renderAgendaTaskCard(task))}
          </div>
        )}
      </section>

      {/* Graceful Unscheduled Tasks Backlog */}
      {unscheduledTasks.length > 0 && (
        <section
          aria-label="Unscheduled tasks"
          className="flex flex-col gap-3 rounded-2xl border border-line bg-ivory-soft/55 p-4"
        >
          <button
            type="button"
            onClick={() => setShowUnscheduled((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <div>
              <h3 className="text-sm font-semibold text-forest">
                Unscheduled Tasks ({unscheduledTasks.length})
              </h3>
              <p className="text-xs text-ink-secondary">
                Tasks missing start dates or deadlines. Open any task to set its schedule.
              </p>
            </div>
            {showUnscheduled ? (
              <ChevronUp className="size-4 text-ink-secondary" />
            ) : (
              <ChevronDown className="size-4 text-ink-secondary" />
            )}
          </button>

          {showUnscheduled && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {unscheduledTasks.map((task) => {
                const progress = getTaskProgressPercent(task);
                const assignees = getTaskAssigneesList(task);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onSelectTask(task)}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-line bg-white p-3 text-left transition-colors hover:border-forest-secondary hover:bg-ivory-soft/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 text-xs font-semibold text-ink">
                        {task.title}
                      </span>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
                      <span className="truncate">
                        {assignees.length > 0
                          ? assignees.map((a) => a.full_name.split(" ")[0]).join(", ")
                          : "Unassigned"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <TaskStatusBadge status={task.status} />
                        <span className="font-medium text-forest">{progress}%</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
