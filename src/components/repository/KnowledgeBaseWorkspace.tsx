import * as React from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  FolderKanban,
  Globe,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useProjects, useWorkspaceMembers } from "@/hooks/useProjects";
import {
  useCredentialVaultStatus,
  useRepositoryItems,
  useRepositoryMutations,
} from "@/hooks/useRepository";
import { canContribute } from "@/lib/permissions";
import { getInitials } from "@/lib/cn";
import { extractErrorMessage } from "@/lib/errors";
import { formatRelativeTimestamp, formatShortDate } from "@/lib/date-formatting";
import {
  ALL_REPOSITORY_CATEGORIES,
  REPOSITORY_CATEGORIES,
  type RepositoryItemFormValues,
} from "@/lib/validators/repository";
import type { RepositoryItem } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, Avatar, AvatarFallback, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { RepositoryItemDialog } from "@/components/repository/RepositoryItemDialog";

export function KnowledgeBaseWorkspace() {
  const { user, activeRole } = useAuth();
  const { toast } = useToast();
  const { data: items = [], isLoading, error, refetch } = useRepositoryItems();
  const { data: vaultStatus } = useCredentialVaultStatus();
  const vaultConfigured = Boolean(vaultStatus?.configured);
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();
  const { createItem, updateItem, deleteItem, revealCredential } = useRepositoryMutations();

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [tagFilter, setTagFilter] = React.useState<string>("all");
  const [projectFilter, setProjectFilter] = React.useState<string>("all");
  const [visibilityFilter, setVisibilityFilter] = React.useState<string>("all");
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [draftCategory, setDraftCategory] = React.useState("all");
  const [draftTag, setDraftTag] = React.useState("all");
  const [draftProject, setDraftProject] = React.useState("all");
  const [draftVisibility, setDraftVisibility] = React.useState("all");

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<RepositoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<RepositoryItem | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [revealedPasswords, setRevealedPasswords] = React.useState<Record<string, string>>({});
  const [loadingSecretId, setLoadingSecretId] = React.useState<string | null>(null);
  const revealTimersRef = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  React.useEffect(() => {
    const timers = revealTimersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const canContrib = canContribute(activeRole);

  const allTags = React.useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of items) {
      for (const tag of item.tags ?? []) {
        if (tag.trim()) tagSet.add(tag.trim());
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (tagFilter !== "all" && !(item.tags ?? []).includes(tagFilter)) return false;
      if (projectFilter !== "all" && item.project_id !== projectFilter) return false;
      if (visibilityFilter !== "all" && item.visibility !== visibilityFilter) return false;

      if (q) {
        const hay = [
          item.title,
          item.description,
          item.website_url,
          item.category,
          item.creator?.full_name ?? "",
          item.project?.name ?? "",
          ...(item.tags ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, tagFilter, projectFilter, visibilityFilter]);

  const handleSave = async (values: RepositoryItemFormValues) => {
    try {
      if (editingItem) {
        await updateItem.mutateAsync({ id: editingItem.id, values });
        toast({ title: "Knowledge resource updated", variant: "success" });
      } else {
        await createItem.mutateAsync(values);
        toast({ title: "Resource added to repository", variant: "success" });
      }
      setDialogOpen(false);
      setEditingItem(null);
    } catch (err) {
      toast({
        title: editingItem ? "Update failed" : "Could not add resource",
        description: extractErrorMessage(err, "Check permissions and fields."),
        variant: "error",
      });
    }
  };

  const handleCopyText = async (key: string, value: string, label = "Link copied") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
      toast({ title: label, variant: "success" });
    } catch {
      toast({ title: "Copy failed", variant: "error" });
    }
  };

  const handleToggleRevealPassword = async (itemId: string) => {
    if (revealedPasswords[itemId] !== undefined) {
      if (revealTimersRef.current[itemId]) {
        clearTimeout(revealTimersRef.current[itemId]);
        delete revealTimersRef.current[itemId];
      }
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }

    setLoadingSecretId(itemId);
    try {
      const res = await revealCredential.mutateAsync({ itemId, mode: "reveal" });
      setRevealedPasswords((prev) => ({ ...prev, [itemId]: res.password }));
      revealTimersRef.current[itemId] = setTimeout(() => {
        setRevealedPasswords((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      }, 30_000);
    } catch (err) {
      toast({
        title: "Cannot reveal password",
        description: extractErrorMessage(err, "You are not authorized to access this credential."),
        variant: "error",
      });
    } finally {
      setLoadingSecretId(null);
    }
  };

  const handleCopyPassword = async (itemId: string) => {
    setLoadingSecretId(itemId);
    try {
      const res = await revealCredential.mutateAsync({ itemId, mode: "copy" });
      await navigator.clipboard.writeText(res.password);
      setCopiedId(`pw-${itemId}`);
      setTimeout(() => setCopiedId((prev) => (prev === `pw-${itemId}` ? null : prev)), 2000);
      toast({ title: "Password copied securely", variant: "success" });
    } catch (err) {
      toast({
        title: "Cannot copy password",
        description: extractErrorMessage(err, "You are not authorized to copy this credential."),
        variant: "error",
      });
    } finally {
      setLoadingSecretId(null);
    }
  };

  const renderVisibilityBadge = (item: RepositoryItem) => {
    if (item.visibility === "private") {
      return (
        <Badge variant="neutral" className="gap-1">
          <Lock className="size-3" aria-hidden="true" />
          Private (Only me)
        </Badge>
      );
    }
    if (item.visibility === "selected") {
      const count = item.shared_user_ids?.length ?? 0;
      return (
        <Badge variant="gold" className="gap-1">
          <Users className="size-3" aria-hidden="true" />
          Selected ({count})
        </Badge>
      );
    }
    return (
      <Badge variant="green" className="gap-1">
        <Globe className="size-3" aria-hidden="true" />
        Company-wide
      </Badge>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header Action & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-card">
        <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          <div className="flex items-center gap-2 sm:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search knowledge resources, URLs, tags..."
                aria-label="Search knowledge base"
                className="pl-9"
              />
            </div>

            {(() => {
              const activeCount =
                (categoryFilter !== "all" ? 1 : 0) +
                (tagFilter !== "all" ? 1 : 0) +
                (projectFilter !== "all" ? 1 : 0) +
                (visibilityFilter !== "all" ? 1 : 0);
              return (
                <Button
                  type="button"
                  variant={mobileFiltersOpen || activeCount > 0 ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => {
                    setDraftCategory(categoryFilter);
                    setDraftTag(tagFilter);
                    setDraftProject(projectFilter);
                    setDraftVisibility(visibilityFilter);
                    setMobileFiltersOpen((v) => !v);
                  }}
                  aria-expanded={mobileFiltersOpen}
                  className="h-10 shrink-0 gap-1.5 md:hidden"
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>Filter</span>
                  {activeCount > 0 && (
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-forest text-[10px] font-bold text-ivory">
                      {activeCount}
                    </span>
                  )}
                </Button>
              );
            })()}
          </div>

          {canContrib && (
            <Button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setDialogOpen(true);
              }}
              className="w-full sm:w-auto"
            >
              <Plus aria-hidden="true" />
              Add Resource
            </Button>
          )}
        </div>

        {/* Mobile Collapsible Filters */}
        {mobileFiltersOpen && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-ivory-soft/50 p-3 md:hidden">
            <div className="grid gap-2">
              <Select value={draftCategory} onValueChange={setDraftCategory}>
                <SelectTrigger className="w-full" aria-label="Mobile filter by category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Categories</SelectItem>
                    {(vaultConfigured || items.some((i) => i.category === "Credentials")
                      ? ALL_REPOSITORY_CATEGORIES
                      : REPOSITORY_CATEGORIES
                    ).map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={draftTag} onValueChange={setDraftTag}>
                <SelectTrigger className="w-full" aria-label="Mobile filter by tag">
                  <SelectValue placeholder="Tag" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Tags</SelectItem>
                    {allTags.map((tag) => (
                      <SelectItem key={tag} value={tag}>
                        #{tag}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={draftProject} onValueChange={setDraftProject}>
                <SelectTrigger className="w-full" aria-label="Mobile filter by project">
                  <SelectValue placeholder="Project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Projects</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={draftVisibility} onValueChange={setDraftVisibility}>
                <SelectTrigger className="w-full" aria-label="Mobile filter by sharing">
                  <SelectValue placeholder="Sharing" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Sharing Scopes</SelectItem>
                    <SelectItem value="company">Company-wide</SelectItem>
                    <SelectItem value="selected">Selected employees</SelectItem>
                    <SelectItem value="private">Private (Only me)</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraftCategory("all");
                  setDraftTag("all");
                  setDraftProject("all");
                  setDraftVisibility("all");
                  setCategoryFilter("all");
                  setTagFilter("all");
                  setProjectFilter("all");
                  setVisibilityFilter("all");
                  setMobileFiltersOpen(false);
                }}
              >
                Clear Filters
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setCategoryFilter(draftCategory);
                  setTagFilter(draftTag);
                  setProjectFilter(draftProject);
                  setVisibilityFilter(draftVisibility);
                  setMobileFiltersOpen(false);
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        )}

        {/* Desktop Inline Filters */}
        <div className="hidden flex-wrap gap-2 md:flex">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-44" aria-label="Filter by category">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Categories</SelectItem>
                {(vaultConfigured || items.some((i) => i.category === "Credentials")
                  ? ALL_REPOSITORY_CATEGORIES
                  : REPOSITORY_CATEGORIES
                ).map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={tagFilter} onValueChange={setTagFilter}>
            <SelectTrigger className="w-40" aria-label="Filter by tag">
              <SelectValue placeholder="Tag" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Tags</SelectItem>
                {allTags.map((tag) => (
                  <SelectItem key={tag} value={tag}>
                    #{tag}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="w-48" aria-label="Filter by project">
              <SelectValue placeholder="Project" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={visibilityFilter} onValueChange={setVisibilityFilter}>
            <SelectTrigger className="w-44" aria-label="Filter by sharing">
              <SelectValue placeholder="Sharing" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Sharing Scopes</SelectItem>
                <SelectItem value="company">Company-wide</SelectItem>
                <SelectItem value="selected">Selected employees</SelectItem>
                <SelectItem value="private">Private (Only me)</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>{extractErrorMessage(error, "Could not load knowledge resources.")}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && items.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-52 rounded-xl" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-6" />}
          title={
            items.length === 0
              ? "No knowledge resources yet"
              : "No resources match your filters"
          }
          description={
            items.length === 0
              ? "Add institutional links, SOP instructions, vendor contacts, or project resources to share with your team."
              : "Adjust search, category, tag, or sharing filters."
          }
          action={
            items.length === 0 && canContrib ? (
              <Button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setDialogOpen(true);
                }}
              >
                <Plus aria-hidden="true" />
                Add Resource
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const creatorName = item.creator?.full_name ?? "Team Member";
            const canManage =
              item.created_by === user?.id ||
              (activeRole === "admin" && item.visibility !== "private");

            return (
              <Card
                key={item.id}
                className="flex flex-col justify-between transition-shadow hover:shadow-elevated"
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="outline">{item.category}</Badge>
                    {renderVisibilityBadge(item)}
                  </div>

                  <CardTitle className="mt-2 text-lg leading-snug text-forest">
                    {item.title}
                  </CardTitle>

                  <CardDescription className="line-clamp-3 text-xs leading-relaxed text-ink">
                    {item.description || "No description provided."}
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-col gap-3 pb-4">
                  {item.website_url && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-ivory-soft/60 px-2.5 py-1.5 text-xs">
                      <a
                        href={item.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 flex-1 items-center gap-1.5 truncate font-medium text-forest hover:underline"
                      >
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.website_url}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.id, item.website_url, "Link copied")}
                        aria-label={`Copy URL for ${item.title}`}
                        className="shrink-0 rounded p-1 text-ink-secondary hover:bg-white hover:text-ink"
                      >
                        {copiedId === item.id ? (
                          <Check className="size-3.5 text-forest" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {item.category === "Credentials" && (
                    <div className="flex flex-col gap-2 rounded-lg border border-gold/50 bg-ivory-soft/75 p-2.5 text-xs">
                      {item.credential_username && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-ink">
                            <span className="font-medium text-ink-secondary">User: </span>
                            <span className="font-mono">{item.credential_username}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                `user-${item.id}`,
                                item.credential_username ?? "",
                                "Username copied"
                              )
                            }
                            aria-label={`Copy username for ${item.title}`}
                            className="shrink-0 rounded p-1 text-ink-secondary hover:bg-white hover:text-forest"
                          >
                            {copiedId === `user-${item.id}` ? (
                              <Check className="size-3.5 text-forest" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2">
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <KeyRound className="size-3.5 shrink-0 text-forest" aria-hidden="true" />
                          <span className="truncate font-mono text-ink">
                            {revealedPasswords[item.id] ?? "••••••••••••"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            disabled={loadingSecretId === item.id}
                            aria-label={
                              revealedPasswords[item.id] !== undefined
                                ? `Hide password for ${item.title}`
                                : `Reveal password for ${item.title}`
                            }
                            onClick={() => void handleToggleRevealPassword(item.id)}
                          >
                            {revealedPasswords[item.id] !== undefined ? (
                              <>
                                <EyeOff className="size-3" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="size-3" />
                                Reveal
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            disabled={loadingSecretId === item.id}
                            aria-label={`Copy password for ${item.title}`}
                            onClick={() => void handleCopyPassword(item.id)}
                          >
                            {copiedId === `pw-${item.id}` ? (
                              <>
                                <Check className="size-3 text-forest" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" />
                                Copy
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.project && (
                    <Link
                      to={`/projects/${item.project.id}`}
                      className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-forest-secondary hover:underline"
                    >
                      <FolderKanban className="size-3.5" aria-hidden="true" />
                      {item.project.name}
                    </Link>
                  )}

                  {(item.tags ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setTagFilter((prev) => (prev === tag ? "all" : tag))
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] text-ink-secondary hover:bg-ivory-soft hover:text-forest"
                        >
                          <Tag className="size-2.5" aria-hidden="true" />
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}

                  {item.visibility === "selected" && (item.shared_members?.length ?? 0) > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                      <span>Shared with:</span>
                      <div className="flex -space-x-1">
                        {item.shared_members!.slice(0, 4).map((m) => (
                          <Avatar
                            key={m.id}
                            title={m.full_name}
                            className="size-5 ring-1 ring-white"
                          >
                            <AvatarFallback className="text-[9px]">
                              {getInitials(m.full_name)}
                            </AvatarFallback>
                          </Avatar>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>

                <CardFooter className="justify-between border-t border-line pt-3 text-xs text-ink-secondary">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar className="size-6 shrink-0">
                      <AvatarFallback className="text-[10px]">
                        {getInitials(creatorName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{creatorName}</p>
                      <p className="text-[11px] text-ink-secondary">
                        Updated {formatRelativeTimestamp(item.updated_at)} ·{" "}
                        {formatShortDate(item.created_at)}
                      </p>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => {
                          setEditingItem(item);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${item.title}`}
                        className="text-status-overdueInk hover:bg-status-overdueBg"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <RepositoryItemDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingItem(null);
        }}
        initialItem={editingItem}
        projects={projects}
        members={members}
        currentUserId={user?.id}
        vaultConfigured={vaultConfigured}
        isSubmitting={createItem.isPending || updateItem.isPending}
        onSubmit={handleSave}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete repository resource?"
        description={`This will permanently remove "${deleteTarget?.title ?? ""}" from the Knowledge Base.`}
        confirmLabel="Delete resource"
        destructive
        isLoading={deleteItem.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteItem.mutateAsync(deleteTarget.id);
            toast({ title: "Resource deleted", variant: "success" });
            setDeleteTarget(null);
          } catch (err) {
            toast({
              title: "Delete failed",
              description: extractErrorMessage(err, "Only owners or admins may delete this."),
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
