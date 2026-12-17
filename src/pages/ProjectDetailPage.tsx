import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import {
  Activity,
  Archive,
  ArrowLeft,
  Calendar,
  CalendarRange,
  FileText,
  ListChecks,
  Lock,
  MessageSquare,
  Pencil,
  Trash2,
  TrendingUp,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useArchiveProject,
  useDeleteProject,
  useManageProjectMember,
  useProjectDetail,
  useUpdateProject,
  useWorkspaceMembers,
} from "@/hooks/useProjects";
import { useActivityLogs } from "@/hooks/useCommunication";
import { useUpdateTask } from "@/hooks/useTasks";
import {
  canDeleteProjects,
  canManageProject,
} from "@/lib/permissions";
import { evaluateProjectHealth } from "@/lib/project-health";
import { formatRelativeTimestamp, formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import { cn, getInitials } from "@/lib/cn";
import type { ProjectFormValues } from "@/lib/validators/project";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, Avatar, AvatarFallback, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { PriorityBadge, ProjectStatusBadge } from "@/components/ui/status-badges";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ProjectFormDialog } from "@/components/projects/ProjectFormDialog";
import { ProjectHealthBadge } from "@/components/projects/ProjectHealthBadge";
import { TasksWorkspace } from "@/components/tasks/TasksWorkspace";
import { ProjectGanttTimeline } from "@/components/timeline/ProjectGanttTimeline";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import {
  ProgressUpdatesFeed,
  ProjectDiscussionsPanel,
  ProjectProgressUpdatesPanel,
} from "@/components/communication/CommunicationPanels";
import { DocumentWorkspace } from "@/components/documents/DocumentWorkspace";
import { extractErrorMessage } from "@/lib/errors";
import type { Task } from "@/types/database";

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeRole, user } = useAuth();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useProjectDetail(projectId);
  const { data: workspaceMembers = [] } = useWorkspaceMembers();
  const { data: activityLogs = [] } = useActivityLogs(projectId);

  const updateProject = useUpdateProject();
  const archiveProject = useArchiveProject();
  const deleteProject = useDeleteProject();
  const updateTask = useUpdateTask();
  const { addMember, removeMember } = useManageProjectMember();

  const taskParam = searchParams.get("task");
  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = React.useState(() =>
    taskParam ? "tasks" : tabParam || "overview"
  );
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [newMemberId, setNewMemberId] = React.useState("");
  const [timelineSelectedTaskId, setTimelineSelectedTaskId] = React.useState<string | null>(
    null
  );
  const [timelineEditingTask, setTimelineEditingTask] = React.useState<Task | null>(null);
  const [timelineTaskFormOpen, setTimelineTaskFormOpen] = React.useState(false);

  React.useEffect(() => {
    if (taskParam) {
      setActiveTab("tasks");
    } else if (tabParam) {
      setActiveTab(tabParam);
    }
  }, [taskParam, tabParam]);

  if (isLoading && !data) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-44 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col gap-4">
        <Button asChild variant="ghost" className="w-fit">
          <Link to="/projects">
            <ArrowLeft aria-hidden="true" />
            Back to projects
          </Link>
        </Button>
        <Alert variant="error" className="justify-between">
          <span>
            {extractErrorMessage(
              error,
              "Project not found or you do not have permission to view it."
            )}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  const { project, tasks, members } = data;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "completed").length;
  const pendingTasks = tasks.filter((t) => t.status !== "completed").length;
  const overdueTasks = tasks.filter((t) =>
    isTaskOverdue(t.due_date, t.status)
  ).length;
  const progressPercent =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
  const health = evaluateProjectHealth(project, tasks);

  const canManage = canManageProject(activeRole, project.manager_id, user?.id);
  const canDelete = canDeleteProjects(activeRole);

  const availableMembersToAdd = workspaceMembers.filter(
    (wm) => !members.some((pm) => pm.user_id === wm.user_id)
  );

  const handleProjectUpdate = async (values: ProjectFormValues) => {
    try {
      await updateProject.mutateAsync({ id: project.id, values });
      toast({ title: "Project updated", variant: "success" });
      setEditOpen(false);
    } catch (err) {
      toast({
        title: "Update failed",
        description: extractErrorMessage(err, "Could not save changes."),
        variant: "error",
      });
    }
  };

  const tabItems = [
    { id: "overview", label: "Overview", icon: Users },
    { id: "tasks", label: `Tasks (${totalTasks})`, icon: ListChecks },
    { id: "timeline", label: "Timeline", icon: CalendarRange },
    { id: "members", label: `Members (${members.length})`, icon: Users },
    { id: "discussion", label: "Discussion", icon: MessageSquare },
    { id: "progress", label: "Progress Updates", icon: TrendingUp },
    { id: "documents", label: "Documents", icon: FileText },
  ];

  const timelineSelectedTask =
    tasks.find((t) => t.id === timelineSelectedTaskId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/projects">
            <ArrowLeft aria-hidden="true" />
            All projects
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Pencil aria-hidden="true" />
                Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void archiveProject.mutateAsync({
                    id: project.id,
                    archive: project.status !== "archived",
                  })
                }
              >
                <Archive aria-hidden="true" />
                {project.status === "archived" ? "Restore" : "Archive"}
              </Button>
            </>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <ProjectStatusBadge status={project.status} />
            <PriorityBadge priority={project.priority} />
            <ProjectHealthBadge health={health} />
            {project.is_restricted && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-ivory-soft px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                <Lock className="size-3" />
                Restricted
              </span>
            )}
          </div>
          <CardTitle className="font-display text-2xl text-forest sm:text-3xl">
            {project.name}
          </CardTitle>
          <CardDescription className="max-w-3xl text-sm text-ink">
            {project.description || "No description provided for this project."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid gap-4 text-sm sm:grid-cols-3">
            <div className="flex items-center gap-2.5">
              <User className="size-4 text-forest" aria-hidden="true" />
              <div>
                <p className="text-xs text-ink-secondary">Project Manager</p>
                <p className="font-medium text-ink">
                  {project.manager?.full_name ?? "Unassigned"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Calendar className="size-4 text-forest" aria-hidden="true" />
              <div>
                <p className="text-xs text-ink-secondary">Timeline</p>
                <button
                  type="button"
                  onClick={() => setActiveTab("timeline")}
                  className="text-left font-medium text-forest hover:underline"
                >
                  {formatShortDate(project.start_date)} to{" "}
                  {formatShortDate(project.end_date)}
                </button>
              </div>
            </div>
            <div className="flex flex-col justify-center gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-secondary">Overall Progress</span>
                <span className="font-semibold text-forest">{progressPercent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-ivory-soft">
                <div
                  className="h-full rounded-full bg-forest"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-ink-secondary">Total Tasks</p>
              <p className="font-display text-2xl text-forest">{totalTasks}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Completed</p>
              <p className="font-display text-2xl text-status-completedInk">
                {completedTasks}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Pending</p>
              <p className="font-display text-2xl text-status-progressInk">
                {pendingTasks}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Overdue</p>
              <p className="font-display text-2xl text-status-overdueInk">
                {overdueTasks}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5 Consolidated Tabs */}
      <TabsPrimitive.Root value={activeTab} onValueChange={setActiveTab}>
        <TabsPrimitive.List
          aria-label="Project sections"
          className="flex gap-1.5 overflow-x-auto rounded-xl border border-line bg-white p-1.5 shadow-card"
        >
          {tabItems.map(({ id, label, icon: Icon }) => (
            <TabsPrimitive.Trigger
              key={id}
              value={id}
              className={cn(
                "inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary",
                activeTab === id
                  ? "bg-forest text-ivory shadow-sm"
                  : "text-ink-secondary hover:bg-ivory-soft hover:text-ink"
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>

        {/* Overview Tab */}
        <TabsPrimitive.Content value="overview" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-6 lg:col-span-7">
              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle>Assigned Members ({members.length})</CardTitle>
                    <CardDescription>
                      Workspace teammates collaborating on this project.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("members")}
                  >
                    Manage Members
                  </Button>
                </CardHeader>
                <CardContent>
                  {members.length === 0 ? (
                    <EmptyState
                      icon={<Users className="size-5" />}
                      title="No members assigned"
                      description="Add workspace team members in the Members tab."
                    />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {members.map((m) => {
                        const name = m.profile?.full_name ?? m.profile?.email ?? "Member";
                        return (
                          <div
                            key={m.id}
                            className="flex items-center gap-2 rounded-xl border border-line bg-ivory-soft/50 px-3 py-1.5 text-xs"
                          >
                            <Avatar className="size-6">
                              <AvatarFallback className="text-[10px]">
                                {getInitials(name)}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium text-ink">{name}</p>
                              <p className="text-[11px] capitalize text-ink-secondary">
                                {m.project_role}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Activity className="size-4" />
                    Recent Activity ({activityLogs.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {activityLogs.length === 0 ? (
                    <p className="text-xs text-ink-secondary">
                      No activity logged yet for this project.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {activityLogs.slice(0, 8).map((log) => (
                        <li
                          key={log.id}
                          className="flex flex-col justify-between gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                        >
                          <div className="text-xs">
                            <span className="font-medium text-ink">
                              {log.actor?.full_name ?? "Member"}
                            </span>{" "}
                            <span className="text-ink-secondary">
                              {log.action.replace(/_/g, " ")}
                            </span>
                            {typeof log.metadata?.name === "string" && (
                              <span className="font-medium text-forest">
                                {" "}
                                &ldquo;{log.metadata.name}&rdquo;
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-ink-secondary">
                            {formatRelativeTimestamp(log.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-col gap-6 lg:col-span-5">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>Project Health Breakdown</CardTitle>
                    <ProjectHealthBadge health={health} />
                  </div>
                  <CardDescription>
                    Rule-based assessment from completion, overdue load, and deadlines.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-1.5 text-xs text-ink">
                    {health.factors.map((factor, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-forest" />
                        <span>{factor}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle>Recent Progress Updates</CardTitle>
                    <CardDescription>Latest status updates on this project.</CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("progress")}
                  >
                    Post update
                  </Button>
                </CardHeader>
                <CardContent>
                  <ProgressUpdatesFeed projectId={project.id} limit={3} />
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsPrimitive.Content>

        {/* Unified Tasks Tab */}
        <TabsPrimitive.Content value="tasks" className="mt-5">
          <TasksWorkspace fixedProjectId={project.id} />
        </TabsPrimitive.Content>

        {/* Interactive Gantt & Daily Execution Planner Tab */}
        <TabsPrimitive.Content value="timeline" className="mt-5">
          <ProjectGanttTimeline
            tasks={tasks}
            members={workspaceMembers}
            projectWindow={{
              startDate: project.start_date,
              endDate: project.end_date,
            }}
            onSelectTask={(t) => setTimelineSelectedTaskId(t.id)}
          />
        </TabsPrimitive.Content>

        {/* Members Tab */}
        <TabsPrimitive.Content value="members" className="mt-5">
          <Card>
            <CardHeader>
              <CardTitle>Project Team ({members.length})</CardTitle>
              <CardDescription>
                Manage workspace employees allocated to this project. Only members of your active organization can be added.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {canManage && availableMembersToAdd.length > 0 && (
                <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-ivory-soft p-3">
                  <select
                    aria-label="Select member to add"
                    value={newMemberId}
                    onChange={(e) => setNewMemberId(e.target.value)}
                    className="h-9 flex-1 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Select workspace member to assign...</option>
                    {availableMembersToAdd.map((wm) => (
                      <option key={wm.user_id} value={wm.user_id}>
                        {wm.profile?.full_name ?? wm.profile?.email} ({wm.role})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!newMemberId || addMember.isPending}
                    onClick={async () => {
                      if (!newMemberId) return;
                      try {
                        await addMember.mutateAsync({
                          projectId: project.id,
                          userId: newMemberId,
                          projectRole: "contributor",
                        });
                        setNewMemberId("");
                        toast({ title: "Member assigned to project", variant: "success" });
                      } catch (err) {
                        toast({
                          title: "Assignment failed",
                          description: extractErrorMessage(err, "Could not assign member."),
                          variant: "error",
                        });
                      }
                    }}
                  >
                    <UserPlus className="size-3.5" />
                    Assign
                  </Button>
                </div>
              )}

              {members.length === 0 ? (
                <EmptyState
                  icon={<Users className="size-5" />}
                  title="No members assigned"
                  description="Assign workspace team members to collaborate on this project."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {members.map((m) => {
                    const name = m.profile?.full_name ?? m.profile?.email ?? "Member";
                    return (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar className="size-8">
                            <AvatarFallback>{getInitials(name)}</AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="text-sm font-medium text-ink">{name}</p>
                            <p className="text-xs capitalize text-ink-secondary">
                              {m.project_role} • {m.profile?.department ?? "General"} •{" "}
                              {m.profile?.email ?? ""}
                            </p>
                          </div>
                        </div>
                        {canManage && m.user_id !== project.manager_id && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await removeMember.mutateAsync({
                                  projectId: project.id,
                                  userId: m.user_id,
                                });
                                toast({ title: "Member removed from project", variant: "success" });
                              } catch (err) {
                                toast({
                                  title: "Removal failed",
                                  description: extractErrorMessage(err, "Could not remove member."),
                                  variant: "error",
                                });
                              }
                            }}
                          >
                            Remove
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsPrimitive.Content>

        {/* Discussion Tab */}
        <TabsPrimitive.Content value="discussion" className="mt-5">
          <ProjectDiscussionsPanel
            projectId={project.id}
            projects={[{ id: project.id, name: project.name }]}
          />
        </TabsPrimitive.Content>

        {/* Progress Updates Tab */}
        <TabsPrimitive.Content value="progress" className="mt-5">
          <ProjectProgressUpdatesPanel
            projectId={project.id}
            tasks={tasks}
          />
        </TabsPrimitive.Content>

        {/* Documents Tab */}
        <TabsPrimitive.Content value="documents" className="mt-5">
          <DocumentWorkspace
            projectId={project.id}
            projects={[{ id: project.id, name: project.name }]}
          />
        </TabsPrimitive.Content>
      </TabsPrimitive.Root>

      {/* Modals */}
      <ProjectFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        initialProject={project}
        initialMemberIds={members.map((m) => m.user_id)}
        members={workspaceMembers}
        currentUserId={user?.id}
        isSubmitting={updateProject.isPending}
        onSubmit={handleProjectUpdate}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete project permanently?"
        description={`This will permanently remove "${project.name}" and all associated tasks and documents.`}
        confirmLabel="Delete project"
        destructive
        isLoading={deleteProject.isPending}
        onConfirm={async () => {
          try {
            await deleteProject.mutateAsync(project.id);
            toast({ title: "Project deleted", variant: "success" });
            navigate("/projects", { replace: true });
          } catch (err) {
            toast({
              title: "Delete failed",
              description: extractErrorMessage(err, "Admin permission required."),
              variant: "error",
            });
          }
        }}
      />

      <TaskDetailDrawer
        task={timelineSelectedTask}
        onClose={() => setTimelineSelectedTaskId(null)}
        onEditTask={(t) => {
          setTimelineEditingTask(t);
          setTimelineTaskFormOpen(true);
        }}
      />

      <TaskFormDialog
        open={timelineTaskFormOpen}
        onOpenChange={setTimelineTaskFormOpen}
        projects={[{ id: project.id, name: project.name }]}
        members={workspaceMembers}
        defaultProjectId={project.id}
        initialTask={timelineEditingTask}
        isSubmitting={updateTask.isPending}
        onSubmit={async (values) => {
          if (!timelineEditingTask) return;
          try {
            await updateTask.mutateAsync({
              taskId: timelineEditingTask.id,
              updates: {
                project_id: values.project_id || project.id,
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
            setTimelineTaskFormOpen(false);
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
