import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  FileBarChart2,
  FolderKanban,
  ListChecks,
  Plus,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { getInitials } from "@/lib/cn";
import { canCreateProjects } from "@/lib/permissions";
import { extractErrorMessage } from "@/lib/errors";
import { formatRelativeTimestamp, formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Avatar, AvatarFallback, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import {
  PriorityBadge,
  ProjectStatusBadge,
  TaskStatusBadge,
} from "@/components/ui/status-badges";

export function OverviewPage() {
  const { activeWorkspace, activeRole, profile } = useAuth();
  const { data, isLoading, error, refetch } = useDashboardSummary();

  if (error) {
    return (
      <Alert variant="error" className="justify-between">
        <div>
          <p className="font-semibold">Could not load workspace overview</p>
          <p className="text-xs opacity-90">
            {extractErrorMessage(error, "Database query failed.")}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  if (isLoading && !data) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-12 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-72 rounded-xl lg:col-span-6" />
          <Skeleton className="h-72 rounded-xl lg:col-span-6" />
        </div>
      </div>
    );
  }

  const metrics = data?.metrics ?? {
    totalProjects: 0,
    activeProjects: 0,
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    overdueTasks: 0,
    underReviewTasks: 0,
    completionRate: 0,
  };

  const kpis = [
    {
      label: "Pending Tasks",
      value: metrics.pendingTasks,
      hint: `${metrics.underReviewTasks} under review`,
      icon: Clock,
      tone: "text-status-progressInk bg-status-progressBg",
    },
    {
      label: "Overdue Tasks",
      value: metrics.overdueTasks,
      hint: "Subset of pending past due",
      icon: AlertTriangle,
      tone: "text-status-overdueInk bg-status-overdueBg",
    },
    {
      label: "Completed Tasks",
      value: metrics.completedTasks,
      hint: `${metrics.completionRate}% of ${metrics.totalTasks} tasks`,
      icon: CheckCircle2,
      tone: "text-status-completedInk bg-status-completedBg",
    },
    {
      label: "Active Projects",
      value: metrics.activeProjects,
      hint: `${metrics.totalProjects} total projects`,
      icon: FolderKanban,
      tone: "text-forest bg-forest-light",
    },
  ];

  const statusDistribution = data?.statusDistribution ?? [];
  const todoCount =
    statusDistribution.find((s) => s.name === "To Do")?.value ?? 0;
  const inProgressCount =
    statusDistribution.find((s) => s.name === "In Progress")?.value ?? 0;

  const attentionTasks = data?.needsAttention ?? data?.needsAttentionToday ?? [];
  const isEmployeeView = activeRole !== "admin";

  return (
    <div className="flex min-w-0 flex-col gap-4 overflow-x-hidden sm:gap-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end sm:gap-4">
        <div className="flex min-w-0 flex-col gap-0.5 sm:gap-1">
          <h1 className="font-display text-2xl text-forest sm:text-3xl">
            Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}
          </h1>
          <p className="text-xs text-ink-secondary sm:text-sm">
            Today&apos;s priorities and team progress for{" "}
            <span className="font-medium text-ink">{activeWorkspace?.name}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/tasks">
              <ListChecks className="size-4" />
              Open Tasks
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/reports">
              <FileBarChart2 className="size-4" />
              Reports
            </Link>
          </Button>
          {activeRole === "admin" && (
            <Button asChild variant="outline" size="sm">
              <Link to="/team?add=1">
                <UserPlus className="size-4" aria-hidden="true" />
                Add Employee
              </Link>
            </Button>
          )}
          {canCreateProjects(activeRole) && (
            <Button asChild size="sm">
              <Link to="/projects?new=1">
                <Plus aria-hidden="true" />
                New project
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip — Compact 2x2 on mobile, 4 columns on desktop */}
      <section aria-label="Workspace key metrics" className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="p-3 sm:p-4">
              <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                <span className="text-[11px] font-medium leading-tight text-ink-secondary sm:text-xs">
                  {kpi.label}
                </span>
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg sm:size-8 ${kpi.tone}`}
                >
                  <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1.5 font-display text-2xl leading-none text-forest sm:mt-2 sm:text-3xl">
                {kpi.value}
              </p>
              <p className="mt-1 truncate text-[11px] text-ink-secondary sm:mt-0.5 sm:text-xs">
                {kpi.hint}
              </p>
            </Card>
          );
        })}
      </section>

      {/* Task Status Counts Breakdown (Real DB Counts) */}
      <section aria-label="Task status breakdown" className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          {
            label: "To Do",
            count: todoCount,
            icon: Circle,
            badgeClass: "bg-status-todoBg text-status-todoInk",
          },
          {
            label: "In Progress",
            count: inProgressCount,
            icon: Clock,
            badgeClass: "bg-status-progressBg text-status-progressInk",
          },
          {
            label: "Under Review",
            count: metrics.underReviewTasks,
            icon: Eye,
            badgeClass: "bg-status-reviewBg text-status-reviewInk",
          },
          {
            label: "Completed",
            count: metrics.completedTasks,
            icon: CheckCircle2,
            badgeClass: "bg-status-completedBg text-status-completedInk",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-xl border border-line bg-white px-3 py-2 shadow-card sm:px-4 sm:py-3"
            >
              <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-lg sm:size-7 ${item.badgeClass}`}>
                  <Icon className="size-3 sm:size-3.5" aria-hidden="true" />
                </span>
                <span className="truncate text-[11px] font-medium text-ink sm:text-xs">
                  {item.label}
                </span>
              </div>
              <span className="font-display text-lg text-forest sm:text-xl">{item.count}</span>
            </div>
          );
        })}
      </section>

      {/* Main Dashboard Cards:
          - Desktop (lg+): Row 1 [Needs Attention | Assigned to Me], Row 2 [Team Tasks | Project Progress]
          - Mobile (<lg) for employees: Assigned to Me first right below KPIs, followed by Needs Attention, Team Tasks, Project Progress */}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Needs Attention */}
        <Card
          className={`min-w-0 lg:order-1 lg:col-span-6 ${
            isEmployeeView ? "order-2" : "order-1"
          }`}
        >
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 shrink-0 text-forest" aria-hidden="true" />
                Needs Attention
              </CardTitle>
              <CardDescription>
                Urgent, overdue, or due within the next 48 hours.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/tasks?filter=attention">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {attentionTasks.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="size-5" />}
                title="No tasks need attention"
                description="Urgent, overdue, and upcoming 48-hour deadlines appear here automatically."
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {attentionTasks.map((task) => {
                  const overdue = isTaskOverdue(task.due_date, task.status);
                  const assignees = task.assignees ?? [];
                  const assigneeNames = assignees
                    .map((a) => a.full_name.split(" ")[0])
                    .join(", ");

                  return (
                    <li key={task.id} className="min-w-0">
                      <Link
                        to={`/tasks?task=${task.id}`}
                        className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-white p-3 transition-colors hover:bg-ivory-soft/60 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {task.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
                            <span className="truncate">
                              {task.project?.name ?? "Standalone task"}
                            </span>
                            <span aria-hidden="true">•</span>
                            <span
                              className={
                                overdue
                                  ? "font-semibold text-status-overdueInk"
                                  : ""
                              }
                            >
                              {task.due_date
                                ? `${overdue ? "Overdue · " : "Due "}${formatShortDate(task.due_date)}`
                                : "No deadline"}
                            </span>
                            <span aria-hidden="true">•</span>
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              {assignees.length > 0 && (
                                <span className="flex -space-x-1">
                                  {assignees.slice(0, 3).map((a) => (
                                    <Avatar key={a.id} className="size-4 ring-1 ring-white">
                                      <AvatarFallback className="text-[8px]">
                                        {getInitials(a.full_name)}
                                      </AvatarFallback>
                                    </Avatar>
                                  ))}
                                </span>
                              )}
                              <span className="truncate">
                                {assigneeNames || "Unassigned"}
                              </span>
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={task.priority} />
                          <TaskStatusBadge status={task.status} isOverdue={overdue} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Assigned to Me */}
        <Card
          className={`min-w-0 lg:order-2 lg:col-span-6 ${
            isEmployeeView ? "order-1" : "order-2"
          }`}
        >
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2">
                <ListChecks className="size-4 shrink-0 text-forest" aria-hidden="true" />
                Assigned to Me
              </CardTitle>
              <CardDescription>
                Personal and shared tasks assigned to your account.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/my-tasks">All mine</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!data?.myAssignedTasks.length ? (
              <EmptyState
                icon={<ListChecks className="size-5" />}
                title="No open tasks assigned to you"
                description="Tasks assigned directly or shared with you appear here."
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {data.myAssignedTasks.map((task) => {
                  const overdue = isTaskOverdue(task.due_date, task.status);
                  return (
                    <li key={task.id} className="min-w-0">
                      <Link
                        to={`/tasks?task=${task.id}`}
                        className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-ivory-soft/40 p-3 text-sm hover:bg-ivory-soft sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">{task.title}</p>
                          <p className="truncate text-xs text-ink-secondary">
                            {task.project?.name ?? "Standalone task"} •{" "}
                            {task.due_date
                              ? `Due ${formatShortDate(task.due_date)}`
                              : "No deadline"}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={task.priority} />
                          <TaskStatusBadge status={task.status} isOverdue={overdue} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Team Active Work + Project Progress */}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-6">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4 shrink-0 text-forest" aria-hidden="true" />
                Team Tasks
              </CardTitle>
              <CardDescription>
                Shared To Do, In Progress, and Under Review tasks across the workspace.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/tasks">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!data?.teamRecentTasks.length ? (
              <EmptyState
                icon={<Users className="size-5" />}
                title="No pending team tasks"
                description="Shared To Do, In Progress, and Under Review tasks appear here."
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {data.teamRecentTasks.map((task) => {
                  const overdue = isTaskOverdue(task.due_date, task.status);
                  const names = (task.assignees ?? [])
                    .map((a) => a.full_name.split(" ")[0])
                    .join(", ");
                  return (
                    <li key={task.id} className="min-w-0">
                      <Link
                        to={`/tasks?task=${task.id}`}
                        className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-white p-3 transition-colors hover:bg-ivory-soft/50 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {task.title}
                          </p>
                          <p className="truncate text-xs text-ink-secondary">
                            {names || "Unassigned"} ·{" "}
                            {task.project?.name ?? "Workspace task"}
                            {task.due_date ? ` · Due ${formatShortDate(task.due_date)}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={task.priority} />
                          <TaskStatusBadge status={task.status} isOverdue={overdue} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-6">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div className="min-w-0">
              <CardTitle>Project Progress</CardTitle>
              <CardDescription>
                Completion rates and overdue counts across projects.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to="/projects">All projects</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!data?.projectProgress.length ? (
              <EmptyState
                icon={<FolderKanban className="size-5" />}
                title="No projects yet"
                description="Create your first project to begin tracking milestones."
              />
            ) : (
              <ul className="flex flex-col gap-3">
                {data.projectProgress.slice(0, 5).map((proj) => (
                  <li
                    key={proj.id}
                    className="rounded-xl border border-line bg-ivory-soft/45 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        to={`/projects/${proj.id}`}
                        className="text-sm font-medium text-forest hover:underline"
                      >
                        {proj.name}
                      </Link>
                      <div className="flex items-center gap-2">
                        <ProjectStatusBadge status={proj.status} />
                        <span className="text-xs font-semibold text-forest">
                          {proj.progressPercent}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full rounded-full bg-forest"
                        style={{ width: `${proj.progressPercent}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-ink-secondary">
                      <span>
                        {proj.completedTasks} / {proj.totalTasks} tasks completed
                      </span>
                      <span>
                        {proj.overdueTasks > 0
                          ? `${proj.overdueTasks} overdue`
                          : proj.end_date
                            ? `Due ${formatShortDate(proj.end_date)}`
                            : "No target date"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Workspace Activity */}
      <Card className="min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="size-4 text-forest" aria-hidden="true" />
            Recent Workspace Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!data?.recentActivity.length ? (
            <p className="text-xs text-ink-secondary">No activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.recentActivity.slice(0, 6).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="size-2 shrink-0 rounded-full bg-gold" />
                    <span className="font-medium text-ink">
                      {item.actor?.full_name ?? "Workspace Member"}
                    </span>
                    <span className="text-ink-secondary">
                      {item.action.replace(/_/g, " ")}
                    </span>
                    {typeof item.metadata?.name === "string" && (
                      <span className="font-medium text-forest">
                        &ldquo;{item.metadata.name}&rdquo;
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-ink-secondary">
                    {formatRelativeTimestamp(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
