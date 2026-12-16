import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ChevronUp, Lock, Repeat, ShieldCheck, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { taskSchema, type TaskFormValues } from "@/lib/validators/task";
import { getInitials } from "@/lib/cn";
import type { Project, Task, TaskStatus, WorkspaceMember } from "@/types/database";

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: Pick<Project, "id" | "name">[];
  members: WorkspaceMember[];
  defaultProjectId?: string | null;
  defaultStatus?: TaskStatus;
  initialTask?: Task | null;
  isSubmitting: boolean;
  onSubmit: (values: TaskFormValues) => Promise<void>;
}

function getInitialAssigneeIds(task?: Task | null): string[] {
  if (!task) return [];
  const ids = new Set<string>();
  if (task.assignee_id) ids.add(task.assignee_id);
  for (const a of task.assignees ?? []) {
    if (a?.id) ids.add(a.id);
  }
  return Array.from(ids);
}

export function TaskFormDialog({
  open,
  onOpenChange,
  projects,
  members,
  defaultProjectId = null,
  defaultStatus = "todo",
  initialTask,
  isSubmitting,
  onSubmit,
}: TaskFormDialogProps) {
  const isEditing = Boolean(initialTask);
  const [showAdvanced, setShowAdvanced] = React.useState(false);

  const buildDefaults = React.useCallback((): TaskFormValues => {
    const initialAssignees = getInitialAssigneeIds(initialTask);
    return {
      project_id:
        initialTask !== undefined && initialTask !== null
          ? initialTask.project_id
          : defaultProjectId ?? null,
      title: initialTask?.title ?? "",
      description: initialTask?.description ?? "",
      status: initialTask?.status ?? defaultStatus,
      priority: initialTask?.priority ?? "medium",
      start_date: initialTask?.start_date ?? "",
      due_date: initialTask?.due_date ?? "",
      assignee_id: initialTask?.assignee_id ?? initialAssignees[0] ?? "",
      assignee_ids: initialAssignees,
      reviewer_id: initialTask?.reviewer_id ?? "",
      progress_percent: initialTask?.progress_percent ?? 0,
      labelsText: (initialTask?.labels ?? []).join(", "),
      requires_approval: initialTask?.requires_approval ?? false,
      is_personal: initialTask?.is_personal ?? false,
      recurrence_rule: initialTask?.recurrence_rule ?? null,
      personal_notes: initialTask?.personal_notes ?? "",
    };
  }, [initialTask, defaultProjectId, defaultStatus]);

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: buildDefaults(),
  });

  React.useEffect(() => {
    if (!open) return;
    form.reset(buildDefaults());
    const hasAdvancedData = Boolean(
      initialTask &&
        (initialTask.description ||
          initialTask.start_date ||
          initialTask.recurrence_rule ||
          initialTask.requires_approval ||
          initialTask.is_personal ||
          initialTask.labels.length > 0 ||
          initialTask.reviewer_id)
    );
    setShowAdvanced(hasAdvancedData);
  }, [open, initialTask, buildDefaults, form]);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = form;

  const selectedAssigneeIds = watch("assignee_ids") ?? [];
  const primaryAssigneeId = watch("assignee_id") ?? "";
  const isPersonal = watch("is_personal");
  const requiresApproval = watch("requires_approval");
  const recurrenceRule = watch("recurrence_rule");

  const toggleAssignee = (userId: string) => {
    const exists = selectedAssigneeIds.includes(userId);
    const next = exists
      ? selectedAssigneeIds.filter((id) => id !== userId)
      : [...selectedAssigneeIds, userId];
    setValue("assignee_ids", next, { shouldDirty: true });
    if (exists && primaryAssigneeId === userId) {
      setValue("assignee_id", next[0] ?? "", { shouldDirty: true });
    } else if (!exists && !primaryAssigneeId) {
      setValue("assignee_id", userId, { shouldDirty: true });
    }
  };

  const reviewers = members.filter(
    (m) => m.role === "admin" || m.role === "project_manager"
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit task" : "Create task"}</DialogTitle>
          <DialogDescription>
            Start with a title, or link to a project and share with teammates.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3.5" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="task-title">Task title</Label>
            <Input
              id="task-title"
              placeholder="e.g., Confirm auditorium acoustic inspection"
              autoFocus={!isEditing}
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
            {errors.title && (
              <p className="text-xs text-status-overdueInk">{errors.title.message}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-1">
              <Label htmlFor="task-project">Project (optional)</Label>
              <Controller
                control={control}
                name="project_id"
                render={({ field }) => (
                  <Select
                    value={field.value ?? "__standalone"}
                    onValueChange={(v) => field.onChange(v === "__standalone" ? null : v)}
                  >
                    <SelectTrigger id="task-project">
                      <SelectValue placeholder="Standalone task" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="__standalone">Standalone workspace task</SelectItem>
                        {projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-priority">Priority</Label>
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="task-priority">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-due">Deadline (optional)</Label>
              <Input
                id="task-due"
                type="date"
                aria-invalid={Boolean(errors.due_date)}
                {...register("due_date")}
              />
              {errors.due_date && (
                <p className="text-xs text-status-overdueInk">{errors.due_date.message}</p>
              )}
            </div>
          </div>

          {/* Multi-assignee shared collaboration */}
          <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-ivory-soft/50 p-3">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <Users className="h-3.5 w-3.5 text-forest-secondary" />
                Assign team members ({selectedAssigneeIds.length} selected)
              </Label>
              {selectedAssigneeIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setValue("assignee_ids", [], { shouldDirty: true });
                    setValue("assignee_id", "", { shouldDirty: true });
                  }}
                  className="text-xs text-ink-secondary hover:text-ink"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pt-1">
              {members.map((m) => {
                const checked = selectedAssigneeIds.includes(m.user_id);
                const label = m.profile?.full_name ?? m.profile?.email ?? "Member";
                return (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => toggleAssignee(m.user_id)}
                    aria-pressed={checked}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      checked
                        ? "border-forest bg-forest text-white"
                        : "border-line bg-white text-ink hover:border-forest-secondary"
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-semibold ${
                        checked ? "bg-gold text-forest" : "bg-ivory-soft text-forest"
                      }`}
                    >
                      {getInitials(label)}
                    </span>
                    <span className="max-w-[140px] truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {selectedAssigneeIds.length > 1 && (
              <div className="mt-1 flex items-center gap-2 border-t border-line pt-2">
                <Label htmlFor="task-primary-owner" className="text-xs text-ink-secondary">
                  Primary lead:
                </Label>
                <Controller
                  control={control}
                  name="assignee_id"
                  render={({ field }) => (
                    <Select
                      value={field.value || selectedAssigneeIds[0]}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger id="task-primary-owner" className="h-7 w-48 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {members
                            .filter((m) => selectedAssigneeIds.includes(m.user_id))
                            .map((m) => (
                              <SelectItem key={m.user_id} value={m.user_id}>
                                {m.profile?.full_name ?? m.profile?.email ?? "Member"}
                              </SelectItem>
                            ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex items-center justify-between rounded-md border border-line bg-white px-3 py-2 text-xs font-medium text-ink hover:bg-ivory-soft/60"
          >
            <span>
              More options (description, dates, recurrence, review, privacy)
            </span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4 text-ink-secondary" />
            ) : (
              <ChevronDown className="h-4 w-4 text-ink-secondary" />
            )}
          </button>

          {showAdvanced && (
            <div className="flex flex-col gap-3 rounded-lg border border-line bg-white p-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="task-desc">Description</Label>
                <Textarea
                  id="task-desc"
                  placeholder="Deliverable details, acceptance criteria, and resources..."
                  rows={3}
                  {...register("description")}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-status">Status</Label>
                  <Controller
                    control={control}
                    name="status"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="task-status">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="todo">To Do</SelectItem>
                            <SelectItem value="in_progress">In Progress</SelectItem>
                            <SelectItem value="under_review">Under Review</SelectItem>
                            <SelectItem value="completed">Completed</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-start">Start date</Label>
                  <Input id="task-start" type="date" {...register("start_date")} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-progress">Progress (%)</Label>
                  <Input
                    id="task-progress"
                    type="number"
                    min={0}
                    max={100}
                    {...register("progress_percent")}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-recurrence" className="flex items-center gap-1">
                    <Repeat className="h-3.5 w-3.5 text-ink-secondary" />
                    Recurrence
                  </Label>
                  <Controller
                    control={control}
                    name="recurrence_rule"
                    render={({ field }) => (
                      <Select
                        value={field.value ?? "__none"}
                        onValueChange={(v) =>
                          field.onChange(
                            v === "__none" ? null : (v as "daily" | "weekly" | "monthly")
                          )
                        }
                      >
                        <SelectTrigger id="task-recurrence">
                          <SelectValue placeholder="Does not repeat" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="__none">Does not repeat</SelectItem>
                            <SelectItem value="daily">Daily</SelectItem>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-reviewer">Reviewer</Label>
                  <Controller
                    control={control}
                    name="reviewer_id"
                    render={({ field }) => (
                      <Select
                        value={field.value || "__none"}
                        onValueChange={(v) => field.onChange(v === "__none" ? "" : v)}
                      >
                        <SelectTrigger id="task-reviewer">
                          <SelectValue placeholder="Default Manager" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="__none">Default Manager</SelectItem>
                            {(reviewers.length > 0 ? reviewers : members).map((m) => (
                              <SelectItem key={m.user_id} value={m.user_id}>
                                {m.profile?.full_name ?? m.profile?.email ?? "Reviewer"}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="task-labels">Labels (comma separated)</Label>
                  <Input
                    id="task-labels"
                    placeholder="Venue, Academic"
                    {...register("labelsText")}
                  />
                </div>
              </div>

              {recurrenceRule && (
                <p className="text-[11px] text-ink-secondary">
                  Next occurrence is generated automatically when this task is marked Completed.
                </p>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2 rounded-md border border-line p-2.5 text-xs hover:bg-ivory-soft/40">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 accent-forest"
                    checked={Boolean(requiresApproval)}
                    onChange={(e) =>
                      setValue("requires_approval", e.target.checked, { shouldDirty: true })
                    }
                  />
                  <div>
                    <p className="flex items-center gap-1 font-medium text-ink">
                      <ShieldCheck className="h-3.5 w-3.5 text-forest-secondary" />
                      Require reviewer approval
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Must go through Under Review before Completed.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2 rounded-md border border-line p-2.5 text-xs hover:bg-ivory-soft/40">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 accent-forest"
                    checked={Boolean(isPersonal)}
                    onChange={(e) =>
                      setValue("is_personal", e.target.checked, { shouldDirty: true })
                    }
                  />
                  <div>
                    <p className="flex items-center gap-1 font-medium text-ink">
                      <Lock className="h-3.5 w-3.5 text-ink-secondary" />
                      Personal private task
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Visible only to you and assigned teammates.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? isEditing
                  ? "Saving..."
                  : "Creating..."
                : isEditing
                  ? "Save changes"
                  : "Create task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
