import * as React from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Copy,
  Eye,
  KanbanSquare,
  List,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import {
  useCreateTask,
  useDeleteTask,
  useDuplicateTask,
  useTaskApprovalActions,
  useTaskCollaborationActions,
  useTasks,
  useUpdateTask,
} from "@/hooks/useTasks";
import {
  canContribute,
  canManageProject,
  isTaskAssignedToUser,
  isTaskNeedsAttention,
  sortAttentionTasks,
} from "@/lib/permissions";
import { cn, getInitials } from "@/lib/cn";
import {
  formatShortDate,
  isDueWithinDays,
  isTaskOverdue,
} from "@/lib/date-formatting";
import type { TaskFormValues } from "@/lib/validators/task";
import type { Task, TaskPriority, TaskStatus } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, Alert, Skeleton } from "@/components/ui/feedback";
import { PriorityBadge } from "@/components/ui/status-badges";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";

interface TasksWorkspaceProps {
  fixedProjectId?: string;
  initialScope?: "all" | "mine";
  initialView?: "list" | "kanban";
}

const STATUS_TABS: Array<{ id: "all" | TaskStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "under_review", label: "Under Review" },
  { id: "completed", label: "Completed" },
];

export function TasksWorkspace({
  fixedProjectId,
  initialScope = "all",
  initialView = "list",
}: TasksWorkspaceProps) {
  const { user, activeRole } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: tasks = [], isLoading, error, refetch } = useTasks(fixedProjectId);
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const duplicateTask = useDuplicateTask();
  const deleteTask = useDeleteTask();
  const { submitForReview } = useTaskApprovalActions();
  const { sendReminder, toggleWatch } = useTaskCollaborationActions();

  const [scope, setScope] = React.useState<"all" | "mine">(initialScope);
  const [viewMode, setViewMode] = React.useState<"list" | "kanban">(initialView);
  const [statusTab, setStatusTab] = React.useState<"all" | TaskStatus>("all");
  const [search, setSearch] = React.useState("");
  const [projectFilter, setProjectFilter] = React.useState<string>("all");
  const [memberFilter, setMemberFilter] = React.useState<string>(
    () => searchParams.get("member") ?? "all"
  );
  const [priorityFilter, setPriorityFilter] = React.useState<"all" | TaskPriority>("all");
  const [dueFilter, setDueFilter] = React.useState<"all" | "today" | "week" | "no_date">("all");
  const [onlyOverdue, setOnlyOverdue] = React.useState(false);
  const [onlyAttention, setOnlyAttention] = React.useState(
    () => searchParams.get("filter") === "attention"
  );
  const [onlyRecurring, setOnlyRecurring] = React.useState(false);

  const [quickTitle, setQuickTitle] = React.useState("");
  const [quickCreating, setQuickCreating] = React.useState(false);

  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(
    () => searchParams.get("task")
  );
  const [formOpen, setFormOpen] = React.useState(false);
  const [defaultStatusForNew, setDefaultStatusForNew] =
    React.useState<TaskStatus>("todo");
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [openMenuTaskId, setOpenMenuTaskId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Task | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [draftProjectFilter, setDraftProjectFilter] = React.useState(projectFilter);
  const [draftMemberFilter, setDraftMemberFilter] = React.useState(memberFilter);
  const [draftPriorityFilter, setDraftPriorityFilter] = React.useState(priorityFilter);
  const [draftDueFilter, setDraftDueFilter] = React.useState(dueFilter);
  const [draftOnlyAttention, setDraftOnlyAttention] = React.useState(onlyAttention);
  const [draftOnlyOverdue, setDraftOnlyOverdue] = React.useState(onlyOverdue);
  const [draftOnlyRecurring, setDraftOnlyRecurring] = React.useState(onlyRecurring);

  React.useEffect(() => {
    const taskParam = searchParams.get("task");
    if (taskParam) {
      setSelectedTaskId(taskParam);
    }
    const memberParam = searchParams.get("member");
    if (memberParam) {
      setMemberFilter(memberParam);
    }
    setOnlyAttention(searchParams.get("filter") === "attention");
  }, [searchParams]);

  React.useEffect(() => {
    setScope(initialScope);
  }, [initialScope]);

  React.useEffect(() => {
    setViewMode(initialView);
  }, [initialView]);

  React.useEffect(() => {
    if (!openMenuTaskId) return;
    const handleClickOutside = () => setOpenMenuTaskId(null);
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, [openMenuTaskId]);

  const canContrib = canContribute(activeRole);
  const canManage = canManageProject(activeRole, null, user?.id);

  // Tasks matching non-status filters (used to compute accurate live counts per status tab)
  const baseFilteredTasks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStr = new Date().toISOString().slice(0, 10);

    const matched = tasks
      .filter((t) => (scope === "mine" ? isTaskAssignedToUser(t, user?.id) : true))
      .filter((t) => {
        if (fixedProjectId) return t.project_id === fixedProjectId;
        if (projectFilter === "standalone") return !t.project_id;
        if (projectFilter !== "all") return t.project_id === projectFilter;
        return true;
      })
      .filter((t) => {
        if (memberFilter === "unassigned") {
          return (t.assignees?.length ?? 0) === 0 && !t.assignee_id;
        }
        if (memberFilter !== "all") {
          return isTaskAssignedToUser(t, memberFilter);
        }
        return true;
      })
      .filter((t) => (priorityFilter === "all" ? true : t.priority === priorityFilter))
      .filter((t) => {
        if (dueFilter === "today") return t.due_date === todayStr;
        if (dueFilter === "week") return isDueWithinDays(t.due_date, t.status, 7);
        if (dueFilter === "no_date") return !t.due_date;
        return true;
      })
      .filter((t) => (onlyOverdue ? isTaskOverdue(t.due_date, t.status) : true))
      .filter((t) => (onlyAttention ? isTaskNeedsAttention(t) : true))
      .filter((t) => (onlyRecurring ? Boolean(t.recurrence_rule) : true))
      .filter((t) => {
        if (!q) return true;
        const assigneeNames = (t.assignees ?? [])
          .map((a) => a.full_name.toLowerCase())
          .join(" ");
        return (
          t.title.toLowerCase().includes(q) ||
          (t.project?.name ?? "").toLowerCase().includes(q) ||
          t.labels.some((l) => l.toLowerCase().includes(q)) ||
          assigneeNames.includes(q)
        );
      });

    return onlyAttention ? sortAttentionTasks(matched) : matched;
  }, [
    tasks,
    scope,
    user?.id,
    fixedProjectId,
    projectFilter,
    memberFilter,
    priorityFilter,
    dueFilter,
    onlyOverdue,
    onlyAttention,
    onlyRecurring,
    search,
  ]);

  const statusCounts = React.useMemo(() => {
    const counts: Record<"all" | TaskStatus, number> = {
      all: baseFilteredTasks.length,
      todo: 0,
      in_progress: 0,
      under_review: 0,
      completed: 0,
    };
    for (const t of baseFilteredTasks) {
      counts[t.status] += 1;
    }
    return counts;
  }, [baseFilteredTasks]);

  const visibleTasks = React.useMemo(() => {
    if (viewMode === "kanban" || statusTab === "all") {
      return baseFilteredTasks;
    }
    return baseFilteredTasks.filter((t) => t.status === statusTab);
  }, [baseFilteredTasks, viewMode, statusTab]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  const handleOpenTask = (task: Task) => {
    setSelectedTaskId(task.id);
  };

  const handleCloseDrawer = () => {
    setSelectedTaskId(null);
    if (searchParams.has("task")) {
      const next = new URLSearchParams(searchParams);
      next.delete("task");
      setSearchParams(next, { replace: true });
    }
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (title.length < 2 || !canContrib) return;

    setQuickCreating(true);
    try {
      await createTask.mutateAsync({
        project_id: fixedProjectId ?? null,
        title,
        description: "",
        status: statusTab !== "all" ? statusTab : "todo",
        priority: "medium",
        start_date: null,
        due_date: null,
        assignee_id: scope === "mine" && user ? user.id : null,
        assignee_ids: scope === "mine" && user ? [user.id] : [],
        reviewer_id: null,
        progress_percent: 0,
        labelsText: "",
        requires_approval: false,
        is_personal: false,
        recurrence_rule: null,
        personal_notes: "",
      });
      setQuickTitle("");
      toast({
        title: fixedProjectId ? "Project task added" : "Quick task added",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not add task",
        description: extractErrorMessage(err, "Check organization permissions."),
        variant: "error",
      });
    } finally {
      setQuickCreating(false);
    }
  };

  const handleFormSubmit = async (values: TaskFormValues) => {
    try {
      if (editingTask) {
        const labels = values.labelsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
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
            labels,
            requires_approval: values.requires_approval,
            is_personal: values.is_personal,
            recurrence_rule: values.recurrence_rule ?? null,
          },
        });
        toast({ title: "Task updated", variant: "success" });
      } else {
        await createTask.mutateAsync({
          ...values,
          project_id: fixedProjectId ?? values.project_id ?? null,
        });
        toast({ title: "Task created", variant: "success" });
      }
      setFormOpen(false);
      setEditingTask(null);
    } catch (err) {
      toast({
        title: "Could not save task",
        description: extractErrorMessage(err, "Check permissions or dates."),
        variant: "error",
      });
    }
  };

  const handleStatusChange = async (task: Task, nextStatus: TaskStatus) => {
    try {
      if (nextStatus === "under_review" && !canManage) {
        await submitForReview.mutateAsync({ taskId: task.id });
      } else {
        await updateTask.mutateAsync({
          taskId: task.id,
          updates: { status: nextStatus },
        });
      }
      toast({ title: "Status updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Status update blocked",
        description: extractErrorMessage(
          err,
          "This task requires reviewer approval before completion."
        ),
        variant: "error",
      });
    }
  };

  const handleQuickRemind = async (task: Task) => {
    const assignees =
      task.assignees && task.assignees.length > 0
        ? task.assignees
        : task.assignee
          ? [task.assignee]
          : [];
    const target =
      assignees.find((a) => a.id !== user?.id) ?? assignees[0];

    if (!target) {
      handleOpenTask(task);
      toast({
        title: "No assignee to remind",
        description: "Assign a team member first, or choose one in the drawer.",
        variant: "info",
      });
      return;
    }

    try {
      await sendReminder.mutateAsync({
        taskId: task.id,
        recipientId: target.id,
      });
      toast({
        title: `Reminder sent to ${target.full_name}`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Reminder paused",
        description: extractErrorMessage(err, "Cooldown active."),
        variant: "error",
      });
    }
  };

  const toggleAttentionFilter = () => {
    const nextValue = !onlyAttention;
    setOnlyAttention(nextValue);
    const next = new URLSearchParams(searchParams);
    if (nextValue) {
      next.set("filter", "attention");
    } else {
      next.delete("filter");
    }
    setSearchParams(next, { replace: true });
  };

  const clearAllFilters = () => {
    setScope("all");
    setStatusTab("all");
    setSearch("");
    setProjectFilter("all");
    setMemberFilter("all");
    setPriorityFilter("all");
    setDueFilter("all");
    setOnlyOverdue(false);
    setOnlyAttention(false);
    setOnlyRecurring(false);
    if (searchParams.has("filter") || searchParams.has("member")) {
      const next = new URLSearchParams(searchParams);
      next.delete("filter");
      next.delete("member");
      setSearchParams(next, { replace: true });
    }
  };

  const activeMobileFilterCount =
    (!fixedProjectId && projectFilter !== "all" ? 1 : 0) +
    (memberFilter !== "all" ? 1 : 0) +
    (priorityFilter !== "all" ? 1 : 0) +
    (dueFilter !== "all" ? 1 : 0) +
    (onlyAttention ? 1 : 0) +
    (onlyOverdue ? 1 : 0) +
    (onlyRecurring ? 1 : 0);

  const openMobileFilters = () => {
    setDraftProjectFilter(projectFilter);
    setDraftMemberFilter(memberFilter);
    setDraftPriorityFilter(priorityFilter);
    setDraftDueFilter(dueFilter);
    setDraftOnlyAttention(onlyAttention);
    setDraftOnlyOverdue(onlyOverdue);
    setDraftOnlyRecurring(onlyRecurring);
    setMobileFiltersOpen((v) => !v);
  };

  const applyMobileFilters = () => {
    setProjectFilter(draftProjectFilter);
    setMemberFilter(draftMemberFilter);
    setPriorityFilter(draftPriorityFilter);
    setDueFilter(draftDueFilter);
    setOnlyAttention(draftOnlyAttention);
    setOnlyOverdue(draftOnlyOverdue);
    setOnlyRecurring(draftOnlyRecurring);
    const next = new URLSearchParams(searchParams);
    if (draftOnlyAttention) next.set("filter", "attention");
    else next.delete("filter");
    if (draftMemberFilter !== "all") next.set("member", draftMemberFilter);
    else next.delete("member");
    setSearchParams(next, { replace: true });
    setMobileFiltersOpen(false);
  };

  const clearMobileDraftFilters = () => {
    setDraftProjectFilter("all");
    setDraftMemberFilter("all");
    setDraftPriorityFilter("all");
    setDraftDueFilter("all");
    setDraftOnlyAttention(false);
    setDraftOnlyOverdue(false);
    setDraftOnlyRecurring(false);
    clearAllFilters();
    setMobileFiltersOpen(false);
  };

  const hasActiveFilters =
    scope !== "all" ||
    statusTab !== "all" ||
    search.trim() !== "" ||
    (!fixedProjectId && projectFilter !== "all") ||
    memberFilter !== "all" ||
    priorityFilter !== "all" ||
    dueFilter !== "all" ||
    onlyOverdue ||
    onlyAttention ||
    onlyRecurring;

  return (
    <div className="flex flex-col gap-4">
      {/* Scope + Quick Add + View Mode Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-3.5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* All Tasks vs My Tasks segmented switch */}
          <div className="inline-flex rounded-xl border border-line bg-ivory-soft p-0.5">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                scope === "all"
                  ? "bg-forest text-white shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              )}
            >
              All Tasks
            </button>
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                scope === "mine"
                  ? "bg-forest text-white shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              )}
            >
              My Tasks
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* List / Kanban switcher */}
            <div
              className="inline-flex rounded-xl border border-line bg-ivory-soft p-0.5"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "list"
                    ? "bg-white text-forest shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                )}
              >
                <List className="size-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                aria-pressed={viewMode === "kanban"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  viewMode === "kanban"
                    ? "bg-white text-forest shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                )}
              >
                <KanbanSquare className="size-3.5" />
                Kanban
              </button>
            </div>

            {canContrib && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingTask(null);
                  setDefaultStatusForNew(statusTab !== "all" ? statusTab : "todo");
                  setFormOpen(true);
                }}
              >
                <Plus className="size-4" />
                New Task
              </Button>
            )}
          </div>
        </div>

        {/* Title-only Quick Create Bar */}
        {canContrib && (
          <form onSubmit={handleQuickAddSubmit} className="flex gap-2">
            <Input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                fixedProjectId
                  ? "Quick add task to this project — enter a title..."
                  : "Quick add everyday to-do (optional project & assignees)..."
              }
              aria-label="Quick add task title"
              className="h-9 bg-ivory-soft/40 text-sm"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={quickCreating || quickTitle.trim().length < 2}
            >
              <Plus className="size-3.5" />
              {quickCreating ? "Adding..." : "Quick Add"}
            </Button>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col gap-2.5 border-t border-line pt-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-secondary" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks, projects, teammates..."
                aria-label="Search tasks"
                className="h-9 pl-8 text-xs md:h-8"
              />
            </div>

            <Button
              type="button"
              variant={mobileFiltersOpen || activeMobileFilterCount > 0 ? "secondary" : "outline"}
              size="sm"
              onClick={openMobileFilters}
              aria-expanded={mobileFiltersOpen}
              className="h-9 shrink-0 gap-1.5 md:hidden"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Filter</span>
              {activeMobileFilterCount > 0 && (
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-forest text-[10px] font-bold text-ivory">
                  {activeMobileFilterCount}
                </span>
              )}
            </Button>
          </div>

          {/* Mobile Collapsible Filter Panel */}
          {mobileFiltersOpen && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-ivory-soft/50 p-3 md:hidden">
              <div className="grid gap-2">
                {!fixedProjectId && (
                  <select
                    aria-label="Mobile filter by project"
                    value={draftProjectFilter}
                    onChange={(e) => setDraftProjectFilter(e.target.value)}
                    className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                  >
                    <option value="all">All Projects</option>
                    <option value="standalone">Standalone Tasks</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Mobile filter by team member"
                  value={draftMemberFilter}
                  onChange={(e) => setDraftMemberFilter(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                >
                  <option value="all">All Members</option>
                  <option value="unassigned">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.profile?.full_name ?? m.profile?.email ?? "Member"}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Mobile filter by priority"
                    value={draftPriorityFilter}
                    onChange={(e) =>
                      setDraftPriorityFilter(e.target.value as "all" | TaskPriority)
                    }
                    className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                  >
                    <option value="all">All Priorities</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>

                  <select
                    aria-label="Mobile filter by due date"
                    value={draftDueFilter}
                    onChange={(e) =>
                      setDraftDueFilter(
                        e.target.value as "all" | "today" | "week" | "no_date"
                      )
                    }
                    className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                  >
                    <option value="all">Any Due Date</option>
                    <option value="today">Due Today</option>
                    <option value="week">Due Next 7 Days</option>
                    <option value="no_date">No Deadline</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setDraftOnlyAttention((v) => !v)}
                    aria-pressed={draftOnlyAttention}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      draftOnlyAttention
                        ? "border-gold bg-gold/25 text-forest"
                        : "border-line bg-white text-ink-secondary"
                    )}
                  >
                    <CalendarClock className="size-3" />
                    Needs Attention
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftOnlyOverdue((v) => !v)}
                    aria-pressed={draftOnlyOverdue}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      draftOnlyOverdue
                        ? "border-status-overdueInk bg-status-overdueBg text-status-overdueInk"
                        : "border-line bg-white text-ink-secondary"
                    )}
                  >
                    <AlertTriangle className="size-3" />
                    Overdue
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftOnlyRecurring((v) => !v)}
                    aria-pressed={draftOnlyRecurring}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      draftOnlyRecurring
                        ? "border-forest bg-forest text-white"
                        : "border-line bg-white text-ink-secondary"
                    )}
                  >
                    <Repeat className="size-3" />
                    Recurring
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearMobileDraftFilters}
                >
                  Clear Filters
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={applyMobileFilters}
                >
                  Apply
                </Button>
              </div>
            </div>
          )}

          {/* Desktop/Tablet Inline Filters */}
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            {!fixedProjectId && (
              <select
                aria-label="Filter by project"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
              >
                <option value="all">All Projects</option>
                <option value="standalone">Standalone Tasks</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by team member"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
            >
              <option value="all">All Members</option>
              <option value="unassigned">Unassigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profile?.full_name ?? m.profile?.email ?? "Member"}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as "all" | TaskPriority)
              }
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <select
              aria-label="Filter by due date"
              value={dueFilter}
              onChange={(e) =>
                setDueFilter(
                  e.target.value as "all" | "today" | "week" | "no_date"
                )
              }
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
            >
              <option value="all">Any Due Date</option>
              <option value="today">Due Today</option>
              <option value="week">Due Next 7 Days</option>
              <option value="no_date">No Deadline</option>
            </select>

            <button
              type="button"
              onClick={toggleAttentionFilter}
              aria-pressed={onlyAttention}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                onlyAttention
                  ? "border-gold bg-gold/25 text-forest"
                  : "border-line bg-white text-ink-secondary hover:text-ink"
              )}
            >
              <CalendarClock className="size-3" />
              Needs Attention
            </button>

            <button
              type="button"
              onClick={() => setOnlyOverdue((v) => !v)}
              aria-pressed={onlyOverdue}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                onlyOverdue
                  ? "border-status-overdueInk bg-status-overdueBg text-status-overdueInk"
                  : "border-line bg-white text-ink-secondary hover:text-ink"
              )}
            >
              <AlertTriangle className="size-3" />
              Overdue
            </button>

            <button
              type="button"
              onClick={() => setOnlyRecurring((v) => !v)}
              aria-pressed={onlyRecurring}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                onlyRecurring
                  ? "border-forest bg-forest text-white"
                  : "border-line bg-white text-ink-secondary hover:text-ink"
              )}
            >
              <Repeat className="size-3" />
              Recurring
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-forest-secondary hover:underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Status Tabs with Live Counts (in List view) */}
      {viewMode === "list" && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Filter tasks by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-forest bg-forest text-white"
                    : "border-line bg-white text-ink-secondary hover:border-forest-secondary hover:text-ink"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-ivory-soft text-ink-secondary"
                  )}
                >
                  {statusCounts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <Alert variant="error" title="Could not load tasks">
          {extractErrorMessage(error, "Database error")}{" "}
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline"
          >
            Retry
          </button>
        </Alert>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-xl" />
          <Skeleton className="h-14 rounded-xl" />
          <Skeleton className="h-14 rounded-xl" />
        </div>
      ) : viewMode === "kanban" ? (
        <KanbanBoard
          tasks={visibleTasks}
          canEdit={canContrib}
          canCreate={canContrib}
          onSelectTask={handleOpenTask}
          onStatusChange={handleStatusChange}
          onRemindTask={(t) => void handleQuickRemind(t)}
          onQuickAdd={(status) => {
            setEditingTask(null);
            setDefaultStatusForNew(status);
            setFormOpen(true);
          }}
        />
      ) : visibleTasks.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="size-6" />}
          title="No tasks match these filters"
          description="Use the quick add bar above to create a task in seconds, or clear active filters."
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={clearAllFilters}>
                Clear filters
              </Button>
            ) : canContrib ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingTask(null);
                  setFormOpen(true);
                }}
              >
                Create task
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-visible rounded-2xl border border-line bg-white shadow-card">
          <div className="hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1.2fr)_140px_100px_115px_138px_72px] items-center gap-3 border-b border-line bg-ivory-soft/50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-secondary lg:grid">
            <span>Task</span>
            <span>Project</span>
            <span>Assignees</span>
            <span>Priority</span>
            <span>Deadline</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>

          <ul className="divide-y divide-line">
            {visibleTasks.map((task) => {
              const overdue = isTaskOverdue(task.due_date, task.status);
              const assignees =
                task.assignees && task.assignees.length > 0
                  ? task.assignees
                  : task.assignee
                    ? [task.assignee]
                    : [];
              const isWatching = Boolean(
                user && task.watcher_ids?.includes(user.id)
              );

              return (
                <li
                  key={task.id}
                  className="grid grid-cols-1 gap-2 px-4 py-2.5 transition-colors hover:bg-ivory-soft/35 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.2fr)_140px_100px_115px_138px_72px] lg:items-center lg:gap-3"
                >
                  {/* Title + micro badges */}
                  <div className="flex min-w-0 items-center gap-2.5">
                    {canContrib ? (
                      <button
                        type="button"
                        aria-label={
                          task.status === "completed"
                            ? `Reopen ${task.title}`
                            : `Complete ${task.title}`
                        }
                        onClick={() =>
                          void handleStatusChange(
                            task,
                            task.status === "completed"
                              ? "in_progress"
                              : task.requires_approval && !canManage
                                ? "under_review"
                                : "completed"
                          )
                        }
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          task.status === "completed"
                            ? "border-forest bg-forest text-white"
                            : "border-line text-transparent hover:border-forest-secondary hover:text-forest-secondary"
                        )}
                      >
                        <CheckCircle2 className="size-3.5" />
                      </button>
                    ) : (
                      <span className="size-2 shrink-0 rounded-full bg-ink-secondary/40" />
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenTask(task)}
                      className="min-w-0 flex-1 text-left focus:outline-none focus-visible:underline"
                    >
                      <span
                        className={cn(
                          "block truncate text-sm font-medium",
                          task.status === "completed"
                            ? "text-ink-secondary line-through"
                            : "text-ink hover:text-forest"
                        )}
                      >
                        {task.title}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {task.recurrence_rule && (
                        <span
                          title={`Repeats ${task.recurrence_rule}`}
                          className="rounded bg-ivory-soft p-1 text-forest"
                        >
                          <Repeat className="size-3" />
                        </span>
                      )}
                      {task.is_personal && (
                        <span
                          title="Personal private task"
                          className="rounded bg-ivory-soft p-1 text-ink-secondary"
                        >
                          <Lock className="size-3" />
                        </span>
                      )}
                      {task.requires_approval && (
                        <span
                          title="Requires reviewer approval"
                          className="rounded bg-status-reviewBg p-1 text-status-reviewInk"
                        >
                          <ShieldCheck className="size-3" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Project */}
                  <div className="min-w-0 text-xs text-ink-secondary">
                    <span className="truncate block">
                      {task.project?.name ?? "Standalone"}
                    </span>
                  </div>

                  {/* Assignees avatar stack */}
                  <div className="flex items-center gap-1.5">
                    {assignees.length === 0 ? (
                      <span className="text-xs text-ink-secondary">Unassigned</span>
                    ) : (
                      <>
                        <div className="flex -space-x-1.5">
                          {assignees.slice(0, 3).map((person) => (
                            <Avatar
                              key={person.id}
                              className="size-6 ring-2 ring-white"
                            >
                              <AvatarFallback className="text-[10px]">
                                {getInitials(person.full_name)}
                              </AvatarFallback>
                            </Avatar>
                          ))}
                          {assignees.length > 3 && (
                            <span className="inline-flex size-6 items-center justify-center rounded-full bg-ivory-soft text-[10px] font-semibold text-forest ring-2 ring-white">
                              +{assignees.length - 3}
                            </span>
                          )}
                        </div>
                        <span className="truncate text-xs text-ink-secondary lg:hidden xl:inline">
                          {assignees.length === 1
                            ? assignees[0].full_name.split(" ")[0]
                            : `${assignees.length} shared`}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Priority */}
                  <div>
                    <PriorityBadge priority={task.priority} />
                  </div>

                  {/* Deadline */}
                  <div
                    className={cn(
                      "flex items-center gap-1 text-xs",
                      overdue
                        ? "font-semibold text-status-overdueInk"
                        : "text-ink-secondary"
                    )}
                  >
                    {overdue ? (
                      <AlertTriangle className="size-3.5 shrink-0" />
                    ) : (
                      <Calendar className="size-3.5 shrink-0" />
                    )}
                    <span>
                      {task.due_date ? formatShortDate(task.due_date) : "No date"}
                    </span>
                  </div>

                  {/* Inline Status Dropdown */}
                  <div>
                    {canContrib ? (
                      <select
                        aria-label={`Status for ${task.title}`}
                        value={task.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            task,
                            e.target.value as TaskStatus
                          )
                        }
                        className="w-full rounded-lg border border-line bg-ivory-soft/50 px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-forest-secondary"
                      >
                        <option value="todo">To Do</option>
                        <option value="in_progress">In Progress</option>
                        <option value="under_review">Under Review</option>
                        <option value="completed">Completed</option>
                      </select>
                    ) : (
                      <span className="text-xs capitalize text-ink-secondary">
                        {task.status.replace("_", " ")}
                      </span>
                    )}
                  </div>

                  {/* Reminder + More Menu */}
                  <div className="relative flex items-center justify-end gap-1">
                    {canContrib && task.status !== "completed" && (
                      <button
                        type="button"
                        title="Remind assigned teammate"
                        aria-label={`Remind assignee for ${task.title}`}
                        onClick={() => void handleQuickRemind(task)}
                        className="rounded-lg p-1.5 text-ink-secondary hover:bg-ivory-soft hover:text-forest"
                      >
                        <Bell className="size-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label={`More actions for ${task.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuTaskId((curr) =>
                          curr === task.id ? null : task.id
                        );
                      }}
                      className="rounded-lg p-1.5 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>

                    {openMenuTaskId === task.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-line bg-white py-1 shadow-elevated"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuTaskId(null);
                            handleOpenTask(task);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink hover:bg-ivory-soft"
                        >
                          <Eye className="size-3.5" />
                          Open details
                        </button>
                        {canContrib && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuTaskId(null);
                              setEditingTask(task);
                              setFormOpen(true);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink hover:bg-ivory-soft"
                          >
                            <Pencil className="size-3.5" />
                            Edit task
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuTaskId(null);
                            void toggleWatch.mutateAsync({
                              taskId: task.id,
                              watching: isWatching,
                            });
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink hover:bg-ivory-soft"
                        >
                          <Bell className="size-3.5" />
                          {isWatching ? "Stop watching" : "Watch task"}
                        </button>
                        {(canManage || (user && task.created_by === user.id)) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuTaskId(null);
                                void duplicateTask.mutateAsync(task).then(() => {
                                  toast({ title: "Task duplicated", variant: "success" });
                                });
                              }}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink hover:bg-ivory-soft"
                            >
                              <Copy className="size-3.5" />
                              Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuTaskId(null);
                                setDeleteTarget(task);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-status-overdueInk hover:bg-status-overdueBg/40"
                            >
                              <Trash2 className="size-3.5" />
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <TaskFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingTask(null);
        }}
        projects={projects}
        members={members}
        defaultProjectId={fixedProjectId ?? null}
        defaultStatus={defaultStatusForNew}
        initialTask={editingTask}
        isSubmitting={createTask.isPending || updateTask.isPending}
        onSubmit={handleFormSubmit}
      />

      <TaskDetailDrawer
        task={selectedTask}
        onClose={handleCloseDrawer}
        onEditTask={(t) => {
          setEditingTask(t);
          setFormOpen(true);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete task?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}"?`
            : ""
        }
        confirmLabel="Delete task"
        destructive
        isLoading={deleteTask.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteTask.mutateAsync({
              id: deleteTarget.id,
              project_id: deleteTarget.project_id,
              created_by: deleteTarget.created_by,
            });
            toast({ title: "Task deleted", variant: "success" });
            setDeleteTarget(null);
          } catch (err) {
            toast({
              title: "Delete failed",
              description: extractErrorMessage(err, "Permission error."),
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
