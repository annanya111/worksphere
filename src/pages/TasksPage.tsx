import { TasksWorkspace } from "@/components/tasks/TasksWorkspace";

interface TasksPageProps {
  initialScope?: "all" | "mine";
  initialView?: "list" | "kanban";
}

export function TasksPage({
  initialScope = "all",
  initialView = "list",
}: TasksPageProps) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl text-forest sm:text-3xl">Tasks</h1>
        <p className="text-sm text-ink-secondary">
          Collaborate on shared team tasks, track statuses, and manage daily to-dos.
        </p>
      </div>

      <TasksWorkspace
        initialScope={initialScope}
        initialView={initialView}
      />
    </div>
  );
}
