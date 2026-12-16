import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck, Users, ArrowRight } from "lucide-react";
import { AuthLayout } from "@/pages/auth/AuthLayout";
import { useAuth } from "@/contexts/AuthContext";

export function LoginEntryPage() {
  const { user, activeWorkspace } = useAuth();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (user && activeWorkspace) {
      navigate("/overview", { replace: true });
    }
  }, [user, activeWorkspace, navigate]);

  return (
    <AuthLayout
      title="Welcome to WorkSphere"
      subtitle="Select your organization sign-in portal."
    >
      <div className="flex flex-col gap-3">
        <Link
          to="/employee/login"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 transition-all hover:border-forest hover:bg-ivory-soft/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-forest-light text-forest">
              <Users className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-forest">Employee Login</p>
              <p className="text-xs text-ink-secondary">
                Collaborate on tasks, projects, and documents
              </p>
            </div>
          </div>
          <ArrowRight className="size-4 text-ink-secondary transition-transform group-hover:translate-x-0.5 group-hover:text-forest" />
        </Link>

        <Link
          to="/admin/login"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 transition-all hover:border-forest hover:bg-ivory-soft/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-gold-soft text-gold-ink">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-forest">Admin Login</p>
              <p className="text-xs text-ink-secondary">
                Company administration, employee accounts &amp; settings
              </p>
            </div>
          </div>
          <ArrowRight className="size-4 text-ink-secondary transition-transform group-hover:translate-x-0.5 group-hover:text-forest" />
        </Link>
      </div>
    </AuthLayout>
  );
}
