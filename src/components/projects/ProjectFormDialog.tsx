import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Search, Users, X } from "lucide-react";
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
import { Avatar, AvatarFallback } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getInitials } from "@/lib/cn";
import { getRoleLabel } from "@/lib/permissions";
import { projectSchema, type ProjectFormValues } from "@/lib/validators/project";
import type { Project, WorkspaceMember } from "@/types/database";

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProject?: Project | null;
  initialMemberIds?: string[];
  members: WorkspaceMember[];
  currentUserId?: string;
  isSubmitting: boolean;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  initialProject,
  initialMemberIds,
  members,
  currentUserId,
  isSubmitting,
  onSubmit,
}: ProjectFormDialogProps) {
  const isEditing = Boolean(initialProject);
  const [memberSearch, setMemberSearch] = React.useState("");

  const activeWorkspaceMembers = React.useMemo(
    () =>
      members.filter(
        (m) => m.is_active !== false && m.profile?.is_active !== false
      ),
    [members]
  );

  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: initialProject?.name ?? "",
      description: initialProject?.description ?? "",
      status: initialProject?.status ?? "active",
      priority: initialProject?.priority ?? "medium",
      start_date: initialProject?.start_date ?? "",
      end_date: initialProject?.end_date ?? "",
      manager_id: initialProject?.manager_id ?? currentUserId ?? null,
      member_ids: initialMemberIds ?? [],
    },
  });

  React.useEffect(() => {
    if (!open) return;
    const defaultManager = initialProject?.manager_id ?? currentUserId ?? null;
    const mergedMembers = Array.from(
      new Set([
        ...(defaultManager ? [defaultManager] : []),
        ...(initialMemberIds ?? []),
      ])
    );
    form.reset({
      name: initialProject?.name ?? "",
      description: initialProject?.description ?? "",
      status: initialProject?.status ?? "active",
      priority: initialProject?.priority ?? "medium",
      start_date: initialProject?.start_date ?? "",
      end_date: initialProject?.end_date ?? "",
      manager_id: defaultManager,
      member_ids: mergedMembers,
    });
    setMemberSearch("");
  }, [open, initialProject, initialMemberIds, currentUserId, form]);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = form;

  const selectedManagerId = watch("manager_id");
  const selectedMemberIds = watch("member_ids") ?? [];

  const toggleProjectMember = (userId: string) => {
    if (userId === selectedManagerId) return;
    const exists = selectedMemberIds.includes(userId);
    const next = exists
      ? selectedMemberIds.filter((id) => id !== userId)
      : [...selectedMemberIds, userId];
    setValue("member_ids", next, { shouldDirty: true });
  };

  const eligibleManagers = activeWorkspaceMembers.filter(
    (m) => m.role === "admin" || m.role === "project_manager"
  );
  const managerChoices =
    eligibleManagers.length > 0 ? eligibleManagers : activeWorkspaceMembers;

  const filteredMembers = React.useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return activeWorkspaceMembers.filter((m) => {
      if (!q) return true;
      const name = (m.profile?.full_name ?? "").toLowerCase();
      const email = (m.profile?.email ?? "").toLowerCase();
      const dept = (m.profile?.department ?? "").toLowerCase();
      return name.includes(q) || email.includes(q) || dept.includes(q);
    });
  }, [activeWorkspaceMembers, memberSearch]);

  const selectedMemberProfiles = activeWorkspaceMembers.filter(
    (m) =>
      m.user_id === selectedManagerId || selectedMemberIds.includes(m.user_id)
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit project" : "Create new project"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update project timeline, priority, status, manager, or allocated team members."
              : "Define project scope, schedule, manager, and allocated workspace team members."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="proj-name">Project name</Label>
            <Input
              id="proj-name"
              placeholder="e.g., Annual Cultural Festival 2027"
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
            {errors.name && (
              <p className="text-xs text-status-overdueInk">{errors.name.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="proj-desc">Description</Label>
            <Textarea
              id="proj-desc"
              placeholder="Key deliverables, coordinator expectations, and milestones..."
              aria-invalid={Boolean(errors.description)}
              {...register("description")}
            />
            {errors.description && (
              <p className="text-xs text-status-overdueInk">
                {errors.description.message}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="proj-priority">Priority</Label>
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="proj-priority">
                      <SelectValue placeholder="Select priority" />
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
              <Label htmlFor="proj-status">Status</Label>
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={!isEditing}
                  >
                    <SelectTrigger id="proj-status">
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="on_hold">On Hold</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="archived">Archived</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="proj-start">Start date</Label>
              <Input id="proj-start" type="date" {...register("start_date")} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="proj-end">Target end date</Label>
              <Input
                id="proj-end"
                type="date"
                aria-invalid={Boolean(errors.end_date)}
                {...register("end_date")}
              />
              {errors.end_date && (
                <p className="text-xs text-status-overdueInk">
                  {errors.end_date.message}
                </p>
              )}
            </div>
          </div>

          {managerChoices.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="proj-manager">Project manager</Label>
              <Controller
                control={control}
                name="manager_id"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    onValueChange={(val) => {
                      const nextMgr = val || null;
                      field.onChange(nextMgr);
                      if (nextMgr && !selectedMemberIds.includes(nextMgr)) {
                        setValue("member_ids", [...selectedMemberIds, nextMgr], {
                          shouldDirty: true,
                        });
                      }
                    }}
                  >
                    <SelectTrigger id="proj-manager">
                      <SelectValue placeholder="Select project manager" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {managerChoices.map((member) => (
                          <SelectItem key={member.user_id} value={member.user_id}>
                            {member.profile?.full_name ?? member.profile?.email ?? "Member"}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.manager_id && (
                <p className="text-xs text-status-overdueInk">
                  {errors.manager_id.message}
                </p>
              )}
            </div>
          )}

          {/* Searchable Multi-Select: Assign Project Members */}
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-ivory-soft/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="proj-member-search"
                className="flex items-center gap-1.5 text-xs font-semibold text-forest"
              >
                <Users className="size-3.5" aria-hidden="true" />
                Assign Project Members ({selectedMemberProfiles.length} selected)
              </Label>
              {selectedMemberIds.some((id) => id !== selectedManagerId) && (
                <button
                  type="button"
                  onClick={() =>
                    setValue(
                      "member_ids",
                      selectedManagerId ? [selectedManagerId] : [],
                      { shouldDirty: true }
                    )
                  }
                  className="text-xs text-ink-secondary hover:text-ink"
                >
                  Clear contributors
                </button>
              )}
            </div>

            {/* Selected Member Pills */}
            {selectedMemberProfiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedMemberProfiles.map((m) => {
                  const name = m.profile?.full_name ?? m.profile?.email ?? "Member";
                  const isMgr = m.user_id === selectedManagerId;
                  return (
                    <span
                      key={m.user_id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white py-0.5 pl-1 pr-2 text-xs text-ink shadow-sm"
                    >
                      <Avatar className="size-5">
                        <AvatarFallback className="text-[9px]">
                          {getInitials(name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="max-w-[140px] truncate font-medium">{name}</span>
                      {isMgr ? (
                        <Badge variant="gold" className="px-1.5 py-0 text-[10px]">
                          Manager
                        </Badge>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleProjectMember(m.user_id)}
                          aria-label={`Remove ${name} from project`}
                          className="rounded-full p-0.5 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Search Input */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-secondary"
                aria-hidden="true"
              />
              <Input
                id="proj-member-search"
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search active workspace employees..."
                aria-label="Search project members"
                className="h-8 bg-white pl-8 text-xs"
              />
            </div>

            {/* Scrollable Employee Multi-Select List */}
            <div
              role="listbox"
              aria-label="Workspace employees"
              aria-multiselectable="true"
              className="flex max-h-40 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line bg-white"
            >
              {filteredMembers.length === 0 ? (
                <p className="p-3 text-center text-xs text-ink-secondary">
                  {activeWorkspaceMembers.length === 0
                    ? "No active employees found in this workspace."
                    : "No workspace members match your search."}
                </p>
              ) : (
                filteredMembers.map((member) => {
                  const name =
                    member.profile?.full_name ?? member.profile?.email ?? "Member";
                  const isMgr = member.user_id === selectedManagerId;
                  const isSelected =
                    isMgr || selectedMemberIds.includes(member.user_id);

                  return (
                    <button
                      key={member.user_id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isMgr}
                      onClick={() => toggleProjectMember(member.user_id)}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-ivory-soft/70 disabled:cursor-default disabled:bg-ivory-soft/40"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar className="size-6 shrink-0">
                          <AvatarFallback className="text-[10px]">
                            {getInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{name}</p>
                          <p className="truncate text-[11px] text-ink-secondary">
                            {member.profile?.department ?? "General"} ·{" "}
                            {getRoleLabel(member.role)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                          isSelected
                            ? "border-forest bg-forest text-ivory"
                            : "border-line bg-white"
                        }`}
                      >
                        {isSelected && <Check className="size-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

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
                  : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
