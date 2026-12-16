import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, Globe, Lock, Search, ShieldAlert, ShieldCheck, Users } from "lucide-react";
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
import {
  createRepositoryItemSchema,
  REPOSITORY_CATEGORIES,
  type RepositoryItemFormValues,
} from "@/lib/validators/repository";
import type { Project, RepositoryItem, WorkspaceMember } from "@/types/database";

interface RepositoryItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialItem?: RepositoryItem | null;
  projects: Pick<Project, "id" | "name">[];
  members: WorkspaceMember[];
  currentUserId?: string;
  vaultConfigured?: boolean;
  isSubmitting: boolean;
  onSubmit: (values: RepositoryItemFormValues) => Promise<void>;
}

export function RepositoryItemDialog({
  open,
  onOpenChange,
  initialItem,
  projects,
  members,
  currentUserId,
  vaultConfigured = false,
  isSubmitting,
  onSubmit,
}: RepositoryItemDialogProps) {
  const isEditing = Boolean(initialItem);
  const [memberSearch, setMemberSearch] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);

  const schema = React.useMemo(
    () => createRepositoryItemSchema(vaultConfigured),
    [vaultConfigured]
  );

  const activeWorkspaceMembers = React.useMemo(
    () =>
      members.filter(
        (m) =>
          m.is_active !== false &&
          m.profile?.is_active !== false &&
          m.user_id !== (initialItem?.created_by ?? currentUserId)
      ),
    [members, initialItem?.created_by, currentUserId]
  );

  const form = useForm<RepositoryItemFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initialItem?.title ?? "",
      category: initialItem?.category ?? "Useful Links",
      description: initialItem?.description ?? "",
      website_url: initialItem?.website_url ?? "",
      tagsText: (initialItem?.tags ?? []).join(", "),
      project_id: initialItem?.project_id ?? null,
      visibility: initialItem?.visibility ?? "company",
      shared_user_ids: initialItem?.shared_user_ids ?? [],
      credential_username: initialItem?.credential_username ?? "",
      credential_password: "",
      has_existing_secret: Boolean(initialItem?.has_credential_password),
    },
  });

  React.useEffect(() => {
    if (!open) return;
    form.reset({
      title: initialItem?.title ?? "",
      category: initialItem?.category ?? "Useful Links",
      description: initialItem?.description ?? "",
      website_url: initialItem?.website_url ?? "",
      tagsText: (initialItem?.tags ?? []).join(", "),
      project_id: initialItem?.project_id ?? null,
      visibility: initialItem?.visibility ?? "company",
      shared_user_ids: initialItem?.shared_user_ids ?? [],
      credential_username: initialItem?.credential_username ?? "",
      credential_password: "",
      has_existing_secret: Boolean(initialItem?.has_credential_password),
    });
    setMemberSearch("");
    setShowPassword(false);
  }, [open, initialItem, form]);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = form;

  const category = watch("category");
  const isCredential = category === "Credentials";
  const visibility = watch("visibility");
  const selectedUserIds = watch("shared_user_ids") ?? [];

  React.useEffect(() => {
    if (isCredential && visibility === "company") {
      setValue("visibility", "selected", { shouldDirty: true });
    }
  }, [isCredential, visibility, setValue]);

  const toggleUser = (userId: string) => {
    const exists = selectedUserIds.includes(userId);
    const next = exists
      ? selectedUserIds.filter((id) => id !== userId)
      : [...selectedUserIds, userId];
    setValue("shared_user_ids", next, { shouldDirty: true });
  };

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit knowledge resource" : "Add repository resource"}
          </DialogTitle>
          <DialogDescription>
            Save links, procedures, institutional references, and project guides with company-scoped sharing controls.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-title">Title</Label>
            <Input
              id="repo-title"
              placeholder="e.g., Examination Hall Booking Checklist"
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
            {errors.title && (
              <p className="text-xs text-status-overdueInk">{errors.title.message}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="repo-category">Category</Label>
              <Controller
                control={control}
                name="category"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isEditing && initialItem?.category === "Credentials"}
                  >
                    <SelectTrigger id="repo-category">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {REPOSITORY_CATEGORIES.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                        {vaultConfigured ? (
                          <SelectItem value="Credentials">
                            Credentials (Encrypted Vault)
                          </SelectItem>
                        ) : (
                          <SelectItem value="Credentials" disabled>
                            Credentials (Disabled — requires server-side vault key)
                          </SelectItem>
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category && (
                <p className="text-xs text-status-overdueInk">
                  {errors.category.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="repo-project">Related project (optional)</Label>
              <Controller
                control={control}
                name="project_id"
                render={({ field }) => (
                  <Select
                    value={field.value ?? "__none"}
                    onValueChange={(v) => field.onChange(v === "__none" ? null : v)}
                  >
                    <SelectTrigger id="repo-project">
                      <SelectValue placeholder="Organization-wide" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="__none">Organization-wide resource</SelectItem>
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
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-url">Website URL (optional)</Label>
            <Input
              id="repo-url"
              type="url"
              placeholder="https://example.org/handbook"
              aria-invalid={Boolean(errors.website_url)}
              {...register("website_url")}
            />
            {errors.website_url && (
              <p className="text-xs text-status-overdueInk">
                {errors.website_url.message}
              </p>
            )}
          </div>

          {isCredential && (
            <div className="grid gap-3 rounded-xl border border-gold/50 bg-ivory-soft/80 p-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="repo-cred-username">Username or email</Label>
                <Input
                  id="repo-cred-username"
                  placeholder="e.g., portal-admin@organization.org"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.credential_username)}
                  {...register("credential_username")}
                />
                {errors.credential_username && (
                  <p className="text-xs text-status-overdueInk">
                    {errors.credential_username.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="repo-cred-password">
                  {isEditing ? "New password (optional)" : "Password"}
                </Label>
                <div className="relative">
                  <Input
                    id="repo-cred-password"
                    type={showPassword ? "text" : "password"}
                    placeholder={
                      isEditing
                        ? "Leave blank to keep existing password"
                        : "Enter secret password"
                    }
                    autoComplete="new-password"
                    className="pr-10"
                    aria-invalid={Boolean(errors.credential_password)}
                    {...register("credential_password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-forest"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {errors.credential_password && (
                  <p className="text-xs text-status-overdueInk">
                    {errors.credential_password.message}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-desc">
              {isCredential ? "Additional notes (optional)" : "Description & guidance"}
            </Label>
            <Textarea
              id="repo-desc"
              rows={3}
              placeholder={
                isCredential
                  ? "Optional environment notes, 2FA instructions, or recovery contacts..."
                  : "Summarize instructions, contact references, or notes for colleagues..."
              }
              aria-invalid={Boolean(errors.description)}
              {...register("description")}
            />
            {errors.description && (
              <p className="text-xs text-status-overdueInk">
                {errors.description.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-tags">Tags (comma-separated)</Label>
            <Input
              id="repo-tags"
              placeholder="e.g., Admissions, Handbook, Vendor"
              {...register("tagsText")}
            />
          </div>

          {isCredential ? (
            <div className="flex items-center gap-2 rounded-lg border border-line/80 bg-ivory-soft/60 px-2.5 py-1.5 text-xs text-ink-secondary">
              <ShieldCheck className="size-3.5 shrink-0 text-forest-secondary" aria-hidden="true" />
              <span>
                Your credentials are securely stored and accessible only to authorized members.
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-lg border border-line/80 bg-ivory-soft/60 px-2.5 py-1.5 text-xs text-ink-secondary">
              <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-forest-secondary" aria-hidden="true" />
              <span>
                {vaultConfigured
                  ? "Do not paste passwords into general descriptions — select the Credentials category instead."
                  : "Do not paste passwords into general knowledge entries. Credentials require server configuration."}
              </span>
            </div>
          )}

          {/* Sharing Permissions */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-ivory-soft/50 p-3.5">
            <Label className="text-xs font-semibold text-forest">
              Sharing permissions
            </Label>
            <Controller
              control={control}
              name="visibility"
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    {
                      value: "private" as const,
                      label: "Private",
                      hint: "Only me",
                      icon: Lock,
                    },
                    {
                      value: "company" as const,
                      label: "Company-wide",
                      hint: "Everyone in company",
                      icon: Globe,
                    },
                    {
                      value: "selected" as const,
                      label: "Selected",
                      hint: "Specific employees",
                      icon: Users,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = field.value === opt.value;
                    const disabledOpt = isCredential && opt.value === "company";
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={disabledOpt}
                        onClick={() => field.onChange(opt.value)}
                        aria-pressed={active}
                        className={`flex flex-col gap-0.5 rounded-xl border p-2.5 text-left transition-colors ${
                          disabledOpt
                            ? "cursor-not-allowed border-line bg-ivory-soft/40 opacity-50"
                            : active
                              ? "border-forest bg-white shadow-sm ring-1 ring-forest"
                              : "border-line bg-white/70 hover:bg-white"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-forest">
                          <Icon className="size-3.5" aria-hidden="true" />
                          {opt.label}
                        </span>
                        <span className="text-[11px] text-ink-secondary">
                          {disabledOpt ? "Disabled for credentials" : opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            />
            {errors.visibility && (
              <p className="text-xs text-status-overdueInk">{errors.visibility.message}</p>
            )}

            {visibility === "selected" && (
              <div className="flex flex-col gap-2 pt-1">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-secondary"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search employees to grant access..."
                    aria-label="Search shared employees"
                    className="h-8 bg-white pl-8 text-xs"
                  />
                </div>

                <div
                  role="listbox"
                  aria-label="Select authorized employees"
                  aria-multiselectable="true"
                  className="flex max-h-36 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line bg-white"
                >
                  {filteredMembers.length === 0 ? (
                    <p className="p-3 text-center text-xs text-ink-secondary">
                      No other active employees in this company workspace.
                    </p>
                  ) : (
                    filteredMembers.map((member) => {
                      const name =
                        member.profile?.full_name ?? member.profile?.email ?? "Employee";
                      const selected = selectedUserIds.includes(member.user_id);
                      return (
                        <button
                          key={member.user_id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => toggleUser(member.user_id)}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-ivory-soft/60"
                        >
                          <div className="flex min-w-0 items-center gap-2">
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
                              selected
                                ? "border-forest bg-forest text-ivory"
                                : "border-line bg-white"
                            }`}
                          >
                            {selected && <Check className="size-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
                <p className="text-[11px] text-ink-secondary">
                  {selectedUserIds.length} colleague(s) selected (you always retain owner access).
                </p>
              </div>
            )}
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
                  ? "Save resource"
                  : "Save to Repository"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
