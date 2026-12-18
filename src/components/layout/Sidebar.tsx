import { NavLink, useLocation } from "react-router-dom";
import {
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Settings,
  Users,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import { useAuth } from "@/contexts/AuthContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/overlay";

export const NAV_ITEMS = [
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/tasks", label: "Tasks", icon: ListChecks },
  { to: "/calendar", label: "Calendar", icon: Calendar },
  { to: "/repository", label: "Repository", icon: BookOpen },
  { to: "/team", label: "Team", icon: Users },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const { activeWorkspace, memberships, switchWorkspace } = useAuth();
  const location = useLocation();
  const supportTo =
    location.pathname.startsWith("/support")
      ? "/support"
      : `/support?from=${encodeURIComponent(location.pathname)}`;

  return (
    <aside
      aria-label="Primary sidebar navigation"
      className={cn(
        "hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden bg-forest text-ivory border-r border-[#1E4A3A] transition-[width] duration-200 shrink-0 print:hidden",
        collapsed ? "w-[76px]" : "w-64"
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 p-4 pb-2">
        <NavLink
          to="/overview"
          className="flex items-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          aria-label="WorkSphere Overview"
        >
          {collapsed ? (
            <div className="flex size-10 items-center justify-center rounded-xl bg-white/10">
              <WorkSphereLogo variant="mark" className="size-7 brightness-110" />
            </div>
          ) : (
            <WorkSphereLogo variant="light" className="h-9" />
          )}
        </NavLink>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex size-8 items-center justify-center rounded-lg text-[#B9C7BE] transition-colors hover:bg-forest-secondary hover:text-ivory focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          {collapsed ? (
            <ChevronRight className="size-4" />
          ) : (
            <ChevronLeft className="size-4" />
          )}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 pt-2">

        {!collapsed && activeWorkspace && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#245542] bg-[#184435] px-3 py-2.5 text-left transition-colors hover:bg-forest-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ivory">
                    {activeWorkspace.name}
                  </span>
                </div>
                <ChevronsUpDown
                  className="size-4 shrink-0 text-[#B9C7BE]"
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuGroup>
                {memberships.map((m) => (
                  <DropdownMenuItem
                    key={m.workspace.id}
                    onClick={() => switchWorkspace(m.workspace.id)}
                    className="justify-between"
                  >
                    <span className="truncate">{m.workspace.name}</span>
                    {m.workspace.id === activeWorkspace.id && (
                      <Check className="size-4 text-forest" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <nav className="flex flex-col gap-1" aria-label="Main modules">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  collapsed && "justify-center px-0",
                  isActive
                    ? "bg-forest-secondary text-ivory shadow-sm ring-1 ring-gold/40"
                    : "text-[#C9D6CE] hover:bg-forest-secondary/60 hover:text-ivory"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      "size-4 shrink-0",
                      isActive ? "text-gold" : "text-[#B9C7BE]"
                    )}
                    aria-hidden="true"
                  />
                  {!collapsed && <span className="truncate">{label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-[#1E4A3A] pt-3">
          <NavLink
            to={supportTo}
            title={collapsed ? "Help & Support" : undefined}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                collapsed && "justify-center px-0",
                isActive
                  ? "bg-forest-secondary text-ivory shadow-sm ring-1 ring-gold/40"
                  : "text-[#C9D6CE] hover:bg-forest-secondary/60 hover:text-ivory"
              )
            }
          >
            {({ isActive }) => (
              <>
                <LifeBuoy
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-gold" : "text-[#B9C7BE]"
                  )}
                  aria-hidden="true"
                />
                {!collapsed && <span className="truncate">Help & Support</span>}
              </>
            )}
          </NavLink>
        </div>
      </div>
    </aside>
  );
}
