import { Link } from "react-router-dom";
import {
  Archive,
  ArrowUpRight,
  Calendar,
  Lock,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/overlay";
import { Avatar, AvatarFallback } from "@/components/ui/feedback";
import { ProjectStatusBadge } from "@/components/ui/status-badges";
import { getInitials } from "@/lib/cn";
import { formatShortDate } from "@/lib/date-formatting";
import type { ProjectWithStats } from "@/hooks/useProjects";

interface ProjectCardProps {
  project: ProjectWithStats;
  canManage: boolean;
  canDelete: boolean;
  onEdit: (project: ProjectWithStats) => void;
  onArchiveToggle: (project: ProjectWithStats) => void;
  onDelete: (project: ProjectWithStats) => void;
}

export function ProjectCard({
  project,
  canManage,
  canDelete,
  onEdit,
  onArchiveToggle,
  onDelete,
}: ProjectCardProps) {
  const memberAvatars =
    project.memberAvatars && project.memberAvatars.length > 0
      ? project.memberAvatars
      : project.manager
        ? [project.manager]
        : [];

  return (
    <Card className="flex flex-col justify-between transition-shadow hover:shadow-elevated">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <ProjectStatusBadge status={project.status} />
            {project.is_restricted && (
              <span
                title="Restricted project — explicit members only"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-ivory-soft px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
              >
                <Lock className="size-3" aria-hidden="true" />
                Private
              </span>
            )}
          </div>

          {(canManage || canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Actions for ${project.name}`}
                  className="rounded-lg p-1.5 text-ink-secondary hover:bg-ivory-soft hover:text-ink"
                >
                  <MoreVertical className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  {canManage && (
                    <DropdownMenuItem onClick={() => onEdit(project)}>
                      <Pencil className="size-4 text-ink-secondary" />
                      Edit project
                    </DropdownMenuItem>
                  )}
                  {canManage && (
                    <DropdownMenuItem onClick={() => onArchiveToggle(project)}>
                      <Archive className="size-4 text-ink-secondary" />
                      {project.status === "archived"
                        ? "Restore project"
                        : "Archive project"}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(project)}
                      className="text-status-overdueInk focus:bg-status-overdueBg focus:text-status-overdueInk"
                    >
                      <Trash2 className="size-4" />
                      Delete project
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        <Link
          to={`/projects/${project.id}`}
          className="group mt-2 flex items-start justify-between gap-2 focus:outline-none"
        >
          <CardTitle className="text-lg leading-snug text-forest group-hover:underline">
            {project.name}
          </CardTitle>
          <ArrowUpRight className="mt-1 size-4 shrink-0 text-ink-secondary opacity-0 transition-opacity group-hover:opacity-100" />
        </Link>
        <CardDescription className="line-clamp-2 min-h-[2.25rem] text-xs">
          {project.description || "No project description added yet."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-2.5 pb-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink">
              {project.progressPercent}% complete
            </span>
            <span className="text-ink-secondary">
              {project.pendingTasks} pending
              {project.overdueTasks > 0 && (
                <span className="ml-1.5 font-semibold text-status-overdueInk">
                  · {project.overdueTasks} overdue
                </span>
              )}
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-ivory-soft"
            role="progressbar"
            aria-valuenow={project.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${project.name} completion`}
          >
            <div
              className="h-full rounded-full bg-forest transition-[width] duration-300"
              style={{ width: `${project.progressPercent}%` }}
            />
          </div>
        </div>
      </CardContent>

      <CardFooter className="justify-between border-t border-line pt-3 text-xs text-ink-secondary">
        <div className="flex min-w-0 items-center gap-2">
          {memberAvatars.length > 0 ? (
            <div className="flex -space-x-1.5">
              {memberAvatars.slice(0, 4).map((person) => (
                <Avatar key={person.id} className="size-6 ring-2 ring-white">
                  <AvatarFallback className="text-[10px]">
                    {getInitials(person.full_name)}
                  </AvatarFallback>
                </Avatar>
              ))}
              {memberAvatars.length > 4 && (
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-ivory-soft text-[10px] font-semibold text-forest ring-2 ring-white">
                  +{memberAvatars.length - 4}
                </span>
              )}
            </div>
          ) : (
            <span>Unassigned</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Calendar className="size-3.5" aria-hidden="true" />
          <span>{formatShortDate(project.end_date)}</span>
        </div>
      </CardFooter>
    </Card>
  );
}
