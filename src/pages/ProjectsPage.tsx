import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { FolderKanban, Layers, Plus, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  useArchiveProject,
  useCreateProject,
  useDeleteProject,
  useProjects,
  useUpdateProject,
  useWorkspaceMembers,
  type ProjectWithStats,
} from "@/hooks/useProjects";
import {
  canCreateProjects,
  canDeleteProjects,
  canManageProject,
} from "@/lib/permissions";
import type { ProjectFormValues } from "@/lib/validators/project";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { ProjectFormDialog } from "@/components/projects/ProjectFormDialog";
import { TemplatePickerDialog } from "@/components/projects/TemplatePickerDialog";
import { extractErrorMessage } from "@/lib/errors";

export function ProjectsPage() {
  const { activeRole, user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: projects = [], isLoading, error, refetch } = useProjects();
  const { data: members = [] } = useWorkspaceMembers();

  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const archiveProject = useArchiveProject();
  const deleteProject = useDeleteProject();

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("all");

  const [formOpen, setFormOpen] = React.useState(
    () => searchParams.get("new") === "1"
  );
  const [templateOpen, setTemplateOpen] = React.useState(false);
  const [editingProject, setEditingProject] =
    React.useState<ProjectWithStats | null>(null);
  const [projectToDelete, setProjectToDelete] =
    React.useState<ProjectWithStats | null>(null);

  React.useEffect(() => {
    if (searchParams.get("new") === "1" && canCreateProjects(activeRole)) {
      setEditingProject(null);
      setFormOpen(true);
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, activeRole]);

  const filteredProjects = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((proj) => {
      if (statusFilter === "all" && proj.status === "archived") return false;
      if (statusFilter !== "all" && proj.status !== statusFilter) return false;
      if (priorityFilter !== "all" && proj.priority !== priorityFilter) return false;
      if (
        q &&
        !proj.name.toLowerCase().includes(q) &&
        !proj.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [projects, search, statusFilter, priorityFilter]);

  const handleFormSubmit = async (values: ProjectFormValues) => {
    try {
      if (editingProject) {
        await updateProject.mutateAsync({ id: editingProject.id, values });
        toast({ title: "Project updated", variant: "success" });
      } else {
        await createProject.mutateAsync(values);
        toast({ title: "Project created", variant: "success" });
      }
      setFormOpen(false);
      setEditingProject(null);
    } catch (err) {
      toast({
        title: editingProject ? "Failed to update project" : "Failed to create project",
        description: extractErrorMessage(err, "Permission or validation error."),
        variant: "error",
      });
    }
  };

  const handleArchiveToggle = async (project: ProjectWithStats) => {
    const willArchive = project.status !== "archived";
    try {
      await archiveProject.mutateAsync({ id: project.id, archive: willArchive });
      toast({
        title: willArchive ? "Project archived" : "Project restored",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action failed",
        description: extractErrorMessage(err, "Unable to update project."),
        variant: "error",
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete) return;
    try {
      await deleteProject.mutateAsync(projectToDelete.id);
      toast({ title: "Project deleted", variant: "success" });
      setProjectToDelete(null);
    } catch (err) {
      toast({
        title: "Delete failed",
        description: extractErrorMessage(
          err,
          "Only workspace Admins can delete projects."
        ),
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">Projects</h1>
          <p className="text-sm text-ink-secondary">
            Plan initiatives, apply cultural organization templates, and track health across teams.
          </p>
        </div>

        {canCreateProjects(activeRole) && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTemplateOpen(true)}
            >
              <Layers aria-hidden="true" />
              From template
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEditingProject(null);
                setFormOpen(true);
              }}
            >
              <Plus aria-hidden="true" />
              Create project
            </Button>
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects by name or description..."
            aria-label="Filter projects"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-2 sm:w-auto">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40" aria-label="Filter by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">Active &amp; Open</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="on_hold">On Hold</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-36" aria-label="Filter by priority">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Priorities</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>
            {extractErrorMessage(error, "Failed to load projects.")}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && projects.length === 0 ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-56 rounded-xl" />
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-5" />}
          title={projects.length === 0 ? "No projects created yet" : "No matching projects"}
          description={
            projects.length === 0
              ? "Create a blank project or start from a Suro Bharati template."
              : "Adjust your search or status filters to see other projects."
          }
          action={
            projects.length === 0 && canCreateProjects(activeRole) ? (
              <Button
                type="button"
                onClick={() => {
                  setEditingProject(null);
                  setFormOpen(true);
                }}
              >
                Create project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              canManage={canManageProject(activeRole, project.manager_id, user?.id)}
              canDelete={canDeleteProjects(activeRole)}
              onEdit={(p) => {
                setEditingProject(p);
                setFormOpen(true);
              }}
              onArchiveToggle={handleArchiveToggle}
              onDelete={(p) => setProjectToDelete(p)}
            />
          ))}
        </div>
      )}

      <ProjectFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingProject(null);
        }}
        initialProject={editingProject}
        initialMemberIds={editingProject?.memberIds}
        members={members}
        currentUserId={user?.id}
        isSubmitting={createProject.isPending || updateProject.isPending}
        onSubmit={handleFormSubmit}
      />

      <TemplatePickerDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        isSubmitting={createProject.isPending}
        onCreateFromTemplate={async (payload) => {
          try {
            await createProject.mutateAsync({
              name: payload.name,
              description: payload.description,
              status: "active",
              priority: payload.priority,
              start_date: payload.start_date,
              end_date: payload.end_date,
              manager_id: user?.id ?? null,
              member_ids: [],
              template_key: payload.template_key,
              initial_tasks: payload.tasks,
            });
            toast({
              title: "Project created from template",
              description: `${payload.tasks.length} tasks initialized.`,
              variant: "success",
            });
            setTemplateOpen(false);
          } catch (err) {
            toast({
              title: "Template creation failed",
              description: extractErrorMessage(err, "Permission error."),
              variant: "error",
            });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(projectToDelete)}
        onOpenChange={(open) => {
          if (!open) setProjectToDelete(null);
        }}
        title="Delete project permanently?"
        description={`This will permanently remove "${projectToDelete?.name ?? ""}" and all associated tasks, comments, and records.`}
        confirmLabel="Delete project"
        destructive
        isLoading={deleteProject.isPending}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
