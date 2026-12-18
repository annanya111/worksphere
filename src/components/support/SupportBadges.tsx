import { Badge } from "@/components/ui/badge";
import {
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_STATUS_LABELS,
} from "@/lib/validators/support";
import type { SupportPriority, SupportStatus } from "@/types/database";

const STATUS_VARIANTS: Record<
  SupportStatus,
  "gold" | "amber" | "green" | "neutral" | "forest"
> = {
  open: "gold",
  in_progress: "amber",
  awaiting_response: "forest",
  resolved: "green",
  closed: "neutral",
};

const PRIORITY_VARIANTS: Record<
  SupportPriority,
  "neutral" | "gold" | "amber" | "danger"
> = {
  low: "neutral",
  medium: "gold",
  high: "amber",
  urgent: "danger",
};

export function SupportStatusBadge({ status }: { status: SupportStatus }) {
  return (
    <Badge variant={STATUS_VARIANTS[status]}>
      {SUPPORT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function SupportPriorityBadge({
  priority,
}: {
  priority: SupportPriority;
}) {
  return (
    <Badge variant={PRIORITY_VARIANTS[priority]}>
      {SUPPORT_PRIORITY_LABELS[priority] ?? priority}
    </Badge>
  );
}
