import * as React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { Topbar } from "@/components/layout/Topbar";
import { useRealtimeSync } from "@/hooks/useCommunication";

export function AppLayout() {
  useRealtimeSync();
  const { pathname } = useLocation();
  const mainRef = React.useRef<HTMLElement | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-ivory text-ink supports-[height:100dvh]:h-[100dvh] print:h-auto print:overflow-visible">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />
      <MobileNav open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col print:overflow-visible">
        <Topbar onOpenMobileMenu={() => setMobileNavOpen(true)} />

        <main
          ref={mainRef}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip overscroll-y-contain print:overflow-visible"
        >
          <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
