import * as React from "react";
import { addDays, format } from "date-fns";
import { Layers, Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useProjectTemplates } from "@/hooks/useTemplates";
import type { ProjectTemplate, TaskPriority } from "@/types/database";

interface EditableTemplateTask {
  title: string;
  description: string;
  priority: TaskPriority;
  relative_start_day: number;
  relative_due_day: number;
  labels: string[];
  subtasks?: string[];
}

interface TemplatePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  onCreateFromTemplate: (payload: {
    name: string;
    description: string;
    priority: TaskPriority;
    start_date: string;
    end_date: string;
    template_key: string;
    tasks: Array<{
      title: string;
      description: string;
      priority: TaskPriority;
      start_date: string;
      due_date: string;
      labels: string[];
      subtasks?: string[];
    }>;
  }) => Promise<void>;
}

export function TemplatePickerDialog({
  open,
  onOpenChange,
  isSubmitting,
  onCreateFromTemplate,
}: TemplatePickerDialogProps) {
  const { data: templates = [] } = useProjectTemplates();
  const [selectedTemplate, setSelectedTemplate] =
    React.useState<ProjectTemplate | null>(null);
  const [projectName, setProjectName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [tasks, setTasks] = React.useState<EditableTemplateTask[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setSelectedTemplate(null);
      setError(null);
    }
  }, [open]);

  const handleSelect = (tpl: ProjectTemplate) => {
    setSelectedTemplate(tpl);
    setProjectName(tpl.name);
    setDescription(tpl.description);
    setTasks(tpl.default_tasks.map((t) => ({ ...t })));
    setError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    if (projectName.trim().length < 2) {
      setError("Project name must be at least 2 characters.");
      return;
    }

    const baseDate = new Date(startDate || format(new Date(), "yyyy-MM-dd"));
    const maxOffset = tasks.reduce(
      (acc, t) => Math.max(acc, t.relative_due_day),
      14
    );

    await onCreateFromTemplate({
      name: projectName.trim(),
      description: description.trim(),
      priority: "high",
      start_date: format(baseDate, "yyyy-MM-dd"),
      end_date: format(addDays(baseDate, maxOffset), "yyyy-MM-dd"),
      template_key: selectedTemplate.key,
      tasks: tasks
        .filter((t) => t.title.trim().length >= 2)
        .map((t) => ({
          title: t.title.trim(),
          description: t.description,
          priority: t.priority,
          start_date: format(addDays(baseDate, t.relative_start_day), "yyyy-MM-dd"),
          due_date: format(
            addDays(baseDate, Math.max(t.relative_start_day, t.relative_due_day)),
            "yyyy-MM-dd"
          ),
          labels: t.labels,
          subtasks: t.subtasks,
        })),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-5 text-forest" aria-hidden="true" />
            {selectedTemplate
              ? `Customize "${selectedTemplate.name}"`
              : "Suro Bharati Project Templates"}
          </DialogTitle>
          <DialogDescription>
            {selectedTemplate
              ? "Review, rename, or remove suggested tasks before creating this project."
              : "Start quickly with standardized workflows for cultural events, admissions, exams, certificates, workshops, or web operations."}
          </DialogDescription>
        </DialogHeader>

        {!selectedTemplate ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelect(tpl)}
                className="flex flex-col gap-2 rounded-xl border border-line bg-ivory-soft/50 p-4 text-left transition-colors hover:border-forest hover:bg-ivory-soft"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-forest">{tpl.name}</span>
                  <Badge variant="neutral">{tpl.category}</Badge>
                </div>
                <p className="line-clamp-2 text-xs text-ink-secondary">
                  {tpl.description}
                </p>
                <span className="text-xs font-medium text-forest-secondary">
                  {tpl.default_tasks.length} pre-configured tasks
                </span>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            {error && <p className="text-xs text-status-overdueInk">{error}</p>}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tpl-proj-name">Project name</Label>
                <Input
                  id="tpl-proj-name"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tpl-proj-start">Start date</Label>
                <Input
                  id="tpl-proj-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-proj-desc">Description</Label>
              <Textarea
                id="tpl-proj-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>Suggested Tasks ({tasks.length})</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setTasks((prev) => [
                      ...prev,
                      {
                        title: "New milestone task",
                        description: "",
                        priority: "medium",
                        relative_start_day: 0,
                        relative_due_day: 7,
                        labels: ["Custom"],
                      },
                    ])
                  }
                >
                  <Plus className="size-3.5" />
                  Add task
                </Button>
              </div>
              <div className="max-h-60 overflow-y-auto rounded-xl border border-line bg-ivory-soft/40 p-2.5">
                <ul className="flex flex-col gap-2">
                  {tasks.map((task, idx) => (
                    <li
                      key={idx}
                      className="flex flex-col gap-2 rounded-lg border border-line bg-white p-2.5 sm:flex-row sm:items-center"
                    >
                      <Input
                        value={task.title}
                        onChange={(e) => {
                          const next = [...tasks];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setTasks(next);
                        }}
                        aria-label={`Task ${idx + 1} title`}
                        className="h-8 flex-1 text-xs"
                      />
                      <select
                        value={task.priority}
                        onChange={(e) => {
                          const next = [...tasks];
                          next[idx] = {
                            ...next[idx],
                            priority: e.target.value as TaskPriority,
                          };
                          setTasks(next);
                        }}
                        aria-label={`Task ${idx + 1} priority`}
                        className="h-8 rounded-md border border-line bg-white px-2 text-xs"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>
                      <span className="text-[11px] text-ink-secondary whitespace-nowrap">
                        Day +{task.relative_due_day}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTasks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove task ${idx + 1}`}
                        className="rounded-md p-1 text-ink-secondary hover:bg-status-overdueBg hover:text-status-overdueInk"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <DialogFooter className="justify-between sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedTemplate(null)}
                disabled={isSubmitting}
              >
                Back to templates
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Creating..." : "Create project with tasks"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
