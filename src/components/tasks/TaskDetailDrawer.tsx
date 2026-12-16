import * as React from "react";
import {
  Bell,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Repeat,
  Save,
  Send,
  ShieldCheck,
  StickyNote,
  Trash2,
  TrendingUp,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useDeleteTask,
  useDuplicateTask,
  useSubtaskActions,
  useTaskApprovalActions,
  useTaskCollaborationActions,
  useTaskSubtasksAndReviews,
  useUpdateTask,
} from "@/hooks/useTasks";
import { useTeamDirectory } from "@/hooks/useTeam";
import {
  useCommunicationMutations,
  useProgressUpdates,
  useTaskComments,
} from "@/hooks/useCommunication";
import { useDocumentMutations, useDocuments } from "@/hooks/useDocuments";
import { canContribute, canManageProject } from "@/lib/permissions";
import { formatRelativeTimestamp, formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, Separator } from "@/components/ui/feedback";
import { PriorityBadge, TaskStatusBadge } from "@/components/ui/status-badges";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { getInitials } from "@/lib/cn";
import { extractErrorMessage } from "@/lib/errors";
import type { Task, TaskStatus } from "@/types/database";

interface TaskDetailDrawerProps {
  task: Task | null;
  onClose: () => void;
  onEditTask: (task: Task) => void;
}

