import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Eye,
  EyeOff,
  ExternalLink,
  FilterX,
  History,
  Lock,
  LogOut,
  MessageSquare,
  NotebookPen,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { subDays, isAfter, isSameDay, parseISO } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useOwnerAddInternalNote,
  useOwnerReply,
  useOwnerTicketDetail,
  useOwnerTickets,
  useOwnerUpdateStatus,
  useOwnerWhoami,
} from "@/hooks/useSupport";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_STATUSES,
  SUPPORT_STATUS_LABELS,
  supportInternalNoteSchema,
  supportOwnerSignInSchema,
  supportReplySchema,
} from "@/lib/validators/support";
import { formatRelativeTimestamp, formatShortDate } from "@/lib/date-formatting";
import { extractErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  SupportPriorityBadge,
  SupportStatusBadge,
} from "@/components/support/SupportBadges";
import type {
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from "@/types/database";

type DateWindow = "all" | "today" | "7d" | "30d";

export function DeveloperSupportPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTicketId = searchParams.get("ticket");
  const [selectedTicketId, setSelectedTicketId] = React.useState<string | null>(
    initialTicketId
  );

  // Sign-in form state for unauthenticated developer access
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [signInError, setSignInError] = React.useState<string | null>(null);
  const [signingIn, setSigningIn] = React.useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<
    "all" | SupportCategory
  >("all");
  const [companyFilter, setCompanyFilter] = React.useState<string>("all");
  const [priorityFilter, setPriorityFilter] = React.useState<
    "all" | SupportPriority
  >("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | SupportStatus>(
    "all"
  );
  const [dateFilter, setDateFilter] = React.useState<DateWindow>("all");

  // Composers
  const [replyMessage, setReplyMessage] = React.useState("");
  const [replyTargetStatus, setReplyTargetStatus] = React.useState<
    "keep" | SupportStatus
  >("awaiting_response");
  const [internalNoteText, setInternalNoteText] = React.useState("");

  const whoamiQuery = useOwnerWhoami(!!user);
  const isOwner = !!whoamiQuery.data?.isPlatformOwner;

  const ticketsQuery = useOwnerTickets(isOwner);
  const tickets = ticketsQuery.data ?? [];

  const detailQuery = useOwnerTicketDetail(selectedTicketId, isOwner);
  const ownerReply = useOwnerReply();
  const ownerUpdateStatus = useOwnerUpdateStatus();
  const ownerAddNote = useOwnerAddInternalNote();

  React.useEffect(() => {
    const paramId = searchParams.get("ticket");
    if (paramId) {
      setSelectedTicketId(paramId);
    }
  }, [searchParams]);

  const handleSelectTicket = (id: string) => {
    setSelectedTicketId(id);
    const next = new URLSearchParams(searchParams);
    next.set("ticket", id);
    setSearchParams(next, { replace: true });
  };

  const handleOwnerSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignInError(null);

    const parsed = supportOwnerSignInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setSignInError(
        parsed.error.issues[0]?.message ?? "Enter a valid email and password."
      );
      return;
    }

    setSigningIn(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
      });
      if (error) {
        setSignInError(error.message);
        return;
      }
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["owner-whoami"] });
    } catch (err) {
      setSignInError(extractErrorMessage(err, "Sign in failed. Check your credentials."));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    setSelectedTicketId(null);
  };

  const companyOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tickets) {
      map.set(t.workspace_id, t.company_name);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [tickets]);

  const stats = React.useMemo(() => {
    let open = 0;
    let pending = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === "open") open += 1;
      else if (
        t.status === "in_progress" ||
        t.status === "awaiting_response"
      ) {
        pending += 1;
      } else if (t.status === "resolved" || t.status === "closed") {
        resolved += 1;
      }
    }
    return { open, pending, resolved, total: tickets.length };
  }, [tickets]);

  const filteredTickets = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    return tickets.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) {
        return false;
      }
      if (companyFilter !== "all" && t.workspace_id !== companyFilter) {
        return false;
      }
      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }
      if (statusFilter !== "all" && t.status !== statusFilter) {
        return false;
      }
      if (dateFilter !== "all") {
        const created = parseISO(t.created_at);
        if (dateFilter === "today" && !isSameDay(created, now)) return false;
        if (dateFilter === "7d" && !isAfter(created, subDays(now, 7))) {
          return false;
        }
        if (dateFilter === "30d" && !isAfter(created, subDays(now, 30))) {
          return false;
        }
      }
      if (!q) return true;
      return (
        t.ticket_ref.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.company_name.toLowerCase().includes(q) ||
        (t.requester?.full_name ?? "").toLowerCase().includes(q) ||
        (t.requester?.email ?? "").toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [
    tickets,
    searchQuery,
    categoryFilter,
    companyFilter,
    priorityFilter,
    statusFilter,
    dateFilter,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    categoryFilter !== "all" ||
    companyFilter !== "all" ||
    priorityFilter !== "all" ||
    statusFilter !== "all" ||
    dateFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setCategoryFilter("all");
    setCompanyFilter("all");
    setPriorityFilter("all");
    setStatusFilter("all");
    setDateFilter("all");
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;

    const parsed = supportReplySchema.safeParse({ message: replyMessage });
    if (!parsed.success) {
      toast({
        title: "Invalid reply",
        description: parsed.error.issues[0]?.message ?? "Reply is required.",
        variant: "error",
      });
      return;
    }

    try {
      await ownerReply.mutateAsync({
        ticketId: selectedTicketId,
        message: parsed.data.message,
        status: replyTargetStatus === "keep" ? undefined : replyTargetStatus,
      });
      setReplyMessage("");
      toast({
        title: "Reply sent",
        description: "The user has been notified of your response.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not send reply",
        description: extractErrorMessage(err, "Unable to deliver reply."),
        variant: "error",
      });
    }
  };

  const handleStatusChange = async (status: SupportStatus) => {
    if (!selectedTicketId) return;
    try {
      await ownerUpdateStatus.mutateAsync({
        ticketId: selectedTicketId,
        status,
      });
      toast({
        title: "Status updated",
        description: `Ticket marked as ${SUPPORT_STATUS_LABELS[status]}.`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Failed to update status",
        description: extractErrorMessage(err, "Unable to update ticket status."),
        variant: "error",
      });
    }
  };

  const handleAddInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;

    const parsed = supportInternalNoteSchema.safeParse({
      note: internalNoteText,
    });
    if (!parsed.success) {
      toast({
        title: "Invalid note",
        description: parsed.error.issues[0]?.message ?? "Note cannot be empty.",
        variant: "error",
      });
      return;
    }

    try {
      await ownerAddNote.mutateAsync({
        ticketId: selectedTicketId,
        note: parsed.data.note,
      });
      setInternalNoteText("");
      toast({
        title: "Internal note saved",
        description: "Visible strictly to platform developers.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Failed to save note",
        description: extractErrorMessage(err, "Unable to save internal note."),
        variant: "error",
      });
    }
  };

  // 1. Loading auth or verification state
  if (authLoading || (!!user && whoamiQuery.isLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory p-6">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <WorkSphereLogo variant="dark" className="h-9" />
            <p className="text-sm text-ink-secondary">
              Verifying WorkSphere platform owner credentials...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 2. Unauthenticated: dedicated Platform Owner sign-in gate
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <WorkSphereLogo variant="dark" className="h-10" />
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#B8DCC7] bg-[#EEF7F2] px-3 py-1 text-xs font-medium text-forest">
              <Terminal className="size-3.5" aria-hidden="true" />
              <span>Platform Owner Portal</span>
            </div>
            <h1 className="mt-3 font-display text-2xl text-ink">
              Developer Support Console
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Sign in with your provisioned WorkSphere platform owner account.
            </p>
          </div>

          <Card>
            <CardContent className="p-6">
              <form
                onSubmit={handleOwnerSignIn}
                className="flex flex-col gap-4"
                noValidate
              >
                {signInError && (
                  <div className="rounded-xl border border-[#E8BABA] bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#9E2A2B]">
                    {signInError}
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="owner-email">Platform Owner Email</Label>
                  <Input
                    id="owner-email"
                    type="email"
                    autoComplete="email"
                    placeholder="developer@worksphere.app"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="owner-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="owner-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button type="submit" disabled={signingIn} className="w-full">
                  {signingIn ? "Signing In..." : "Sign In to Support Console"}
                </Button>
              </form>

              <p className="mt-4 border-t border-line pt-4 text-center text-xs text-ink-secondary">
                No public registration is available. Platform owners are
                provisioned strictly via server CLI.
              </p>
            </CardContent>
          </Card>

          <div className="text-center">
            <Link
              to="/login"
              className="text-xs font-medium text-forest hover:underline"
            >
              Go to Workspace Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 3. Authenticated non-owner: hard access denial
  if (!isOwner) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory px-4 py-10">
        <Card className="w-full max-w-lg border-[#E8BABA]">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-[#FDF2F2] text-[#9E2A2B]">
              <ShieldAlert className="size-6" aria-hidden="true" />
            </div>
            <CardTitle className="font-display text-2xl text-ink">
              Access Denied
            </CardTitle>
            <CardDescription className="text-sm text-ink-secondary">
              This portal is restricted exclusively to authorized WorkSphere
              platform developers. Regular company administrators and employees
              cannot view cross-workspace support tickets.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4 pb-6">
            <div className="rounded-lg border border-line bg-ivory/70 px-3.5 py-2 text-xs text-ink-secondary">
              Signed in as{" "}
              <span className="font-medium text-ink">{user.email}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button asChild variant="outline">
                <Link to="/overview">Return to Workspace</Link>
              </Button>
              <Button type="button" variant="ghost" onClick={handleSignOut}>
                <LogOut className="mr-1.5 size-4" />
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const detail = detailQuery.data;

  // 4. Verified Platform Owner Console
  return (
    <div className="min-h-screen bg-ivory text-ink">
      <header className="sticky top-0 z-30 border-b border-[#1E4A3A] bg-forest text-ivory">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <WorkSphereLogo variant="light" className="h-8" />
            <span className="hidden h-5 w-px bg-[#2C6550] sm:inline-block" />
            <div className="flex items-center gap-1.5 rounded-full bg-[#1C4D3B] px-2.5 py-1 text-xs font-medium text-gold">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              <span>Platform Owner Support Console</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-[#C9D6CE] md:inline">
              {whoamiQuery.data?.email ?? user.email}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                ticketsQuery.refetch();
                if (selectedTicketId) detailQuery.refetch();
              }}
              className="border-[#2D6953] bg-[#184435] text-ivory hover:bg-[#245542]"
            >
              <RefreshCw
                className={cn(
                  "mr-1.5 size-3.5",
                  ticketsQuery.isFetching && "animate-spin"
                )}
              />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleSignOut}
              className="text-[#C9D6CE] hover:bg-[#245542] hover:text-ivory"
            >
              <LogOut className="mr-1.5 size-3.5" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        {/* KPI counts */}
        <section
          aria-label="Support queue summary"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-ink-secondary">Open</p>
              <p className="mt-1 font-display text-2xl text-ink">
                {stats.open}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-ink-secondary">
                Pending Response / Work
              </p>
              <p className="mt-1 font-display text-2xl text-ink">
                {stats.pending}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-ink-secondary">
                Resolved &amp; Closed
              </p>
              <p className="mt-1 font-display text-2xl text-forest">
                {stats.resolved}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-ink-secondary">
                Total Requests
              </p>
              <p className="mt-1 font-display text-2xl text-ink">
                {stats.total}
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Search & Filters */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ticket ref, subject, company, or user..."
                  className="pl-9"
                  aria-label="Search all support tickets"
                />
              </div>

              <Select
                value={statusFilter}
                onValueChange={(v) =>
                  setStatusFilter(v as "all" | SupportStatus)
                }
              >
                <SelectTrigger aria-label="Filter by status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {SUPPORT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {SUPPORT_STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={priorityFilter}
                onValueChange={(v) =>
                  setPriorityFilter(v as "all" | SupportPriority)
                }
              >
                <SelectTrigger aria-label="Filter by priority">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  {SUPPORT_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {SUPPORT_PRIORITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={categoryFilter}
                onValueChange={(v) =>
                  setCategoryFilter(v as "all" | SupportCategory)
                }
              >
                <SelectTrigger aria-label="Filter by category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {SUPPORT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={companyFilter}
                onValueChange={setCompanyFilter}
              >
                <SelectTrigger aria-label="Filter by company">
                  <SelectValue placeholder="Company" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Companies</SelectItem>
                  {companyOptions.map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Calendar className="size-3.5 text-ink-secondary" />
                <span className="text-xs text-ink-secondary">Date:</span>
                {(
                  [
                    ["all", "All time"],
                    ["today", "Today"],
                    ["7d", "Last 7 days"],
                    ["30d", "Last 30 days"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDateFilter(val)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      dateFilter === val
                        ? "border-forest bg-forest text-ivory"
                        : "border-line bg-white text-ink-secondary hover:text-ink"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  className="text-xs"
                >
                  <FilterX className="mr-1.5 size-3.5" />
                  Clear filters
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Master-detail layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div
            className={cn(
              "flex flex-col gap-2.5 lg:col-span-5",
              selectedTicketId && "hidden lg:flex"
            )}
          >
            {ticketsQuery.isLoading ? (
              <Card>
                <CardContent className="p-6 text-sm text-ink-secondary">
                  Loading support queue...
                </CardContent>
              </Card>
            ) : ticketsQuery.error ? (
              <EmptyState
                icon={<ShieldAlert className="size-5" />}
                title="Could not load support queue"
                description={extractErrorMessage(
                  ticketsQuery.error,
                  "Unable to load support tickets."
                )}
              />
            ) : filteredTickets.length === 0 ? (
              <EmptyState
                icon={<MessageSquare className="size-5" />}
                title="No matching support tickets"
                description={
                  tickets.length === 0
                    ? "No support requests have been submitted yet."
                    : "Adjust your search or filters to view other tickets."
                }
              />
            ) : (
              filteredTickets.map((t) => {
                const active = t.id === selectedTicketId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTicket(t.id)}
                    className={cn(
                      "flex w-full flex-col gap-2 rounded-xl border p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-forest",
                      active
                        ? "border-forest bg-[#F4F8F5] shadow-sm"
                        : "border-line bg-white hover:border-forest/40"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-forest">
                        {t.ticket_ref}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <SupportPriorityBadge priority={t.priority} />
                        <SupportStatusBadge status={t.status} />
                      </div>
                    </div>
                    <p className="line-clamp-1 text-sm font-semibold text-ink">
                      {t.subject}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="size-3" />
                        {t.company_name}
                      </span>
                      <span>
                        {t.requester?.full_name ?? t.requester?.email ?? "User"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                      <span>{t.category}</span>
                      <span>
                        {t.reply_count ?? 0}{" "}
                        {(t.reply_count ?? 0) === 1 ? "reply" : "replies"} •{" "}
                        {formatShortDate(t.created_at)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div
            className={cn(
              "lg:col-span-7",
              !selectedTicketId && "hidden lg:block"
            )}
          >
            {!selectedTicketId ? (
              <EmptyState
                icon={<MessageSquare className="size-5" />}
                title="Select a ticket"
                description="Choose any support request from the queue to inspect diagnostics, reply to the requester, update status, or record internal developer notes."
              />
            ) : detailQuery.isLoading ? (
              <Card>
                <CardContent className="p-6 text-sm text-ink-secondary">
                  Loading ticket details...
                </CardContent>
              </Card>
            ) : detailQuery.error || !detail ? (
              <EmptyState
                icon={<ShieldAlert className="size-5" />}
                title="Could not load ticket detail"
                description={extractErrorMessage(
                  detailQuery.error,
                  "Ticket could not be loaded."
                )}
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedTicketId(null)}
                  >
                    Back to queue
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-col gap-5">
                <Card>
                  <CardHeader className="border-b border-line pb-4">
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedTicketId(null)}
                          className="-ml-2 lg:hidden"
                        >
                          <ArrowLeft className="mr-1.5 size-4" />
                          Back to queue
                        </Button>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-forest">
                            {detail.ticket.ticket_ref}
                          </span>
                          <SupportPriorityBadge
                            priority={detail.ticket.priority}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Label
                            htmlFor="dev-status-select"
                            className="text-xs text-ink-secondary"
                          >
                            Status:
                          </Label>
                          <Select
                            value={detail.ticket.status}
                            onValueChange={(v) =>
                              handleStatusChange(v as SupportStatus)
                            }
                            disabled={ownerUpdateStatus.isPending}
                          >
                            <SelectTrigger
                              id="dev-status-select"
                              className="h-8 w-44 text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SUPPORT_STATUSES.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {SUPPORT_STATUS_LABELS[s]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <CardTitle className="font-display text-xl text-ink">
                        {detail.ticket.subject}
                      </CardTitle>

                      <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-ivory/60 p-3 text-xs sm:grid-cols-2">
                        <div>
                          <span className="text-ink-secondary">Company: </span>
                          <span className="font-medium text-ink">
                            {detail.ticket.company_name}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-secondary">Requester: </span>
                          <span className="font-medium text-ink">
                            {detail.ticket.requester?.full_name ?? "User"} (
                            {detail.ticket.requester?.email ?? "—"})
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-secondary">Category: </span>
                          <span className="font-medium text-ink">
                            {detail.ticket.category}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-secondary">Page: </span>
                          <code className="rounded bg-white px-1.5 py-0.5 text-forest">
                            {detail.ticket.current_page || "/"}
                          </code>
                        </div>
                        <div>
                          <span className="text-ink-secondary">
                            Submitted:{" "}
                          </span>
                          <span className="text-ink">
                            {formatRelativeTimestamp(detail.ticket.created_at)}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-secondary">
                            Requester Role / Dept:{" "}
                          </span>
                          <span className="text-ink">
                            {detail.ticket.requester?.job_title ||
                              detail.ticket.requester?.department ||
                              "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-5 pt-5">
                    <div className="rounded-xl border border-line bg-white p-4 text-sm text-ink whitespace-pre-wrap">
                      {detail.ticket.description}
                    </div>

                    {detail.ticket.attachment_path && (
                      <div className="rounded-xl border border-line bg-ivory/50 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                            <Paperclip className="size-3.5 text-forest" />
                            {detail.ticket.attachment_name ?? "Screenshot"}
                          </span>
                          {detail.attachmentSignedUrl && (
                            <a
                              href={detail.attachmentSignedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                            >
                              Open signed URL
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                        {detail.attachmentSignedUrl ? (
                          <img
                            src={detail.attachmentSignedUrl}
                            alt={
                              detail.ticket.attachment_name ??
                              "Ticket screenshot"
                            }
                            className="mt-3 max-h-72 rounded-lg border border-line object-contain bg-white"
                          />
                        ) : (
                          <p className="mt-2 text-xs text-ink-secondary">
                            Attachment signed URL could not be loaded.
                          </p>
                        )}
                      </div>
                    )}

                    {/* User-visible conversation */}
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-ink">
                        Conversation with Requester
                      </h3>

                      {detail.replies.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line px-4 py-4 text-center text-xs text-ink-secondary">
                          No replies sent yet.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2.5">
                          {detail.replies.map((reply) => {
                            const isDev = reply.author_role === "developer";
                            return (
                              <div
                                key={reply.id}
                                className={cn(
                                  "rounded-xl border p-3.5 text-sm",
                                  isDev
                                    ? "border-[#B8DCC7] bg-[#F2FAF5]"
                                    : "border-line bg-white"
                                )}
                              >
                                <div className="mb-1.5 flex items-center justify-between gap-2">
                                  <Badge
                                    variant={isDev ? "forest" : "neutral"}
                                  >
                                    {isDev
                                      ? "Developer Reply"
                                      : reply.author?.full_name ?? "User"}
                                  </Badge>
                                  <span className="text-xs text-ink-secondary">
                                    {formatRelativeTimestamp(reply.created_at)}
                                  </span>
                                </div>
                                <p className="whitespace-pre-wrap text-ink">
                                  {reply.message}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <form
                        onSubmit={handleSendReply}
                        className="flex flex-col gap-3 rounded-xl border border-line bg-ivory/40 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label htmlFor="dev-reply-input">
                            Reply to User (visible to requester &amp; triggers
                            notification)
                          </Label>
                          <Select
                            value={replyTargetStatus}
                            onValueChange={(v) =>
                              setReplyTargetStatus(
                                v as "keep" | SupportStatus
                              )
                            }
                          >
                            <SelectTrigger className="h-8 w-52 text-xs">
                              <SelectValue placeholder="After replying..." />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="awaiting_response">
                                Set status: Awaiting Response
                              </SelectItem>
                              <SelectItem value="in_progress">
                                Set status: In Progress
                              </SelectItem>
                              <SelectItem value="resolved">
                                Set status: Resolved
                              </SelectItem>
                              <SelectItem value="keep">
                                Keep current status
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <Textarea
                          id="dev-reply-input"
                          rows={3}
                          placeholder="Write your response to the user..."
                          value={replyMessage}
                          onChange={(e) => setReplyMessage(e.target.value)}
                          maxLength={4000}
                        />
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={
                              ownerReply.isPending || !replyMessage.trim()
                            }
                          >
                            <Send className="mr-1.5 size-3.5" />
                            {ownerReply.isPending
                              ? "Sending Reply..."
                              : "Send Reply"}
                          </Button>
                        </div>
                      </form>
                    </div>
                  </CardContent>
                </Card>

                {/* Internal Developer Notes - strictly private */}
                <Card className="border-[#E9C44C] bg-[#FFFDF5]">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <NotebookPen className="size-4 text-forest" />
                        <CardTitle className="text-base font-semibold text-ink">
                          Internal Developer Notes
                        </CardTitle>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E9C44C] bg-[#FAF3D7] px-2.5 py-0.5 text-[11px] font-medium text-[#6B540D]">
                        <Lock className="size-3" />
                        Private — Hidden from users &amp; company admins
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <form
                      onSubmit={handleAddInternalNote}
                      className="flex flex-col gap-2"
                    >
                      <Textarea
                        rows={2}
                        placeholder="Record root-cause investigation, reproduction notes, or internal follow-ups..."
                        value={internalNoteText}
                        onChange={(e) => setInternalNoteText(e.target.value)}
                        maxLength={4000}
                      />
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          variant="outline"
                          disabled={
                            ownerAddNote.isPending || !internalNoteText.trim()
                          }
                        >
                          {ownerAddNote.isPending
                            ? "Saving..."
                            : "Save Internal Note"}
                        </Button>
                      </div>
                    </form>

                    {detail.internalNotes.length === 0 ? (
                      <p className="text-xs text-ink-secondary">
                        No internal notes recorded for this ticket yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2 pt-1">
                        {detail.internalNotes.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-lg border border-[#EDE2B8] bg-white px-3.5 py-2.5 text-xs"
                          >
                            <div className="mb-1 flex items-center justify-between text-[11px] text-ink-secondary">
                              <span className="font-medium text-ink">
                                {n.author?.full_name ??
                                  n.author?.email ??
                                  "Platform Owner"}
                              </span>
                              <span>
                                {formatRelativeTimestamp(n.created_at)}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap text-ink">
                              {n.note}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Support Audit Log */}
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <History className="size-4 text-ink-secondary" />
                      <CardTitle className="text-sm font-semibold text-ink">
                        Ticket Audit History
                      </CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {detail.auditLogs.length === 0 ? (
                      <p className="text-xs text-ink-secondary">
                        No audit events logged yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line text-xs">
                        {detail.auditLogs.map((log) => (
                          <li
                            key={log.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2"
                          >
                            <div>
                              <span className="font-medium text-ink">
                                {log.action}
                              </span>
                              <span className="ml-2 text-ink-secondary">
                                ({log.actor_role})
                              </span>
                            </div>
                            <span className="text-ink-secondary">
                              {formatRelativeTimestamp(log.created_at)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
