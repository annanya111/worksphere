import * as React from "react";
import { MessageSquare, Pencil, Send, Trash2, TrendingUp } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useCommunicationMutations,
  useProgressUpdates,
  useProjectDiscussions,
} from "@/hooks/useCommunication";
import { canContribute, canManageProject } from "@/lib/permissions";
import { formatRelativeTimestamp } from "@/lib/date-formatting";
import { getInitials } from "@/lib/cn";
import { extractErrorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { Project, Task } from "@/types/database";

export function ProjectDiscussionsPanel({
  projectId,
  projects,
}: {
  projectId?: string;
  projects: Pick<Project, "id" | "name">[];
}) {
  const { activeRole, user } = useAuth();
  const { toast } = useToast();
  const { data: discussions = [] } = useProjectDiscussions(projectId);
  const { createDiscussion, updateDiscussion, deleteDiscussion } =
    useCommunicationMutations();

  const [selectedProj, setSelectedProj] = React.useState(
    projectId ?? projects[0]?.id ?? ""
  );
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [replyOpenId, setReplyOpenId] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editBody, setEditBody] = React.useState("");

  React.useEffect(() => {
    if (projectId) setSelectedProj(projectId);
    else if (!selectedProj && projects[0]?.id) setSelectedProj(projects[0].id);
  }, [projectId, projects, selectedProj]);

  const canContrib = canContribute(activeRole);
  const isManager = canManageProject(activeRole, null, user?.id);
  const threads = discussions.filter((d) => !d.parent_id);

  const handlePostThread = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProject = projectId ?? selectedProj;
    if (!targetProject || body.trim().length < 2) return;
    try {
      await createDiscussion.mutateAsync({
        projectId: targetProject,
        title: title.trim() || "Discussion",
        body: body.trim(),
      });
      setTitle("");
      setBody("");
      toast({ title: "Discussion posted", variant: "success" });
    } catch (err) {
      toast({
        title: "Post failed",
        description: extractErrorMessage(err, "Permission error."),
        variant: "error",
      });
    }
  };

  const handleReply = async (parentId: string, threadProjectId: string) => {
    if (!replyText.trim()) return;
    try {
      await createDiscussion.mutateAsync({
        projectId: threadProjectId,
        parentId,
        body: replyText.trim(),
      });
      setReplyText("");
      setReplyOpenId(null);
      toast({ title: "Reply posted", variant: "success" });
    } catch (err) {
      toast({
        title: "Reply failed",
        description: extractErrorMessage(err, "Permission error."),
        variant: "error",
      });
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editBody.trim()) return;
    try {
      await updateDiscussion.mutateAsync({ id, body: editBody.trim() });
      setEditingId(null);
      setEditBody("");
      toast({ title: "Message updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Update failed",
        description: extractErrorMessage(err, "Only the author may edit this message."),
        variant: "error",
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDiscussion.mutateAsync(id);
      toast({ title: "Message deleted", variant: "success" });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: extractErrorMessage(err, "Permission denied."),
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {canContrib && (
        <form
          onSubmit={handlePostThread}
          className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-card"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {!projectId && (
              <div className="flex flex-col gap-1">
                <Label htmlFor="disc-proj">Project</Label>
                <select
                  id="disc-proj"
                  value={selectedProj}
                  onChange={(e) => setSelectedProj(e.target.value)}
                  className="h-10 rounded-lg border border-line bg-white px-3 text-sm"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label htmlFor="disc-title">Topic</Label>
              <Input
                id="disc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Acoustic setup & rehearsal schedule"
              />
            </div>
          </div>

          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share an announcement, coordination question, or update with the project team..."
            aria-label="Discussion message"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={createDiscussion.isPending}>
              <Send className="size-3.5" />
              Post discussion
            </Button>
          </div>
        </form>
      )}

      {threads.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="size-5" />}
          title="No project discussions yet"
          description="Start a contextual discussion thread so team communication stays anchored to the work."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {threads.map((thread) => {
            const replies = discussions
              .filter((r) => r.parent_id === thread.id)
              .sort((a, b) => a.created_at.localeCompare(b.created_at));
            const authorName = thread.author?.full_name ?? "Member";
            const isAuthor = thread.author_id === user?.id;
            const canDeleteThread = isAuthor || isManager;

            return (
              <li
                key={thread.id}
                className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="size-8">
                      <AvatarFallback>{getInitials(authorName)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-semibold text-forest">
                        {thread.title || "Discussion"}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {authorName} • {formatRelativeTimestamp(thread.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {!projectId && thread.project?.name && (
                      <Badge variant="outline">{thread.project.name}</Badge>
                    )}
                    {isAuthor && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(thread.id);
                          setEditBody(thread.body);
                        }}
                        aria-label="Edit discussion message"
                        className="rounded p-1 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    )}
                    {canDeleteThread && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(thread.id)}
                        aria-label="Delete discussion message"
                        className="rounded p-1 text-ink-secondary hover:bg-status-overdueBg hover:text-status-overdueInk"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {editingId === thread.id ? (
                  <div className="flex flex-col gap-2">
                    <Textarea
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      rows={2}
                      className="text-sm"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleSaveEdit(thread.id)}
                        disabled={updateDiscussion.isPending}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-ink">{thread.body}</p>
                )}

                {replies.length > 0 && (
                  <ul className="ml-4 flex flex-col gap-2 border-l-2 border-line pl-4">
                    {replies.map((rep) => {
                      const repName = rep.author?.full_name ?? "Member";
                      const isRepAuthor = rep.author_id === user?.id;
                      return (
                        <li key={rep.id} className="text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Avatar className="size-5">
                                <AvatarFallback className="text-[9px]">
                                  {getInitials(repName)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="font-semibold text-ink">{repName}</span>
                              <span className="text-ink-secondary">
                                • {formatRelativeTimestamp(rep.created_at)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              {isRepAuthor && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(rep.id);
                                    setEditBody(rep.body);
                                  }}
                                  aria-label="Edit reply"
                                  className="rounded p-1 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
                                >
                                  <Pencil className="size-3" />
                                </button>
                              )}
                              {(isRepAuthor || isManager) && (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(rep.id)}
                                  aria-label="Delete reply"
                                  className="rounded p-1 text-ink-secondary hover:bg-status-overdueBg hover:text-status-overdueInk"
                                >
                                  <Trash2 className="size-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          {editingId === rep.id ? (
                            <div className="mt-1.5 flex gap-2">
                              <Input
                                value={editBody}
                                onChange={(e) => setEditBody(e.target.value)}
                                className="h-8 text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                className="h-8"
                                onClick={() => void handleSaveEdit(rep.id)}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8"
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-0.5 pl-7 text-ink-secondary">{rep.body}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {canContrib && (
                  <div>
                    {replyOpenId === thread.id ? (
                      <div className="flex gap-2 pt-1">
                        <Input
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Write a reply..."
                          aria-label="Reply to discussion"
                          className="h-9 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleReply(thread.id, thread.project_id)}
                        >
                          Reply
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setReplyOpenId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReplyOpenId(thread.id)}
                        className="text-xs font-medium text-forest-secondary hover:underline"
                      >
                        Reply ({replies.length})
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ProgressUpdatesFeed({
  projectId,
  limit,
}: {
  projectId?: string;
  limit?: number;
}) {
  const { data: updates = [] } = useProgressUpdates(projectId);
  const visible = limit ? updates.slice(0, limit) : updates;

  if (visible.length === 0) {
    return (
      <EmptyState
        icon={<TrendingUp className="size-5" />}
        title="No progress updates yet"
        description="Structured progress updates posted on this project appear here."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {visible.map((pu) => {
        const authorName = pu.author?.full_name ?? "Member";
        return (
          <li
            key={pu.id}
            className="flex flex-col gap-2 rounded-xl border border-line bg-white p-4 shadow-card"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Avatar className="size-7">
                  <AvatarFallback className="text-[10px]">
                    {getInitials(authorName)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm font-semibold text-forest">
                    {pu.title || pu.task?.title || pu.project?.name || "Progress Update"}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {authorName} • {formatRelativeTimestamp(pu.created_at)}
                    {pu.task?.title ? ` • Task: ${pu.task.title}` : ""}
                  </p>
                </div>
              </div>
              <Badge variant="gold">{pu.percent_complete}% progress</Badge>
            </div>

            {(pu.work_completed || pu.summary) && (
              <div className="text-xs leading-relaxed text-ink">
                <span className="font-semibold text-ink-secondary">Work completed: </span>
                {pu.work_completed || pu.summary}
              </div>
            )}
            {pu.blockers && (
              <div className="text-xs leading-relaxed text-status-overdueInk">
                <span className="font-semibold">Blockers: </span>
                {pu.blockers}
              </div>
            )}
            {pu.next_steps && (
              <div className="text-xs leading-relaxed text-ink">
                <span className="font-semibold text-ink-secondary">Next steps: </span>
                {pu.next_steps}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ProjectProgressUpdatesPanel({
  projectId,
  tasks,
}: {
  projectId: string;
  tasks: Pick<Task, "id" | "title">[];
}) {
  const { activeRole } = useAuth();
  const { toast } = useToast();
  const { postProgressUpdate } = useCommunicationMutations();
  const canContrib = canContribute(activeRole);

  const [title, setTitle] = React.useState("");
  const [workCompleted, setWorkCompleted] = React.useState("");
  const [percentComplete, setPercentComplete] = React.useState(50);
  const [blockers, setBlockers] = React.useState("");
  const [nextSteps, setNextSteps] = React.useState("");
  const [relatedTaskId, setRelatedTaskId] = React.useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast({ title: "Enter an update title", variant: "error" });
      return;
    }
    if (workCompleted.trim().length < 2) {
      toast({ title: "Describe work completed", variant: "error" });
      return;
    }

    try {
      await postProgressUpdate.mutateAsync({
        projectId,
        taskId: relatedTaskId || null,
        title: title.trim(),
        workCompleted: workCompleted.trim(),
        blockers: blockers.trim(),
        nextSteps: nextSteps.trim(),
        percentComplete,
      });
      setTitle("");
      setWorkCompleted("");
      setBlockers("");
      setNextSteps("");
      setRelatedTaskId("");
      toast({ title: "Progress update posted", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not post progress update",
        description: extractErrorMessage(err, "Check project contributor permissions."),
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {canContrib && (
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3.5 rounded-xl border border-line bg-white p-4 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg text-forest">
              Post Project Progress Update
            </h3>
            <span className="text-xs font-medium text-forest-secondary">
              Current progress: {percentComplete}%
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="pu-title">Update title</Label>
              <Input
                id="pu-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Stage sound & lighting readiness"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="pu-task">Related task (optional)</Label>
              <select
                id="pu-task"
                value={relatedTaskId}
                onChange={(e) => setRelatedTaskId(e.target.value)}
                className="h-10 rounded-lg border border-line bg-white px-3 text-sm"
              >
                <option value="">General project update (no task linked)</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="pu-work">Work completed</Label>
            <Textarea
              id="pu-work"
              rows={2}
              value={workCompleted}
              onChange={(e) => setWorkCompleted(e.target.value)}
              placeholder="Summarize completed deliverables or milestones..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="pu-blockers">Blockers or challenges (optional)</Label>
              <Input
                id="pu-blockers"
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
                placeholder="e.g., Awaiting vendor invoice confirmation"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="pu-next">Next steps (optional)</Label>
              <Input
                id="pu-next"
                value={nextSteps}
                onChange={(e) => setNextSteps(e.target.value)}
                placeholder="e.g., Final rehearsal check on Friday"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
            <div className="flex items-center gap-3 text-xs">
              <Label htmlFor="pu-percent">Progress %</Label>
              <input
                id="pu-percent"
                type="range"
                min={0}
                max={100}
                step={5}
                value={percentComplete}
                onChange={(e) => setPercentComplete(Number(e.target.value))}
                className="w-40 accent-[#12372A]"
              />
              <span className="font-semibold text-forest">{percentComplete}%</span>
            </div>
            <Button type="submit" size="sm" disabled={postProgressUpdate.isPending}>
              <TrendingUp className="size-3.5" />
              {postProgressUpdate.isPending ? "Posting..." : "Submit Progress Update"}
            </Button>
          </div>
        </form>
      )}

      <ProgressUpdatesFeed projectId={projectId} />
    </div>
  );
}