export function TaskDetailDrawer({
  task,
  onClose,
  onEditTask,
}: TaskDetailDrawerProps) {
  const { activeRole, user } = useAuth();
  const { toast } = useToast();

  const { data: teamMembers = [] } = useTeamDirectory();
  const { data: extras } = useTaskSubtasksAndReviews(task?.id);
  const { data: comments = [] } = useTaskComments(task?.id);
  const { data: progressUpdates = [] } = useProgressUpdates(
    task?.project_id ?? undefined,
    task?.id
  );
  const { data: projectDocs = [] } = useDocuments(task?.project_id ?? undefined);

  const updateTask = useUpdateTask();
  const duplicateTask = useDuplicateTask();
  const deleteTask = useDeleteTask();
  const { submitForReview, decideReview } = useTaskApprovalActions();
  const { toggleWatch, sendReminder } = useTaskCollaborationActions();
  const { addSubtask, toggleSubtask, deleteSubtask } = useSubtaskActions();
  const {
    addTaskComment,
    updateTaskComment,
    deleteTaskComment,
    postProgressUpdate,
  } = useCommunicationMutations();
  const { uploadDocument, getSignedUrl } = useDocumentMutations();

  const [newSubtask, setNewSubtask] = React.useState("");
  const [commentText, setCommentText] = React.useState("");
  const [replyParentId, setReplyParentId] = React.useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = React.useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = React.useState("");
  const [progressText, setProgressText] = React.useState("");
  const [progressValue, setProgressValue] = React.useState<number>(
    task?.progress_percent ?? 0
  );
  const [reviewFeedback, setReviewFeedback] = React.useState("");
  const [personalNotes, setPersonalNotes] = React.useState(task?.personal_notes ?? "");
  const [editingAssignees, setEditingAssignees] = React.useState(false);
  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [reminderRecipientId, setReminderRecipientId] = React.useState("");
  const [reminderNote, setReminderNote] = React.useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);

  React.useEffect(() => {
    if (task) {
      setReviewFeedback("");
      setReplyParentId(null);
      setEditingAssignees(false);
      setReminderOpen(false);
      setReminderNote("");
      const firstOtherAssignee = (task.assignees ?? []).find(
        (a) => a.id !== user?.id
      )?.id;
      setReminderRecipientId(
        firstOtherAssignee ?? task.assignees?.[0]?.id ?? task.assignee_id ?? ""
      );
    }
    // Reset open drawer panels only when switching to a different task, not on background refetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, user?.id]);

  React.useEffect(() => {
    if (task) {
      setProgressValue(task.progress_percent);
      setPersonalNotes(task.personal_notes ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.progress_percent, task?.personal_notes]);

  React.useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task, onClose]);

  if (!task) return null;

  const canContrib = canContribute(activeRole);
  const canManage = canManageProject(activeRole, null, user?.id);
  const overdue = isTaskOverdue(task.due_date, task.status);
  const taskDocs = task.project_id
    ? projectDocs.filter((d) => d.task_id === task.id)
    : [];

  const assignees =
    task.assignees && task.assignees.length > 0
      ? task.assignees
      : task.assignee
        ? [task.assignee]
        : [];
  const assigneeIds = assignees.map((a) => a.id);
  const isWatching = Boolean(user && task.watcher_ids?.includes(user.id));

  const handleStatusChange = async (nextStatus: TaskStatus) => {
    try {
      await updateTask.mutateAsync({
        taskId: task.id,
        updates: { status: nextStatus },
      });
      toast({ title: "Task status updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Status update blocked",
        description: extractErrorMessage(
          err,
          "Review workflow or permissions prevented this transition."
        ),
        variant: "error",
      });
    }
  };

  const handleToggleAssignee = async (memberId: string) => {
    const exists = assigneeIds.includes(memberId);
    const nextIds = exists
      ? assigneeIds.filter((id) => id !== memberId)
      : [...assigneeIds, memberId];
    const nextPrimary =
      exists && task.assignee_id === memberId
        ? nextIds[0] ?? null
        : !exists && !task.assignee_id
          ? memberId
          : task.assignee_id;

    try {
      await updateTask.mutateAsync({
        taskId: task.id,
        updates: {
          assignee_ids: nextIds,
          assignee_id: nextPrimary,
        },
      });
      toast({ title: "Assignees updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not update assignees",
        description: extractErrorMessage(err, "Permission error."),
        variant: "error",
      });
    }
  };

  const handleToggleWatch = async () => {
    try {
      await toggleWatch.mutateAsync({
        taskId: task.id,
        watching: isWatching,
      });
      toast({
        title: isWatching ? "Stopped watching task" : "Following task updates",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not update watch state",
        description: extractErrorMessage(err, "Could not update watch state."),
        variant: "error",
      });
    }
  };

  const handleSendReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderRecipientId) {
      toast({ title: "Select a teammate to remind", variant: "error" });
      return;
    }
    try {
      await sendReminder.mutateAsync({
        taskId: task.id,
        recipientId: reminderRecipientId,
        note: reminderNote.trim() || undefined,
      });
      setReminderNote("");
      setReminderOpen(false);
      toast({
        title: "Reminder sent",
        description: "Delivered to the teammate's in-app Notification Centre.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Reminder blocked",
        description: extractErrorMessage(err, "Could not send reminder."),
        variant: "error",
      });
    }
  };

  const handleSaveNotes = async () => {
    try {
      await updateTask.mutateAsync({
        taskId: task.id,
        updates: { personal_notes: personalNotes },
      });
      toast({ title: "Personal notes saved", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not save notes",
        description: extractErrorMessage(err, "Could not save notes."),
        variant: "error",
      });
    }
  };

  const handleSubmitReview = async () => {
    try {
      await submitForReview.mutateAsync({
        taskId: task.id,
        note: reviewFeedback.trim() || "Submitted for review",
      });
      setReviewFeedback("");
      toast({ title: "Submitted for review", variant: "success" });
    } catch (err) {
      toast({
        title: "Submission failed",
        description: extractErrorMessage(err, "Could not submit."),
        variant: "error",
      });
    }
  };

  const handleReviewDecision = async (
    decision: "approved" | "changes_requested"
  ) => {
    try {
      await decideReview.mutateAsync({
        taskId: task.id,
        decision,
        feedback: reviewFeedback.trim(),
      });
      setReviewFeedback("");
      toast({
        title:
          decision === "approved"
            ? "Task approved and marked Completed"
            : "Changes requested — returned to In Progress",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Review action failed",
        description: extractErrorMessage(err, "Check permissions or feedback."),
        variant: "error",
      });
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    try {
      await addSubtask.mutateAsync({ taskId: task.id, title: newSubtask.trim() });
      setNewSubtask("");
    } catch (err) {
      toast({
        title: "Could not add checklist item",
        description: extractErrorMessage(err, "Could not add checklist item."),
        variant: "error",
      });
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    try {
      await addTaskComment.mutateAsync({
        taskId: task.id,
        projectId: task.project_id,
        content: commentText.trim(),
        parentCommentId: replyParentId,
      });
      setCommentText("");
      setReplyParentId(null);
    } catch (err) {
      toast({
        title: "Could not post comment",
        description: extractErrorMessage(err, "Could not post comment."),
        variant: "error",
      });
    }
  };

  const handlePostProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (progressText.trim().length < 3) {
      toast({
        title: "Update too short",
        description: "Write at least 3 characters summarizing your progress.",
        variant: "error",
      });
      return;
    }
    try {
      await postProgressUpdate.mutateAsync({
        projectId: task.project_id,
        taskId: task.id,
        summary: progressText.trim(),
        percentComplete: progressValue,
        statusSnapshot: task.status,
      });
      setProgressText("");
      toast({ title: "Progress update recorded", variant: "success" });
    } catch (err) {
      toast({
        title: "Update failed",
        description: extractErrorMessage(err, "Could not save progress update."),
        variant: "error",
      });
    }
  };

  const handleTaskDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !task.project_id) return;
    try {
      await uploadDocument.mutateAsync({
        file,
        projectId: task.project_id,
        taskId: task.id,
        category: "General",
      });
      toast({ title: "Document attached to task", variant: "success" });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: extractErrorMessage(err, "Invalid file."),
        variant: "error",
      });
    } finally {
      e.target.value = "";
    }
  };

  const rootComments = comments.filter((c) => !c.parent_comment_id);
  const showReviewCard =
    canContrib &&
    task.status !== "completed" &&
    (task.requires_approval || task.status === "under_review");

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Task details: ${task.title}`}
    >
      <div
        className="fixed inset-0 bg-forest/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-elevated">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} isOverdue={overdue} />
              <PriorityBadge priority={task.priority} />
              <Badge variant="outline">
                {task.project?.name ?? "Standalone workspace task"}
              </Badge>
              {task.recurrence_rule && (
                <Badge variant="outline" className="gap-1">
                  <Repeat className="size-3" />
                  Repeats {task.recurrence_rule}
                </Badge>
              )}
              {task.is_personal && (
                <Badge variant="outline" className="gap-1">
                  <Lock className="size-3" />
                  Personal
                </Badge>
              )}
              {task.requires_approval && (
                <Badge variant="gold" className="gap-1">
                  <ShieldCheck className="size-3" />
                  Approval required
                </Badge>
              )}
            </div>
            <h2 className="font-display text-2xl text-forest">{task.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-5">
            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-ivory-soft/70 p-3">
              <div className="flex items-center gap-2">
                <label htmlFor="drawer-status" className="text-xs font-medium text-ink">
                  Status:
                </label>
                {canContrib ? (
                  <select
                    id="drawer-status"
                    value={task.status}
                    onChange={(e) =>
                      void handleStatusChange(e.target.value as TaskStatus)
                    }
                    className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink"
                  >
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="under_review">Under Review</option>
                    <option value="completed">Completed</option>
                  </select>
                ) : (
                  <TaskStatusBadge status={task.status} isOverdue={overdue} />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant={isWatching ? "secondary" : "outline"}
                  size="sm"
                  onClick={handleToggleWatch}
                  disabled={toggleWatch.isPending}
                >
                  {isWatching ? (
                    <>
                      <EyeOff className="size-3.5" />
                      Watching
                    </>
                  ) : (
                    <>
                      <Eye className="size-3.5" />
                      Watch
                    </>
                  )}
                </Button>

                {canContrib && task.status !== "completed" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReminderOpen((v) => !v)}
                  >
                    <Bell className="size-3.5" />
                    Remind
                  </Button>
                )}

                {canContrib && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onEditTask(task)}
                  >
                    <Pencil className="size-3.5" />
                    Edit
                  </Button>
                )}

                {(canManage || (user && task.created_by === user.id)) && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void duplicateTask.mutateAsync(task).then(() => {
                          toast({ title: "Task duplicated", variant: "success" });
                        })
                      }
                    >
                      <Copy className="size-3.5" />
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmDeleteOpen(true)}
                    >
                      <Trash2 className="size-3.5" />
                      Delete
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Manual Teammate Reminder Form */}
            {reminderOpen && (
              <form
                onSubmit={handleSendReminder}
                className="flex flex-col gap-2.5 rounded-xl border border-gold bg-gold-soft/40 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-forest">
                    <Bell className="size-3.5" />
                    Send manual reminder to a teammate (15 min cooldown per recipient)
                  </p>
                  <button
                    type="button"
                    onClick={() => setReminderOpen(false)}
                    className="text-xs text-ink-secondary hover:text-ink"
                  >
                    Close
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Reminder recipient"
                    value={reminderRecipientId}
                    onChange={(e) => setReminderRecipientId(e.target.value)}
                    className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="">Select member...</option>
                    {teamMembers.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.profile.full_name} ({m.role.replace("_", " ")})
                      </option>
                    ))}
                  </select>
                  <Input
                    value={reminderNote}
                    onChange={(e) => setReminderNote(e.target.value)}
                    placeholder="Optional note (e.g., Needed before noon rehearsal)"
                    className="h-8 bg-white text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={sendReminder.isPending || !reminderRecipientId}
                  >
                    <Send className="size-3.5" />
                    {sendReminder.isPending ? "Sending..." : "Send Reminder"}
                  </Button>
                </div>
              </form>
            )}

            {/* Description & Metadata + Shared Assignees */}
            <div className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-ink">
                {task.description || "No detailed description provided."}
              </p>

              <div className="rounded-xl border border-line bg-ivory-soft/40 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2 pb-2.5">
                  <div className="flex flex-col gap-1.5">
                    <span className="flex items-center gap-1 text-ink-secondary">
                      <Users className="size-3.5" />
                      Assigned team members ({assignees.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {assignees.length === 0 ? (
                        <span className="text-ink-secondary">Unassigned</span>
                      ) : (
                        assignees.map((person) => (
                          <span
                            key={person.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2 py-0.5 text-xs font-medium text-ink"
                          >
                            <span className="inline-flex size-4 items-center justify-center rounded-full bg-forest text-[9px] font-semibold text-white">
                              {getInitials(person.full_name)}
                            </span>
                            {person.full_name}
                            {person.id === task.assignee_id && assignees.length > 1 && (
                              <span className="text-[10px] text-forest-secondary">
                                (Lead)
                              </span>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  {canContrib && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setEditingAssignees((v) => !v)}
                    >
                      {editingAssignees ? "Done" : "Manage"}
                    </Button>
                  )}
                </div>

                {editingAssignees && canContrib && (
                  <div className="mb-3 flex flex-wrap gap-1.5 border-t border-line pt-2.5">
                    {teamMembers.map((m) => {
                      const selected = assigneeIds.includes(m.user_id);
                      return (
                        <button
                          key={m.user_id}
                          type="button"
                          onClick={() => void handleToggleAssignee(m.user_id)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                            selected
                              ? "border-forest bg-forest text-white"
                              : "border-line bg-white text-ink hover:border-forest-secondary"
                          }`}
                        >
                          {m.profile.full_name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid gap-2 border-t border-line pt-2.5 sm:grid-cols-3">
                  <div>
                    <span className="text-ink-secondary">Reviewer:</span>{" "}
                    <strong className="font-medium text-ink">
                      {task.reviewer?.full_name ?? "Optional / Manager"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-ink-secondary">Start date:</span>{" "}
                    <strong className="font-medium text-ink">
                      {formatShortDate(task.start_date)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-ink-secondary">Due date:</span>{" "}
                    <strong
                      className={
                        overdue
                          ? "font-semibold text-status-overdueInk"
                          : "font-medium text-ink"
                      }
                    >
                      {formatShortDate(task.due_date)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Review & Approval Workflow (Prominent when required or Under Review; optional trigger otherwise) */}
            {showReviewCard ? (
              <div className="rounded-xl border border-line bg-ivory-soft p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-forest">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  Task Review &amp; Approval Workflow
                </div>
                <p className="mt-1 text-xs text-ink-secondary">
                  {task.status === "under_review"
                    ? "This task is awaiting reviewer approval. Authorized managers can approve or request changes with feedback."
                    : "Approval is enabled for this task. Submit work for review before marking it Completed."}
                </p>

                <div className="mt-3 flex flex-col gap-2.5">
                  <Textarea
                    value={reviewFeedback}
                    onChange={(e) => setReviewFeedback(e.target.value)}
                    placeholder={
                      task.status === "under_review"
                        ? "Add approval notes or specific feedback if requesting changes..."
                        : "Optional submission note for the reviewer..."
                    }
                    className="min-h-[68px] text-xs"
                  />

                  <div className="flex flex-wrap gap-2">
                    {task.status !== "under_review" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSubmitReview}
                        disabled={submitForReview.isPending}
                      >
                        <Send className="size-3.5" />
                        Submit for Review
                      </Button>
                    )}

                    {task.status === "under_review" && canManage && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleReviewDecision("approved")}
                          disabled={decideReview.isPending}
                        >
                          <CheckCircle2 className="size-3.5" />
                          Approve &amp; Complete
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void handleReviewDecision("changes_requested")
                          }
                          disabled={decideReview.isPending}
                        >
                          <XCircle className="size-3.5" />
                          Request Changes
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              canContrib &&
              task.status !== "completed" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line px-3.5 py-2.5 text-xs">
                  <span className="text-ink-secondary">
                    Standard task — can be completed directly or submitted for optional review.
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleSubmitReview}
                      disabled={submitForReview.isPending}
                    >
                      <Send className="size-3.5" />
                      Submit for Review
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleStatusChange("completed")}
                      disabled={updateTask.isPending}
                    >
                      <CheckCircle2 className="size-3.5" />
                      Mark Completed
                    </Button>
                  </div>
                </div>
              )
            )}

            {/* Review History */}
            {(extras?.reviews.length ?? 0) > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-forest">Review History</h3>
                <ul className="flex flex-col gap-2">
                  {extras!.reviews.map((rev) => (
                    <li
                      key={rev.id}
                      className="rounded-lg border border-line bg-white px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold capitalize text-ink">
                          {rev.decision.replace("_", " ")}
                        </span>
                        <span className="text-ink-secondary">
                          {formatRelativeTimestamp(rev.created_at)}
                        </span>
                      </div>
                      {rev.feedback && (
                        <p className="mt-1 text-ink-secondary">{rev.feedback}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Personal / Quick Notes */}
            {canContrib && (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-ivory-soft/30 p-3.5">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="drawer-personal-notes"
                    className="flex items-center gap-1.5 text-xs font-semibold text-forest"
                  >
                    <StickyNote className="size-3.5" />
                    Shared Scratchpad &amp; Notes
                  </Label>
                  {personalNotes !== (task.personal_notes ?? "") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={handleSaveNotes}
                      disabled={updateTask.isPending}
                    >
                      <Save className="size-3" />
                      Save notes
                    </Button>
                  )}
                </div>
                <Textarea
                  id="drawer-personal-notes"
                  value={personalNotes}
                  onChange={(e) => setPersonalNotes(e.target.value)}
                  placeholder="Jot quick reminders, call numbers, or links related to this task..."
                  rows={2}
                  className="bg-white text-xs"
                />
              </div>
            )}

            <Separator />

            {/* Subtasks / Checklist */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-forest">
                  Shared Checklist ({extras?.subtasks.filter((s) => s.is_completed).length ?? 0}/
                  {extras?.subtasks.length ?? 0})
                </h3>
              </div>

              <ul className="flex flex-col gap-1.5">
                {(extras?.subtasks ?? []).map((sub) => (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm"
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={sub.is_completed}
                        disabled={!canContrib}
                        onChange={(e) =>
                          toggleSubtask.mutate({
                            subtaskId: sub.id,
                            taskId: task.id,
                            isCompleted: e.target.checked,
                          })
                        }
                        className="size-4 accent-[#12372A]"
                      />
                      <span
                        className={
                          sub.is_completed
                            ? "text-ink-secondary line-through"
                            : "text-ink"
                        }
                      >
                        {sub.title}
                      </span>
                    </label>
                    {canContrib && (
                      <button
                        type="button"
                        onClick={() =>
                          deleteSubtask.mutate({
                            subtaskId: sub.id,
                            taskId: task.id,
                          })
                        }
                        aria-label={`Remove subtask ${sub.title}`}
                        className="text-ink-secondary hover:text-status-overdueInk"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {canContrib && (
                <form onSubmit={handleAddSubtask} className="flex gap-2">
                  <Input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    placeholder="Add checklist item..."
                    aria-label="New checklist item"
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="sm" variant="outline">
                    <Plus className="size-3.5" />
                    Add
                  </Button>
                </form>
              )}
            </div>

            <Separator />

            {/* Progress Updates */}
            <div className="flex flex-col gap-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-forest">
                <TrendingUp className="size-4" aria-hidden="true" />
                Progress Updates ({progressUpdates.length})
              </h3>

              {canContrib && (
                <form
                  onSubmit={handlePostProgress}
                  className="flex flex-col gap-2 rounded-xl border border-line bg-ivory-soft/50 p-3"
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <Label htmlFor="progress-range">Completion estimate: {progressValue}%</Label>
                    <input
                      id="progress-range"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={progressValue}
                      onChange={(e) => setProgressValue(Number(e.target.value))}
                      className="w-36 accent-[#12372A]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={progressText}
                      onChange={(e) => setProgressText(e.target.value)}
                      placeholder="Post a concise progress update..."
                      className="h-9 bg-white text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={postProgressUpdate.isPending}
                    >
                      Post Update
                    </Button>
                  </div>
                </form>
              )}

              {progressUpdates.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {progressUpdates.map((pu) => (
                    <li
                      key={pu.id}
                      className="rounded-lg border border-line bg-white p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">
                          {pu.title || pu.author?.full_name || "Member"}
                        </span>
                        <Badge variant="gold">{pu.percent_complete}%</Badge>
                      </div>
                      <p className="mt-1 text-ink-secondary">
                        {pu.work_completed || pu.summary}
                      </p>
                      {pu.blockers && (
                        <p className="mt-1 text-status-overdueInk">
                          Blockers: {pu.blockers}
                        </p>
                      )}
                      {pu.next_steps && (
                        <p className="mt-1 text-ink-secondary">
                          Next: {pu.next_steps}
                        </p>
                      )}
                      <span className="mt-1 block text-[11px] text-ink-secondary/80">
                        {pu.author?.full_name ?? "Member"} ·{" "}
                        {formatRelativeTimestamp(pu.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Separator />

            {/* Task Attachments */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-forest">
                  <FileText className="size-4" aria-hidden="true" />
                  Attached Documents ({taskDocs.length})
                </h3>
                {canContrib && task.project_id && (
                  <label className="cursor-pointer rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-forest hover:bg-ivory-soft">
                    Attach file
                    <input
                      type="file"
                      accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg"
                      className="sr-only"
                      onChange={handleTaskDocUpload}
                    />
                  </label>
                )}
              </div>

              {!task.project_id ? (
                <p className="text-xs text-ink-secondary">
                  Link this standalone task to a project in Edit to attach private project documents.
                </p>
              ) : taskDocs.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No documents attached directly to this task.
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {taskDocs.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-ink">{doc.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={async () => {
                          try {
                            const url = await getSignedUrl(doc);
                            window.open(url, "_blank", "noopener,noreferrer");
                          } catch (err) {
                            toast({
                              title: "Download failed",
                              description:
                                err instanceof Error ? err.message : "Unauthorized",
                              variant: "error",
                            });
                          }
                        }}
                      >
                        Open
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Separator />

            {/* Task Comments & Replies */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-forest">
                  <MessageSquare className="size-4" aria-hidden="true" />
                  Comments ({comments.length})
                </h3>
                <span className="text-[11px] text-ink-secondary">
                  Use @name to mention a teammate
                </span>
              </div>

              <ul className="flex flex-col gap-2.5">
                {rootComments.map((comment) => {
                  const replies = comments.filter(
                    (r) => r.parent_comment_id === comment.id
                  );
                  const authorName = comment.author?.full_name ?? "Member";
                  const isAuthor = comment.author_id === user?.id;
                  const canDeleteComment = isAuthor || canManage;
                  return (
                    <li
                      key={comment.id}
                      className="flex flex-col gap-2 rounded-xl border border-line bg-ivory-soft/40 p-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <Avatar className="size-7">
                          <AvatarFallback className="text-[10px]">
                            {getInitials(authorName)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              {authorName}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-ink-secondary">
                                {formatRelativeTimestamp(comment.created_at)}
                              </span>
                              {isAuthor && (
                                <button
                                  type="button"
                                  aria-label="Edit comment"
                                  onClick={() => {
                                    setEditingCommentId(comment.id);
                                    setEditingCommentText(comment.content);
                                  }}
                                  className="rounded p-0.5 text-ink-secondary hover:bg-white hover:text-ink"
                                >
                                  <Pencil className="size-3" />
                                </button>
                              )}
                              {canDeleteComment && (
                                <button
                                  type="button"
                                  aria-label="Delete comment"
                                  onClick={async () => {
                                    try {
                                      await deleteTaskComment.mutateAsync({
                                        id: comment.id,
                                        taskId: task.id,
                                      });
                                      toast({ title: "Comment deleted", variant: "success" });
                                    } catch (err) {
                                      toast({
                                        title: "Delete failed",
                                        description: extractErrorMessage(err, "Permission denied."),
                                        variant: "error",
                                      });
                                    }
                                  }}
                                  className="rounded p-0.5 text-ink-secondary hover:bg-status-overdueBg hover:text-status-overdueInk"
                                >
                                  <Trash2 className="size-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {editingCommentId === comment.id ? (
                            <div className="mt-1.5 flex gap-1.5">
                              <Input
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                className="h-8 bg-white text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 px-2.5 text-xs"
                                onClick={async () => {
                                  if (!editingCommentText.trim()) return;
                                  try {
                                    await updateTaskComment.mutateAsync({
                                      id: comment.id,
                                      taskId: task.id,
                                      content: editingCommentText.trim(),
                                    });
                                    setEditingCommentId(null);
                                    toast({ title: "Comment updated", variant: "success" });
                                  } catch (err) {
                                    toast({
                                      title: "Update failed",
                                      description: extractErrorMessage(err, "Only the author may edit."),
                                      variant: "error",
                                    });
                                  }
                                }}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8 px-2 text-xs"
                                onClick={() => setEditingCommentId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs leading-relaxed text-ink">
                              {comment.content}
                            </p>
                          )}

                          {canContrib && (
                            <button
                              type="button"
                              onClick={() => setReplyParentId(comment.id)}
                              className="mt-1 text-[11px] font-medium text-forest-secondary hover:underline"
                            >
                              Reply
                            </button>
                          )}
                        </div>
                      </div>

                      {replies.length > 0 && (
                        <ul className="ml-8 flex flex-col gap-2 border-l-2 border-line pl-3">
                          {replies.map((reply) => {
                            const isReplyAuthor = reply.author_id === user?.id;
                            return (
                              <li key={reply.id} className="text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-ink">
                                    {reply.author?.full_name ?? "Member"}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[11px] text-ink-secondary">
                                      {formatRelativeTimestamp(reply.created_at)}
                                    </span>
                                    {(isReplyAuthor || canManage) && (
                                      <button
                                        type="button"
                                        aria-label="Delete reply"
                                        onClick={() =>
                                          void deleteTaskComment.mutateAsync({
                                            id: reply.id,
                                            taskId: task.id,
                                          })
                                        }
                                        className="rounded p-0.5 text-ink-secondary hover:text-status-overdueInk"
                                      >
                                        <Trash2 className="size-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-0.5 text-ink-secondary">
                                  {reply.content}
                                </p>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>

              {canContrib && (
                <form onSubmit={handleAddComment} className="flex flex-col gap-2">
                  {replyParentId && (
                    <div className="flex items-center justify-between rounded-md bg-ivory-soft px-2.5 py-1 text-xs text-ink-secondary">
                      <span>Replying to comment</span>
                      <button
                        type="button"
                        onClick={() => setReplyParentId(null)}
                        className="font-medium text-forest hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  {(() => {
                    const match = /(?:^|\s)@([^\s@]*)$/.exec(commentText);
                    if (!match) return null;
                    const q = match[1].toLowerCase();
                    const candidates = teamMembers
                      .filter(
                        (m) =>
                          m.user_id !== user?.id &&
                          m.profile.full_name.toLowerCase().includes(q)
                      )
                      .slice(0, 5);
                    if (candidates.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-ivory-soft/70 px-2.5 py-1.5">
                        <span className="text-[11px] text-ink-secondary">
                          Mention:
                        </span>
                        {candidates.map((m) => (
                          <button
                            key={m.user_id}
                            type="button"
                            onClick={() => {
                              setCommentText((prev) =>
                                prev.replace(
                                  /(^|\s)@([^\s@]*)$/,
                                  `$1@${m.profile.full_name} `
                                )
                              );
                            }}
                            className="rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-forest hover:border-forest"
                          >
                            @{m.profile.full_name}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <div className="flex gap-2">
                    <Input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Write a comment or @mention a teammate..."
                      className="h-9 text-xs"
                    />
                    <Button type="submit" size="sm" disabled={addTaskComment.isPending}>
                      Send
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete task?"
        description={`This will permanently remove "${task.title}" and its checklist items.`}
        confirmLabel="Delete task"
        destructive
        isLoading={deleteTask.isPending}
        onConfirm={async () => {
          try {
            await deleteTask.mutateAsync({
              id: task.id,
              project_id: task.project_id,
              created_by: task.created_by,
            });
            toast({ title: "Task deleted", variant: "success" });
            setConfirmDeleteOpen(false);
            onClose();
          } catch (err) {
            toast({
              title: "Delete failed",
              description: err instanceof Error ? err.message : "Permission error.",
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
