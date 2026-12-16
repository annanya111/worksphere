import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  Flag,
  PauseCircle,
  PlayCircle,
  Shield,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type {
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  WorkspaceRole,
} from "@/types/database";
import { getRoleLabel } from "@/lib/permissions";

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  switch (status) {
    case "active":
      return (
        <Badge variant="green">
          <PlayCircle className="size-3.5" aria-hidden="true" />
          Active
        </Badge>
      );
    case "on_hold":
      return (
        <Badge variant="amber">
          <PauseCircle className="size-3.5" aria-hidden="true" />
          On Hold
        </Badge>
      );
    case "completed":
      return (
        <Badge variant="forest">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Completed
        </Badge>
      );
    case "archived":
      return (
        <Badge variant="neutral">
          <Archive className="size-3.5" aria-hidden="true" />
          Archived
        </Badge>
      );
  }
}

export function TaskStatusBadge({
  status,
  isOverdue = false,
}: {
  status: TaskStatus;
  isOverdue?: boolean;
}) {
  if (isOverdue && status !== "completed") {
    return (
      <Badge variant="danger">
        <AlertTriangle className="size-3.5" aria-hidden="true" />
        Overdue
      </Badge>
    );
  }

  switch (status) {
    case "todo":
      return (
        <Badge variant="neutral">
          <Circle className="size-3.5" aria-hidden="true" />
          To Do
        </Badge>
      );
    case "in_progress":
      return (
        <Badge variant="gold">
          <Clock className="size-3.5" aria-hidden="true" />
          In Progress
        </Badge>
      );
    case "under_review":
      return (
        <Badge variant="amber">
          <Eye className="size-3.5" aria-hidden="true" />
          Under Review
        </Badge>
      );
    case "completed":
      return (
        <Badge variant="green">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Completed
        </Badge>
      );
  }
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const map: Record<
    TaskPriority,
    { label: string; variant: "neutral" | "gold" | "amber" | "danger" }
  > = {
    low: { label: "Low", variant: "neutral" },
    medium: { label: "Medium", variant: "gold" },
    high: { label: "High", variant: "amber" },
    urgent: { label: "Urgent", variant: "danger" },
  };
  const cfg = map[priority];
  return (
    <Badge variant={cfg.variant}>
      <Flag className="size-3" aria-hidden="true" />
      {cfg.label}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: WorkspaceRole }) {
  const variant =
    role === "admin"
      ? "forest"
      : role === "project_manager"
        ? "gold"
        : role === "team_member"
          ? "green"
          : "neutral";

  return (
    <Badge variant={variant}>
      <Shield className="size-3" aria-hidden="true" />
      {getRoleLabel(role)}
    </Badge>
  );
}
