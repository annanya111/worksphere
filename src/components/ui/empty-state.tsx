import * as React from "react";
import { cn } from "@/lib/cn";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-white/70 px-6 py-10 text-center",
        className
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-full bg-ivory-soft text-forest">
        {icon}
      </div>
      <div className="flex max-w-md flex-col gap-1">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <p className="text-sm text-ink-secondary">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
