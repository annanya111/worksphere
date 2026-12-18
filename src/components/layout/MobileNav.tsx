import * as React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { LifeBuoy, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import { NAV_ITEMS } from "@/components/layout/Sidebar";
import { useAuth } from "@/contexts/AuthContext";

interface MobileNavProps {
  open: boolean;
  onClose: () => void;
}

export function MobileNav({ open, onClose }: MobileNavProps) {
  const { activeWorkspace } = useAuth();
  const location = useLocation();
  const supportTo =
    location.pathname.startsWith("/support")
      ? "/support"
      : `/support?from=${encodeURIComponent(location.pathname)}`;

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <div
        className="fixed inset-0 bg-forest/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="fixed inset-y-0 left-0 flex w-72 flex-col overflow-y-auto bg-forest p-5 text-ivory shadow-elevated">
        <div className="flex items-center justify-between">
          <WorkSphereLogo variant="light" className="h-9" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[#C9D6CE] hover:bg-forest-secondary hover:text-ivory"
          >
            <X className="size-5" />
          </button>
        </div>

        {activeWorkspace && (
          <div className="mt-4 rounded-xl border border-[#245542] bg-[#184435] px-3 py-2.5">
            <p className="truncate text-sm font-medium text-ivory">
              {activeWorkspace.name}
            </p>
          </div>
        )}

        <nav className="mt-4 flex flex-col gap-1" aria-label="Mobile modules">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-forest-secondary text-ivory ring-1 ring-gold/40"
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
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-[#1E4A3A] pt-3">
          <NavLink
            to={supportTo}
            onClick={onClose}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-forest-secondary text-ivory ring-1 ring-gold/40"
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
                <span>Help & Support</span>
              </>
            )}
          </NavLink>
        </div>
      </div>
    </div>
  );
}
