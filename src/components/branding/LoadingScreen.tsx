import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";

interface LoadingScreenProps {
  message?: string;
}

export function LoadingScreen({
  message = "Preparing your WorkSphere workspace...",
}: LoadingScreenProps) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ivory px-4 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="flex size-16 items-center justify-center rounded-2xl border border-line bg-white shadow-card">
        <WorkSphereLogo variant="mark" className="size-10 animate-pulse" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-display text-xl text-forest">WorkSphere</p>
        <p className="text-sm text-ink-secondary">{message}</p>
      </div>
    </div>
  );
}
