import * as React from "react";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import { Alert } from "@/components/ui/feedback";
import { isSupabaseConfigured } from "@/lib/supabase";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <WorkSphereLogo variant="default" />
          <p className="text-xs font-medium tracking-wide text-ink-secondary">
            Plan. Connect. Achieve.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <Alert variant="warning">
            <div className="flex flex-col gap-1">
              <p className="font-semibold">Backend configuration required</p>
              <p className="text-xs leading-relaxed">
                Copy <code className="font-mono">.env.example</code> to{" "}
                <code className="font-mono">.env</code> and configure{" "}
                <code className="font-mono">VITE_SUPABASE_URL</code> and{" "}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
              </p>
            </div>
          </Alert>
        )}

        <div className="rounded-2xl border border-line border-t-4 border-t-gold bg-white p-6 shadow-card sm:p-8">
          <div className="mb-6 flex flex-col gap-1.5 text-center">
            <h1 className="font-display text-2xl text-forest sm:text-3xl">{title}</h1>
            <p className="text-sm text-ink-secondary">{subtitle}</p>
          </div>
          {children}
        </div>

        <p className="text-center text-xs text-ink-secondary">
          WorkSphere Multi-Tenant Company Workspace
        </p>
      </div>
    </main>
  );
}
