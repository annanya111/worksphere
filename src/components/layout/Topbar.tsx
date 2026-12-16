import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  FolderKanban,
  ListChecks,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/hooks/useNotifications";
import { useProjects } from "@/hooks/useProjects";
import { useTasks } from "@/hooks/useTasks";
import { useToast } from "@/contexts/ToastContext";
import { getInitials } from "@/lib/cn";
import { formatRelativeTimestamp } from "@/lib/date-formatting";
import { getRoleLabel } from "@/lib/permissions";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Separator,
} from "@/components/ui/feedback";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/overlay";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { RoleBadge } from "@/components/ui/status-badges";

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const { profile, user, activeRole, activeWorkspace, signOut } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const { data: projects = [] } = useProjects();
  const { data: tasks = [] } = useTasks();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const mobileSearchInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (mobileSearchOpen) {
      mobileSearchInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

  const displayName =
    profile?.full_name ?? user?.email?.split("@")[0] ?? "Team Member";

  const matchedProjects = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return projects
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [projects, searchQuery]);

  const matchedTasks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return tasks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [tasks, searchQuery]);

  const handleSignOut = async () => {
    try {
      await signOut();
      toast({ title: "Signed out", variant: "info" });
      navigate("/login", { replace: true });
    } catch (err) {
      toast({
        title: "Sign out failed",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "error",
      });
    }
  };

  const renderSearchResults = (closeAfterSelect?: () => void) => (
    <div className="absolute left-0 right-0 top-11 z-50 max-h-80 overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-elevated">
      {matchedProjects.length === 0 && matchedTasks.length === 0 ? (
        <p className="px-3 py-2 text-xs text-ink-secondary">
          No projects or tasks match &ldquo;{searchQuery}&rdquo;.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {matchedProjects.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[11px] font-semibold text-ink-secondary">
                Projects
              </p>
              <ul>
                {matchedProjects.map((project) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      onMouseDown={() => {
                        setSearchQuery("");
                        closeAfterSelect?.();
                        navigate(`/projects/${project.id}`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-ivory-soft"
                    >
                      <FolderKanban className="size-4 shrink-0 text-forest" />
                      <span className="truncate font-medium text-ink">
                        {project.name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {matchedTasks.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[11px] font-semibold text-ink-secondary">
                Tasks
              </p>
              <ul>
                {matchedTasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onMouseDown={() => {
                        setSearchQuery("");
                        closeAfterSelect?.();
                        navigate(`/tasks?task=${task.id}`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-ivory-soft"
                    >
                      <ListChecks className="size-4 shrink-0 text-forest-secondary" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {task.title}
                        </p>
                        <p className="truncate text-xs text-ink-secondary">
                          {task.project?.name ?? "Standalone task"}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-white/95 px-3 backdrop-blur-sm sm:h-16 sm:gap-3 sm:px-6 print:hidden">
      {/* Expandable Mobile Search Overlay */}
      {mobileSearchOpen && (
        <div className="absolute inset-0 z-40 flex items-center gap-2 bg-white px-3 md:hidden">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
              aria-hidden="true"
            />
            <Input
              ref={mobileSearchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setMobileSearchOpen(false);
                }
              }}
              placeholder="Search projects and tasks..."
              aria-label="Search workspace"
              className="h-9 bg-ivory-soft/60 pl-9 text-sm"
            />
            {searchQuery.trim().length > 0 &&
              renderSearchResults(() => setMobileSearchOpen(false))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close search"
            onClick={() => {
              setMobileSearchOpen(false);
              setSearchQuery("");
            }}
            className="size-9 shrink-0"
          >
            <X className="size-4" />
          </Button>
        </div>
      )}

      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink hover:bg-ivory-soft lg:hidden"
        >
          <Menu className="size-5" />
        </button>

        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          <WorkSphereLogo variant="mark" className="size-7 shrink-0" />
        </div>

        {/* Desktop/Tablet Inline Global Search */}
        <div className="relative hidden w-full max-w-md md:block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            placeholder="Search projects and tasks..."
            aria-label="Global workspace search"
            className="h-9 bg-ivory-soft/60 pl-9 text-sm"
          />
          {searchFocused &&
            searchQuery.trim().length > 0 &&
            renderSearchResults()}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        {activeWorkspace && (
          <span className="hidden text-xs font-medium text-ink-secondary xl:inline">
            {activeWorkspace.name}
          </span>
        )}

        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          aria-label="Open search"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-ink transition-colors hover:bg-ivory-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary md:hidden"
        >
          <Search className="size-4" />
        </button>

        <Popover open={notifOpen} onOpenChange={setNotifOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
              className="relative flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-ink transition-colors hover:bg-ivory-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-forest">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[calc(100vw-1.5rem)] max-w-96 p-0 sm:w-96" align="end">
            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-ink">Notifications</p>
                <p className="text-[11px] text-ink-secondary">In-app alerts</p>
              </div>
              {unreadCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => markAllAsRead.mutate()}
                  disabled={markAllAsRead.isPending}
                >
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  Mark all read
                </Button>
              )}
            </div>
            <Separator />
            <div className="max-h-72 overflow-y-auto p-2">
              {notifications.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-ink-secondary">
                  You are all caught up.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {notifications.slice(0, 8).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (!item.is_read) markAsRead.mutate(item.id);
                          if (item.link_path) navigate(item.link_path);
                        }}
                        className={`flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-ivory-soft ${
                          !item.is_read ? "bg-ivory-soft/80" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {item.title}
                          </span>
                          {!item.is_read && (
                            <span className="size-2 rounded-full bg-forest" />
                          )}
                        </div>
                        <p className="text-xs text-ink-secondary">{item.message}</p>
                        <span className="text-[11px] text-ink-secondary/80">
                          {formatRelativeTimestamp(item.created_at)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Separator />
            <div className="p-2 text-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => {
                  setNotifOpen(false);
                  navigate("/notifications");
                }}
              >
                View all notifications
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Open user profile menu"
              className="flex items-center gap-2.5 rounded-xl border border-line bg-white py-1 pl-1.5 pr-2.5 transition-colors hover:bg-ivory-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
            >
              <Avatar className="size-7">
                {profile?.avatar_url && (
                  <AvatarImage src={profile.avatar_url} alt={displayName} />
                )}
                <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
              </Avatar>
              <div className="hidden text-left sm:block">
                <p className="max-w-[130px] truncate text-xs font-medium text-ink">
                  {displayName}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {getRoleLabel(activeRole)}
                </p>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <div className="px-2.5 py-2">
              <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
              <p className="truncate text-xs text-ink-secondary">{user?.email}</p>
              {activeRole && (
                <div className="mt-2">
                  <RoleBadge role={activeRole} />
                </div>
              )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => navigate("/settings")}>
                <Settings className="size-4 text-ink-secondary" />
                Profile &amp; Workspace Settings
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleSignOut}
              className="text-status-overdueInk focus:bg-status-overdueBg focus:text-status-overdueInk"
            >
              <LogOut className="size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
