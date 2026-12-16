import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  ListChecks,
  MoreVertical,
  Pencil,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useTeamDirectory,
  useTeamMutations,
  type TeamMemberWithWorkload,
} from "@/hooks/useTeam";
import { canManageEmployees, validateAdminMutationGuard } from "@/lib/permissions";
import { extractErrorMessage } from "@/lib/errors";
import { getInitials } from "@/lib/cn";
import {
  createEmployeeSchema,
  editEmployeeSchema,
  resetEmployeePasswordSchema,
  type CreateEmployeeValues,
  type EditEmployeeValues,
  type ResetEmployeePasswordValues,
} from "@/lib/validators/auth";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/overlay";
import { Alert, Avatar, AvatarFallback, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { RoleBadge } from "@/components/ui/status-badges";

function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%";
  const all = upper + lower + digits + symbols;

  const buf = new Uint32Array(12);
  crypto.getRandomValues(buf);
  const chars = [
    upper[buf[0] % upper.length],
    lower[buf[1] % lower.length],
    digits[buf[2] % digits.length],
    symbols[buf[3] % symbols.length],
  ];
  for (let i = 4; i < 12; i += 1) {
    chars.push(all[buf[i] % all.length]);
  }
  return chars.join("");
}

export function TeamPage() {
  const { activeRole, user, activeWorkspace } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: members = [], isLoading, error, refetch } = useTeamDirectory();
  const { createEmployee, updateEmployee, resetEmployeePassword } =
    useTeamMutations();

  const isAdmin = canManageEmployees(activeRole);

  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<"active" | "all" | "inactive">("active");

  const [createOpen, setCreateOpen] = React.useState(false);

  React.useEffect(() => {
    if (searchParams.get("add") === "1" && isAdmin) {
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("add");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, isAdmin]);
  const [showCreatePwd, setShowCreatePwd] = React.useState(false);
  const [editingMember, setEditingMember] =
    React.useState<TeamMemberWithWorkload | null>(null);
  const [resetTarget, setResetTarget] =
    React.useState<TeamMemberWithWorkload | null>(null);
  const [toggleActiveTarget, setToggleActiveTarget] =
    React.useState<TeamMemberWithWorkload | null>(null);
  const [showResetPwd, setShowResetPwd] = React.useState(false);

  // One-time temporary credential disclosure banner (cleared on dismiss)
  const [issuedCredentials, setIssuedCredentials] = React.useState<{
    fullName: string;
    email: string;
    temporaryPassword: string;
    context: "created" | "reset";
  } | null>(null);
  const [revealIssuedPwd, setRevealIssuedPwd] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<"email" | "pwd" | "url" | null>(null);

  const employeeLoginUrl = `${window.location.origin}/employee/login`;

  const dismissIssuedCredentials = () => {
    setIssuedCredentials(null);
    setRevealIssuedPwd(false);
    setCopiedKey(null);
  };

  const createForm = useForm<CreateEmployeeValues>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      fullName: "",
      email: "",
      temporaryPassword: "",
      department: "Operations",
      jobTitle: "Employee",
      role: "team_member",
    },
  });

  const editForm = useForm<EditEmployeeValues>({
    resolver: zodResolver(editEmployeeSchema),
    defaultValues: {
      fullName: "",
      department: "",
      jobTitle: "",
      role: "team_member",
      isActive: true,
    },
  });

  const resetForm = useForm<ResetEmployeePasswordValues>({
    resolver: zodResolver(resetEmployeePasswordSchema),
    defaultValues: { temporaryPassword: "" },
  });

  React.useEffect(() => {
    if (createOpen) {
      createForm.reset({
        fullName: "",
        email: "",
        temporaryPassword: generateTempPassword(),
        department: "Operations",
        jobTitle: "Employee",
        role: "team_member",
      });
      setShowCreatePwd(true);
    }
  }, [createOpen, createForm]);

  React.useEffect(() => {
    if (editingMember) {
      editForm.reset({
        fullName: editingMember.profile.full_name,
        department: editingMember.profile.department,
        jobTitle: editingMember.profile.job_title,
        role: editingMember.role,
        isActive: editingMember.is_active,
      });
    }
  }, [editingMember, editForm]);

  React.useEffect(() => {
    if (resetTarget) {
      resetForm.reset({ temporaryPassword: generateTempPassword() });
      setShowResetPwd(true);
    }
  }, [resetTarget, resetForm]);

  const filteredMembers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter === "active" && !m.is_active) return false;
      if (statusFilter === "inactive" && m.is_active) return false;
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (
        q &&
        !m.profile.full_name.toLowerCase().includes(q) &&
        !m.profile.email.toLowerCase().includes(q) &&
        !m.profile.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [members, search, roleFilter, statusFilter]);

  const handleCopy = async (value: string, key: "email" | "pwd" | "url") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast({ title: "Copy failed", variant: "error" });
    }
  };

  const handleCreateEmployee = async (values: CreateEmployeeValues) => {
    try {
      await createEmployee.mutateAsync(values);
      setRevealIssuedPwd(false);
      setIssuedCredentials({
        fullName: values.fullName,
        email: values.email.trim().toLowerCase(),
        temporaryPassword: values.temporaryPassword,
        context: "created",
      });
      setCreateOpen(false);
      toast({
        title: "Employee account created successfully",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not create employee account",
        description: extractErrorMessage(err, "Permission or server error."),
        variant: "error",
      });
    }
  };

  const handleEditEmployee = async (values: EditEmployeeValues) => {
    if (!editingMember || !user) return;
    const guardError = validateAdminMutationGuard({
      members,
      targetMemberId: editingMember.id,
      targetUserId: editingMember.user_id,
      currentUserId: user.id,
      nextRole: values.role,
      nextIsActive: values.isActive,
    });
    if (guardError) {
      toast({ title: "Action blocked", description: guardError, variant: "error" });
      return;
    }

    try {
      await updateEmployee.mutateAsync({
        memberId: editingMember.id,
        userId: editingMember.user_id,
        ...values,
      });
      setEditingMember(null);
      toast({ title: "Employee profile updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Update failed",
        description: extractErrorMessage(err, "Unauthorized"),
        variant: "error",
      });
    }
  };

  const handleResetPassword = async (values: ResetEmployeePasswordValues) => {
    if (!resetTarget) return;
    try {
      await resetEmployeePassword.mutateAsync({
        userId: resetTarget.user_id,
        temporaryPassword: values.temporaryPassword,
      });
      setRevealIssuedPwd(false);
      setIssuedCredentials({
        fullName: resetTarget.profile.full_name,
        email: resetTarget.profile.email,
        temporaryPassword: values.temporaryPassword,
        context: "reset",
      });
      setResetTarget(null);
      toast({
        title: "Employee password reset successfully",
        description: "Employee will be asked to set a new password at next sign-in.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Password reset failed",
        description: extractErrorMessage(err, "Could not reset password."),
        variant: "error",
      });
    }
  };

  const handleToggleActivation = async () => {
    if (!toggleActiveTarget || !user) return;
    const nextIsActive = !toggleActiveTarget.is_active;
    const guardError = validateAdminMutationGuard({
      members,
      targetMemberId: toggleActiveTarget.id,
      targetUserId: toggleActiveTarget.user_id,
      currentUserId: user.id,
      nextRole: toggleActiveTarget.role,
      nextIsActive,
    });
    if (guardError) {
      toast({ title: "Action blocked", description: guardError, variant: "error" });
      setToggleActiveTarget(null);
      return;
    }

    try {
      await updateEmployee.mutateAsync({
        memberId: toggleActiveTarget.id,
        userId: toggleActiveTarget.user_id,
        fullName: toggleActiveTarget.profile.full_name,
        department: toggleActiveTarget.profile.department,
        jobTitle: toggleActiveTarget.profile.job_title,
        role: toggleActiveTarget.role,
        isActive: nextIsActive,
      });
      toast({
        title: nextIsActive ? "Employee reactivated" : "Employee deactivated",
        description: nextIsActive
          ? "Access to company projects and tasks restored."
          : "Access revoked across all company resources immediately.",
        variant: "success",
      });
      setToggleActiveTarget(null);
    } catch (err) {
      toast({
        title: "Could not change account state",
        description: extractErrorMessage(err, "Could not update account status."),
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">
            {isAdmin ? "Team & Employee Management" : "Team Directory"}
          </h1>
          <p className="text-sm text-ink-secondary">
            {isAdmin
              ? `Provision employee accounts, assign roles, and monitor workload across ${activeWorkspace?.name ?? "your company"}.`
              : `View colleagues and task allocation across ${activeWorkspace?.name ?? "your company"}.`}
          </p>
        </div>

        {isAdmin && (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <UserPlus aria-hidden="true" />
            Add Employee
          </Button>
        )}
      </div>

      {/* One-time Temporary Credential Success Card */}
      {isAdmin && issuedCredentials && (
        <div
          role="region"
          aria-label="Employee login details"
          className="flex flex-col gap-3 rounded-2xl border border-forest/25 bg-status-completedBg/55 p-4 shadow-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-forest text-ivory">
                <CheckCircle2 className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-forest">
                  {issuedCredentials.context === "created"
                    ? "Employee account created successfully"
                    : "Employee password reset successfully"}
                </h2>
                <p className="mt-0.5 text-xs text-ink">
                  Share the login details below with your employee. They will be asked to set a new password when signing in for the first time.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissIssuedCredentials}
              className="rounded-md px-2 py-1 text-xs font-medium text-forest hover:bg-white/70"
            >
              Dismiss
            </button>
          </div>

          <div className="grid gap-2.5 lg:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-secondary">Email address</span>
                <strong className="block truncate font-mono text-ink">
                  {issuedCredentials.email}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(issuedCredentials.email, "email")}
                aria-label="Copy email address"
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 font-medium text-forest hover:bg-ivory-soft"
              >
                {copiedKey === "email" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copiedKey === "email" ? "Copied" : "Copy"}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-secondary">Temporary password</span>
                <strong className="block truncate font-mono text-ink">
                  {revealIssuedPwd ? issuedCredentials.temporaryPassword : "••••••••••••"}
                </strong>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRevealIssuedPwd((prev) => !prev)}
                  aria-label={revealIssuedPwd ? "Hide temporary password" : "Reveal temporary password"}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-forest hover:bg-ivory-soft"
                >
                  {revealIssuedPwd ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  {revealIssuedPwd ? "Hide" : "Reveal"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(issuedCredentials.temporaryPassword, "pwd")}
                  aria-label="Copy temporary password"
                  className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-forest hover:bg-ivory-soft"
                >
                  {copiedKey === "pwd" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedKey === "pwd" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-secondary">Employee login URL</span>
                <Link
                  to="/employee/login"
                  className="inline-flex max-w-full items-center gap-1 truncate font-medium text-forest hover:underline"
                >
                  <span className="truncate">{employeeLoginUrl}</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(employeeLoginUrl, "url")}
                aria-label="Copy employee login URL"
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 font-medium text-forest hover:bg-ivory-soft"
              >
                {copiedKey === "url" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copiedKey === "url" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or department..."
            aria-label="Search team members"
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-40" aria-label="Filter by role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="project_manager">Project Manager</SelectItem>
                <SelectItem value="team_member">Employee</SelectItem>
                <SelectItem value="viewer">Viewer</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          {isAdmin && (
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "active" | "all" | "inactive")}
            >
              <SelectTrigger className="w-36" aria-label="Filter by account status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="active">Active only</SelectItem>
                  <SelectItem value="inactive">Deactivated</SelectItem>
                  <SelectItem value="all">All accounts</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>{extractErrorMessage(error, "Failed to load team.")}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && members.length === 0 ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : filteredMembers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5" />}
          title="No matching team members"
          description="Adjust your search filters or create a new employee account."
        />
      ) : (
        <>
          {(() => {
            const renderActionsMenu = (m: (typeof filteredMembers)[number]) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    aria-label={`Actions for ${m.profile.full_name}`}
                  >
                    <MoreVertical className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {isAdmin && (
                    <DropdownMenuItem onSelect={() => setEditingMember(m)}>
                      <Pencil className="size-4 text-ink-secondary" aria-hidden="true" />
                      Edit Employee
                    </DropdownMenuItem>
                  )}
                  {isAdmin && (
                    <DropdownMenuItem onSelect={() => setResetTarget(m)}>
                      <KeyRound className="size-4 text-ink-secondary" aria-hidden="true" />
                      Reset Password
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={() => navigate(`/tasks?member=${m.user_id}`)}
                  >
                    <ListChecks className="size-4 text-ink-secondary" aria-hidden="true" />
                    View Assigned Tasks
                  </DropdownMenuItem>
                  {isAdmin && m.user_id !== user?.id && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => setToggleActiveTarget(m)}
                        className={
                          m.is_active
                            ? "text-status-overdueInk focus:bg-status-overdueBg/40 focus:text-status-overdueInk"
                            : "text-status-completedInk focus:bg-status-completedBg/50 focus:text-status-completedInk"
                        }
                      >
                        {m.is_active ? (
                          <>
                            <UserX className="size-4" aria-hidden="true" />
                            Deactivate Account
                          </>
                        ) : (
                          <>
                            <UserCheck className="size-4" aria-hidden="true" />
                            Reactivate Account
                          </>
                        )}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            );

            return (
              <>
                {/* Mobile & Tablet Employee Cards */}
                <div className="grid gap-3 md:grid-cols-2 lg:hidden">
                  {filteredMembers.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-card ${
                        !m.is_active ? "bg-ivory-soft/40 opacity-80" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="size-10 shrink-0">
                            <AvatarFallback>{getInitials(m.profile.full_name)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                              {m.profile.full_name}
                              {m.user_id === user?.id && (
                                <span className="ml-1 text-xs font-normal text-ink-secondary">
                                  (You)
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-ink-secondary">
                              {m.profile.email}
                            </p>
                          </div>
                        </div>
                        {renderActionsMenu(m)}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-ink">
                            {m.profile.department || "No department"}
                          </span>
                          {m.profile.job_title && (
                            <span className="text-ink-secondary">
                              {" · "}
                              {m.profile.job_title}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RoleBadge role={m.role} />
                          {m.is_active ? (
                            <Badge variant="green">Active</Badge>
                          ) : (
                            <Badge variant="danger">Deactivated</Badge>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 rounded-lg border border-line bg-ivory-soft/50 px-2 py-2 text-center">
                        <div>
                          <p className="text-[10px] text-ink-secondary">Projects</p>
                          <p className="text-sm font-semibold text-ink">
                            {m.assignedProjectsCount}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-ink-secondary">Active</p>
                          <p className="text-sm font-semibold text-status-progressInk">
                            {m.activeTasksCount}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-ink-secondary">Done</p>
                          <p className="text-sm font-semibold text-status-completedInk">
                            {m.completedTasksCount}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-ink-secondary">Overdue</p>
                          <p className="text-sm font-semibold text-status-overdueInk">
                            {m.overdueTasksCount}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto rounded-xl border border-line bg-white shadow-card lg:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line bg-ivory-soft/70 text-xs font-semibold text-ink-secondary">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Department &amp; Designation</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Projects</th>
                        <th className="px-4 py-3">Active</th>
                        <th className="px-4 py-3">Completed</th>
                        <th className="px-4 py-3">Overdue</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredMembers.map((m) => (
                        <tr
                          key={m.id}
                          className={
                            m.is_active
                              ? "hover:bg-ivory-soft/35"
                              : "bg-ivory-soft/30 opacity-75"
                          }
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar className="size-9">
                                <AvatarFallback>{getInitials(m.profile.full_name)}</AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-medium text-ink">
                                  {m.profile.full_name}
                                  {m.user_id === user?.id && (
                                    <span className="ml-1.5 text-xs text-ink-secondary">(You)</span>
                                  )}
                                </p>
                                <p className="text-xs text-ink-secondary">{m.profile.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-medium text-ink">{m.profile.department}</p>
                            <p className="text-ink-secondary">{m.profile.job_title}</p>
                          </td>
                          <td className="px-4 py-3">
                            <RoleBadge role={m.role} />
                          </td>
                          <td className="px-4 py-3">
                            {m.is_active ? (
                              <Badge variant="green">Active</Badge>
                            ) : (
                              <Badge variant="danger">Deactivated</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 font-medium text-ink">
                            {m.assignedProjectsCount}
                          </td>
                          <td className="px-4 py-3 font-medium text-status-progressInk">
                            {m.activeTasksCount}
                          </td>
                          <td className="px-4 py-3 font-medium text-status-completedInk">
                            {m.completedTasksCount}
                          </td>
                          <td className="px-4 py-3 font-semibold text-status-overdueInk">
                            {m.overdueTasksCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {renderActionsMenu(m)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </>
      )}

      {/* Admin: Create Employee Account Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create employee account</DialogTitle>
            <DialogDescription>
              Provision an organization login with a temporary password. The employee will be forced to change it on first sign-in.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit(handleCreateEmployee)}
            className="flex flex-col gap-3.5"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-name">Full name</Label>
              <Input
                id="emp-name"
                placeholder="e.g., Sohini Bhattacharya"
                aria-invalid={Boolean(createForm.formState.errors.fullName)}
                {...createForm.register("fullName")}
              />
              {createForm.formState.errors.fullName && (
                <p className="text-xs text-status-overdueInk">
                  {createForm.formState.errors.fullName.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-email">Company email</Label>
              <Input
                id="emp-email"
                type="email"
                placeholder="sohini@company.com"
                aria-invalid={Boolean(createForm.formState.errors.email)}
                {...createForm.register("email")}
              />
              {createForm.formState.errors.email && (
                <p className="text-xs text-status-overdueInk">
                  {createForm.formState.errors.email.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="emp-pwd">Temporary password</Label>
                <button
                  type="button"
                  onClick={() =>
                    createForm.setValue("temporaryPassword", generateTempPassword(), {
                      shouldValidate: true,
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest-secondary hover:underline"
                >
                  <RefreshCw className="size-3" />
                  Generate secure
                </button>
              </div>
              <div className="relative">
                <Input
                  id="emp-pwd"
                  type={showCreatePwd ? "text" : "password"}
                  className="pr-10 font-mono text-xs"
                  aria-invalid={Boolean(createForm.formState.errors.temporaryPassword)}
                  {...createForm.register("temporaryPassword")}
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePwd((v) => !v)}
                  aria-label={showCreatePwd ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink"
                >
                  {showCreatePwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {createForm.formState.errors.temporaryPassword && (
                <p className="text-xs text-status-overdueInk">
                  {createForm.formState.errors.temporaryPassword.message}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="emp-dept">Department</Label>
                <Input id="emp-dept" {...createForm.register("department")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="emp-title">Designation</Label>
                <Input id="emp-title" {...createForm.register("jobTitle")} />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-role">Organization role</Label>
              <select
                id="emp-role"
                className="h-10 rounded-lg border border-line bg-white px-3 text-sm"
                {...createForm.register("role")}
              >
                <option value="team_member">Employee</option>
                <option value="project_manager">Project Manager</option>
                <option value="admin">Admin</option>
                <option value="viewer">Viewer (Read-only)</option>
              </select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createEmployee.isPending}>
                {createEmployee.isPending ? "Creating..." : "Create employee"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin: Edit Employee Dialog */}
      <Dialog
        open={Boolean(editingMember)}
        onOpenChange={(open) => {
          if (!open) setEditingMember(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit employee details</DialogTitle>
            <DialogDescription>
              Update profile metadata and role for {editingMember?.profile.email}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit(handleEditEmployee)}
            className="flex flex-col gap-3.5"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-emp-name">Full name</Label>
              <Input id="edit-emp-name" {...editForm.register("fullName")} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-emp-dept">Department</Label>
                <Input id="edit-emp-dept" {...editForm.register("department")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-emp-title">Designation</Label>
                <Input id="edit-emp-title" {...editForm.register("jobTitle")} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-emp-role">Organization role</Label>
              <select
                id="edit-emp-role"
                className="h-10 rounded-lg border border-line bg-white px-3 text-sm"
                {...editForm.register("role")}
              >
                <option value="team_member">Employee</option>
                <option value="project_manager">Project Manager</option>
                <option value="admin">Admin</option>
                <option value="viewer">Viewer (Read-only)</option>
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingMember(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateEmployee.isPending}>
                {updateEmployee.isPending ? "Saving..." : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin: Reset Password Dialog */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset employee password</DialogTitle>
            <DialogDescription>
              Issue a new temporary password for this employee. Their current password and existing sessions will be invalidated immediately, and all assigned tasks, projects, and records remain intact.
            </DialogDescription>
          </DialogHeader>
          {resetTarget && (
            <div className="rounded-xl border border-line bg-ivory-soft/70 px-3 py-2 text-xs">
              <p className="font-semibold text-forest">{resetTarget.profile.full_name}</p>
              <p className="font-mono text-ink-secondary">{resetTarget.profile.email}</p>
            </div>
          )}
          <form
            onSubmit={resetForm.handleSubmit(handleResetPassword)}
            className="flex flex-col gap-3.5"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="reset-emp-pwd">Temporary password</Label>
                <button
                  type="button"
                  onClick={() =>
                    resetForm.setValue("temporaryPassword", generateTempPassword(), {
                      shouldValidate: true,
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest-secondary hover:underline"
                >
                  <RefreshCw className="size-3" />
                  Regenerate
                </button>
              </div>
              <div className="relative">
                <Input
                  id="reset-emp-pwd"
                  type={showResetPwd ? "text" : "password"}
                  className="pr-10 font-mono text-xs"
                  {...resetForm.register("temporaryPassword")}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPwd((v) => !v)}
                  aria-label={showResetPwd ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink"
                >
                  {showResetPwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {resetForm.formState.errors.temporaryPassword && (
                <p className="text-xs text-status-overdueInk">
                  {resetForm.formState.errors.temporaryPassword.message}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={resetEmployeePassword.isPending}>
                {resetEmployeePassword.isPending
                  ? "Resetting..."
                  : "Confirm password reset"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin: Activate / Deactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(toggleActiveTarget)}
        onOpenChange={(open) => {
          if (!open) setToggleActiveTarget(null);
        }}
        title={
          toggleActiveTarget?.is_active
            ? "Deactivate employee access?"
            : "Reactivate employee access?"
        }
        description={
          toggleActiveTarget?.is_active
            ? `${toggleActiveTarget.profile.full_name} will immediately lose access to all company projects, tasks, and documents.`
            : `Restore access for ${toggleActiveTarget?.profile.full_name} to this company workspace.`
        }
        confirmLabel={
          toggleActiveTarget?.is_active ? "Deactivate" : "Reactivate"
        }
        destructive={Boolean(toggleActiveTarget?.is_active)}
        isLoading={updateEmployee.isPending}
        onConfirm={handleToggleActivation}
      />
    </div>
  );
}
