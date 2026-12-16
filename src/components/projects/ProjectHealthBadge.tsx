import { Activity, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlay";
import type { ProjectHealthResult } from "@/lib/project-health";

export function ProjectHealthBadge({ health }: { health: ProjectHealthResult }) {
  const variant =
    health.status === "On Track"
      ? "green"
      : health.status === "Needs Attention"
        ? "gold"
        : "danger";

  const Icon =
    health.status === "On Track"
      ? CheckCircle2
      : health.status === "Needs Attention"
        ? Activity
        : AlertTriangle;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
          aria-label={`Project health: ${health.status} (${health.score}/100). View breakdown.`}
        >
          <Badge variant={variant}>
            <Icon className="size-3" aria-hidden="true" />
            {health.status} · {health.score}
            <Info className="size-3 opacity-75" aria-hidden="true" />
          </Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3.5" align="start">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-forest">
              Rule-Based Health Score
            </span>
            <span className="text-xs font-bold text-ink">{health.score}/100</span>
          </div>
          <p className="text-[11px] text-ink-secondary">
            Calculated transparently from task completion ({health.completionRate}%), overdue tasks ({health.overdueCount}), and near-term unstarted deadlines ({health.upcomingDueSoonCount}).
          </p>
          <ul className="flex flex-col gap-1 border-t border-line pt-2 text-xs text-ink">
            {health.factors.map((factor, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-forest" />
                <span>{factor}</span>
              </li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
