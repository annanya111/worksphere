import * as React from "react";
import { useSearchParams } from "react-router-dom";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  LifeBuoy,
  Lock,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  getSupportAttachmentSignedUrl,
  useMySupportTickets,
  useSubmitSupportTicket,
  useSupportTicketDetail,
  useUserSupportReply,
} from "@/hooks/useSupport";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_STATUSES,
  SUPPORT_STATUS_LABELS,
  formatSupportPageLabel,
  sanitizeSupportPagePath,
  supportReplySchema,
  supportTicketSchema,
  validateSupportAttachmentFile,
  type SupportTicketFormValues,
} from "@/lib/validators/support";
import { formatRelativeTimestamp, formatShortDate } from "@/lib/date-formatting";
import { extractErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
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
import type { SupportStatus, SupportTicket } from "@/types/database";

export function SupportPage() {
  const { activeWorkspace } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const ticketParam = searchParams.get("ticket");
  const fromParam = searchParams.get("from");
  const capturedPage = React.useMemo(
    () => sanitizeSupportPagePath(fromParam || "/support"),
    [fromParam]
  );

  const [activeTab, setActiveTab] = React.useState<"submit" | "requests">(
    ticketParam ? "requests" : "submit"
  );
  const [selectedTicketId, setSelectedTicketId] = React.useState<string | null>(
    ticketParam
  );
  const [submittedTicket, setSubmittedTicket] =
    React.useState<SupportTicket | null>(null);

  // Filters for My Support Requests
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | SupportStatus>(
    "all"
  );

  // Screenshot upload state
  const [attachmentFile, setAttachmentFile] = React.useState<File | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = React.useState<
    string | null
  >(null);
  const [attachmentError, setAttachmentError] = React.useState<string | null>(
    null
  );
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Signed URL for viewing attachment in ticket detail
  const [detailSignedUrl, setDetailSignedUrl] = React.useState<string | null>(
    null
  );
  const [loadingSignedUrl, setLoadingSignedUrl] = React.useState(false);

  const { data: myTickets = [], isLoading: isLoadingTickets } =
    useMySupportTickets();
  const submitTicket = useSubmitSupportTicket();
  const userReply = useUserSupportReply();

  const detailQuery = useSupportTicketDetail(selectedTicketId);

  React.useEffect(() => {
    if (ticketParam) {
      setActiveTab("requests");
      setSelectedTicketId(ticketParam);
    }
  }, [ticketParam]);

  React.useEffect(() => {
    if (!attachmentFile) {
      setAttachmentPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachmentFile);
    setAttachmentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachmentFile]);

  const activeDetailTicket = detailQuery.data?.ticket ?? null;

  React.useEffect(() => {
    let active = true;
    const path = activeDetailTicket?.attachment_path;
    if (!path) {
      setDetailSignedUrl(null);
      return;
    }
    setLoadingSignedUrl(true);
    getSupportAttachmentSignedUrl(path)
      .then((url) => {
        if (active) setDetailSignedUrl(url);
      })
      .catch(() => {
        if (active) setDetailSignedUrl(null);
      })
      .finally(() => {
        if (active) setLoadingSignedUrl(false);
      });
    return () => {
      active = false;
    };
  }, [activeDetailTicket?.id, activeDetailTicket?.attachment_path]);

  const form = useForm<SupportTicketFormValues>({
    resolver: zodResolver(supportTicketSchema),
    defaultValues: {
      category: "Technical Issue",
      priority: "medium",
      subject: "",
      description: "",
    },
  });

  const [replyText, setReplyText] = React.useState("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    const validationErr = validateSupportAttachmentFile(file);
    if (validationErr) {
      setAttachmentError(validationErr);
      setAttachmentFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setAttachmentError(null);
    setAttachmentFile(file);
  };

  const clearAttachment = () => {
    setAttachmentFile(null);
    setAttachmentError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSubmit = async (values: SupportTicketFormValues) => {
    try {
      const result = await submitTicket.mutateAsync({
        ...values,
        currentPage: capturedPage,
        attachment: attachmentFile,
      });

      setSubmittedTicket(result.ticket);
      form.reset({
        category: "Technical Issue",
        priority: "medium",
        subject: "",
        description: "",
      });
      clearAttachment();

      if (result.attachmentWarning) {
        toast({
          title: `Ticket ${result.ticket.ticket_ref} submitted`,
          description: result.attachmentWarning,
          variant: "info",
        });
      } else {
        toast({
          title: `Ticket ${result.ticket.ticket_ref} submitted`,
          description:
            "Your request has been sent securely to WorkSphere Support.",
          variant: "success",
        });
      }
    } catch (err) {
      toast({
        title: "Could not submit support request",
        description: extractErrorMessage(err, "Unable to submit your support request."),
        variant: "error",
      });
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;

    const parsed = supportReplySchema.safeParse({ message: replyText });
    if (!parsed.success) {
      toast({
        title: "Check your message",
        description:
          parsed.error.issues[0]?.message ?? "Please enter a valid reply.",
        variant: "error",
      });
      return;
    }

    try {
      await userReply.mutateAsync({
        ticketId: selectedTicketId,
        message: parsed.data.message,
      });
      setReplyText("");
      toast({
        title: "Reply sent",
        description: "WorkSphere Support has received your message.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not send reply",
        description: extractErrorMessage(err, "Unable to send your reply."),
        variant: "error",
      });
    }
  };

  const filteredTickets = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myTickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticket_ref.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [myTickets, searchQuery, statusFilter]);

  const handleSelectTicket = (id: string) => {
    setSelectedTicketId(id);
    const next = new URLSearchParams(searchParams);
    next.set("ticket", id);
    setSearchParams(next, { replace: true });
  };

  const openTicketFromConfirmation = (id: string) => {
    setActiveTab("requests");
    handleSelectTicket(id);
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <LifeBuoy className="size-5 text-forest" aria-hidden="true" />
            <h1 className="font-display text-2xl text-ink sm:text-3xl">
              Help & Support
            </h1>
          </div>
          <p className="mt-1 text-sm text-ink-secondary">
            Need help? Report an issue, share feedback, or get assistance from
            the WorkSphere Support team.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-[#B8DCC7] bg-[#EEF7F2] px-3 py-1.5 text-xs font-medium text-forest">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Private &amp; Secure</span>
        </div>
      </div>

      <TabsPrimitive.Root
        value={activeTab}
        onValueChange={(val) => {
          const nextTab = val === "requests" ? "requests" : "submit";
          setActiveTab(nextTab);
          if (nextTab === "submit" && searchParams.has("ticket")) {
            const next = new URLSearchParams(searchParams);
            next.delete("ticket");
            setSearchParams(next, { replace: true });
          }
        }}
        className="flex flex-col gap-5"
      >
        <TabsPrimitive.List
          className="inline-flex w-full max-w-md rounded-xl border border-line bg-white p-1"
          aria-label="Help & Support sections"
        >
          <TabsPrimitive.Trigger
            value="submit"
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest",
              activeTab === "submit"
                ? "bg-forest text-ivory shadow-sm"
                : "text-ink-secondary hover:text-ink"
            )}
          >
            New Support Request
          </TabsPrimitive.Trigger>
          <TabsPrimitive.Trigger
            value="requests"
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest",
              activeTab === "requests"
                ? "bg-forest text-ivory shadow-sm"
                : "text-ink-secondary hover:text-ink"
            )}
          >
            <span>My Support Requests</span>
            {myTickets.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-semibold",
                  activeTab === "requests"
                    ? "bg-gold text-forest"
                    : "bg-ivory-soft text-ink"
                )}
              >
                {myTickets.length}
              </span>
            )}
          </TabsPrimitive.Trigger>
        </TabsPrimitive.List>

        <TabsPrimitive.Content value="submit" className="focus:outline-none">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="flex flex-col gap-5 lg:col-span-2">
              {submittedTicket && (
                <Card className="border-[#B8DCC7] bg-[#F2FAF5]">
                  <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 size-5 shrink-0 text-forest"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-forest">
                          Support request submitted — Reference{" "}
                          <span className="font-mono">
                            {submittedTicket.ticket_ref}
                          </span>
                        </p>
                        <p className="text-sm text-ink-secondary">
                          WorkSphere Support has received &ldquo;
                          {submittedTicket.subject}&rdquo;. You will receive an
                          in-app notification as soon as our support team
                          replies or updates the status.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        openTicketFromConfirmation(submittedTicket.id)
                      }
                      className="shrink-0"
                    >
                      View Request
                    </Button>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="font-display text-xl text-ink">
                    How can we help?
                  </CardTitle>
                  <CardDescription>
                    Tell us what happened, and our support team will help you
                    resolve it.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="flex flex-col gap-5"
                    noValidate
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="support-category">Category</Label>
                        <Select
                          value={form.watch("category")}
                          onValueChange={(value) =>
                            form.setValue(
                              "category",
                              value as SupportTicketFormValues["category"],
                              { shouldValidate: true }
                            )
                          }
                        >
                          <SelectTrigger id="support-category">
                            <SelectValue placeholder="Choose a category" />
                          </SelectTrigger>
                          <SelectContent>
                            {SUPPORT_CATEGORIES.map((cat) => (
                              <SelectItem key={cat} value={cat}>
                                {cat}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-2">
                        <Label htmlFor="support-priority">Priority</Label>
                        <Select
                          value={form.watch("priority")}
                          onValueChange={(value) =>
                            form.setValue(
                              "priority",
                              value as SupportTicketFormValues["priority"],
                              { shouldValidate: true }
                            )
                          }
                        >
                          <SelectTrigger id="support-priority">
                            <SelectValue placeholder="Select priority" />
                          </SelectTrigger>
                          <SelectContent>
                            {SUPPORT_PRIORITIES.map((prio) => (
                              <SelectItem key={prio} value={prio}>
                                {SUPPORT_PRIORITY_LABELS[prio]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label htmlFor="support-subject">Subject</Label>
                      <Input
                        id="support-subject"
                        placeholder="Brief summary of the issue or feedback"
                        maxLength={160}
                        aria-invalid={!!form.formState.errors.subject}
                        {...form.register("subject")}
                      />
                      {form.formState.errors.subject && (
                        <p className="text-xs text-[#9E2A2B]">
                          {form.formState.errors.subject.message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label htmlFor="support-description">
                        Description
                      </Label>
                      <Textarea
                        id="support-description"
                        rows={5}
                        placeholder="Tell us more about the issue or feedback you would like to share..."
                        maxLength={4000}
                        aria-invalid={!!form.formState.errors.description}
                        {...form.register("description")}
                      />
                      <div className="flex items-center justify-between text-xs text-ink-secondary">
                        <span>
                          {form.formState.errors.description ? (
                            <span className="text-[#9E2A2B]">
                              {form.formState.errors.description.message}
                            </span>
                          ) : (
                            "Minimum 10 characters. Do not paste passwords or private credentials."
                          )}
                        </span>
                        <span>
                          {(form.watch("description") ?? "").length}/4000
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label htmlFor="support-attachment">
                        Optional Screenshot (PNG, JPEG, or WEBP up to 5 MB)
                      </Label>
                      <input
                        ref={fileInputRef}
                        id="support-attachment"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleFileChange}
                        className="sr-only"
                      />

                      {!attachmentFile ? (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-ivory/60 px-4 py-5 text-sm text-ink-secondary transition-colors hover:border-forest hover:bg-ivory hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-forest"
                        >
                          <ImagePlus className="size-4 text-forest" />
                          <span>Attach a screenshot (optional)</span>
                        </button>
                      ) : (
                        <div className="flex flex-col gap-3 rounded-xl border border-line bg-ivory/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            {attachmentPreviewUrl && (
                              <img
                                src={attachmentPreviewUrl}
                                alt="Selected screenshot preview"
                                className="size-14 shrink-0 rounded-lg border border-line object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink">
                                {attachmentFile.name}
                              </p>
                              <p className="text-xs text-ink-secondary">
                                {(attachmentFile.size / 1024).toFixed(1)} KB
                              </p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={clearAttachment}
                            className="self-start text-[#9E2A2B] hover:bg-[#FCECEC] sm:self-center"
                          >
                            <Trash2 className="mr-1.5 size-4" />
                            Remove
                          </Button>
                        </div>
                      )}

                      {attachmentError && (
                        <p className="text-xs text-[#9E2A2B]">
                          {attachmentError}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      <Button
                        type="submit"
                        disabled={submitTicket.isPending}
                        className="min-w-[170px]"
                      >
                        {submitTicket.isPending
                          ? "Submitting..."
                          : "Submit Support Request"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-col gap-4">
              <Card className="bg-ivory/70">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2 text-forest">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    <CardTitle className="text-base font-semibold">
                      Your Privacy Matters
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-ink-secondary">
                  <p>
                    Your requests are sent directly to the WorkSphere Support
                    team. Your conversations remain private and are not visible
                    to your company administrators.
                  </p>
                  <div className="space-y-1.5 rounded-xl border border-line bg-white p-3 text-xs">
                    <p className="font-semibold text-ink">Request Details</p>
                    <p>
                      Workspace:{" "}
                      <span className="font-medium text-ink">
                        {activeWorkspace?.name ?? "Active workspace"}
                      </span>
                    </p>
                    <p>
                      Reported from:{" "}
                      <span className="font-medium text-ink">
                        {formatSupportPageLabel(capturedPage)}
                      </span>
                    </p>
                    <p className="pt-1 text-[11px] text-ink-secondary">
                      Your login credentials are never included in automatically
                      collected request details.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsPrimitive.Content>

        <TabsPrimitive.Content value="requests" className="focus:outline-none">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Ticket list panel */}
            <div
              className={cn(
                "flex flex-col gap-3 lg:col-span-5",
                selectedTicketId && "hidden lg:flex"
              )}
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
                    aria-hidden="true"
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search reference or subject..."
                    className="pl-9"
                    aria-label="Search my support requests"
                  />
                </div>
                <Select
                  value={statusFilter}
                  onValueChange={(v) =>
                    setStatusFilter(v as "all" | SupportStatus)
                  }
                >
                  <SelectTrigger className="sm:w-44" aria-label="Filter status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    {SUPPORT_STATUSES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {SUPPORT_STATUS_LABELS[st]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isLoadingTickets ? (
                <Card>
                  <CardContent className="p-6 text-sm text-ink-secondary">
                    Loading your support requests...
                  </CardContent>
                </Card>
              ) : filteredTickets.length === 0 ? (
                <EmptyState
                  icon={<LifeBuoy className="size-5" />}
                  title={
                    myTickets.length === 0
                      ? "No support requests yet"
                      : "No matching requests"
                  }
                  description={
                    myTickets.length === 0
                      ? "When you report an issue, complaint, or suggestion, it will appear here so you can track replies."
                      : "Try clearing your search or changing the status filter."
                  }
                  action={
                    myTickets.length === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setActiveTab("submit")}
                      >
                        Submit First Request
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredTickets.map((t) => {
                    const isSelected = t.id === selectedTicketId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectTicket(t.id)}
                        className={cn(
                          "flex w-full flex-col gap-2 rounded-xl border p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-forest",
                          isSelected
                            ? "border-forest bg-[#F4F8F5] shadow-sm"
                            : "border-line bg-white hover:border-forest/40"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-forest">
                            {t.ticket_ref}
                          </span>
                          <SupportStatusBadge status={t.status} />
                        </div>
                        <p className="line-clamp-1 text-sm font-semibold text-ink">
                          {t.subject}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                          <span>{t.category}</span>
                          <span>Updated {formatShortDate(t.updated_at)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Ticket conversation panel */}
            <div
              className={cn(
                "lg:col-span-7",
                !selectedTicketId && "hidden lg:block"
              )}
            >
              {!selectedTicketId ? (
                <EmptyState
                  icon={<MessageSquare className="size-5" />}
                  title="Select a support request"
                  description="Choose a ticket from the list to view full details, support responses, and reply."
                />
              ) : detailQuery.isLoading ? (
                <Card>
                  <CardContent className="p-6 text-sm text-ink-secondary">
                    Loading ticket conversation...
                  </CardContent>
                </Card>
              ) : detailQuery.error || !activeDetailTicket ? (
                <EmptyState
                  icon={<LifeBuoy className="size-5" />}
                  title="Ticket unavailable"
                  description="We could not load this support request or you do not have access to view it."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedTicketId(null)}
                    >
                      Back to list
                    </Button>
                  }
                />
              ) : (
                <Card>
                  <CardHeader className="border-b border-line pb-4">
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedTicketId(null)}
                          className="-ml-2 lg:hidden"
                        >
                          <ArrowLeft className="mr-1.5 size-4" />
                          All requests
                        </Button>
                        <span className="font-mono text-xs font-semibold text-forest">
                          {activeDetailTicket.ticket_ref}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <SupportPriorityBadge
                            priority={activeDetailTicket.priority}
                          />
                          <SupportStatusBadge
                            status={activeDetailTicket.status}
                          />
                        </div>
                      </div>
                      <CardTitle className="font-display text-xl text-ink">
                        {activeDetailTicket.subject}
                      </CardTitle>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                        <span>Category: {activeDetailTicket.category}</span>
                        <span>
                          Submitted:{" "}
                          {formatRelativeTimestamp(
                            activeDetailTicket.created_at
                          )}
                        </span>
                        {activeDetailTicket.current_page && (
                          <span>
                            Reported from:{" "}
                            <span className="font-medium text-ink">
                              {formatSupportPageLabel(
                                activeDetailTicket.current_page
                              )}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-5 pt-5">
                    <div className="rounded-xl border border-line bg-ivory/60 p-4 text-sm text-ink whitespace-pre-wrap">
                      {activeDetailTicket.description}
                    </div>

                    {activeDetailTicket.attachment_path && (
                      <div className="rounded-xl border border-line bg-white p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-medium text-ink">
                            <Paperclip className="size-3.5 text-forest" />
                            <span>
                              {activeDetailTicket.attachment_name ??
                                "Screenshot attachment"}
                            </span>
                          </div>
                          {detailSignedUrl && (
                            <a
                              href={detailSignedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                            >
                              Open full image
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                        {loadingSignedUrl ? (
                          <p className="mt-2 text-xs text-ink-secondary">
                            Loading attachment preview...
                          </p>
                        ) : detailSignedUrl ? (
                          <img
                            src={detailSignedUrl}
                            alt={
                              activeDetailTicket.attachment_name ??
                              "Support attachment"
                            }
                            className="mt-3 max-h-64 rounded-lg border border-line object-contain"
                          />
                        ) : null}
                      </div>
                    )}

                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-ink">
                        Conversation
                      </h3>

                      {(detailQuery.data?.replies ?? []).length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line px-4 py-4 text-center text-xs text-ink-secondary">
                          No replies yet. You will be notified as soon as
                          WorkSphere Support responds.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {(detailQuery.data?.replies ?? []).map((reply) => {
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
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      variant={isDev ? "forest" : "neutral"}
                                    >
                                      {isDev ? "WorkSphere Support" : "You"}
                                    </Badge>
                                  </div>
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
                    </div>

                    {activeDetailTicket.status === "closed" ? (
                      <div className="rounded-xl border border-line bg-ivory/60 px-4 py-3 text-xs text-ink-secondary">
                        This ticket is closed. If the issue persists, please
                        submit a new support request.
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSendReply}
                        className="flex flex-col gap-2.5 border-t border-line pt-4"
                      >
                        <Label htmlFor="user-ticket-reply">Add a reply</Label>
                        <Textarea
                          id="user-ticket-reply"
                          rows={3}
                          placeholder="Provide follow-up details or answer questions from the support team..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          maxLength={4000}
                        />
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={
                              userReply.isPending || !replyText.trim()
                            }
                          >
                            <Send className="mr-1.5 size-3.5" />
                            {userReply.isPending ? "Sending..." : "Send Reply"}
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsPrimitive.Content>
      </TabsPrimitive.Root>
    </div>
  );
}
