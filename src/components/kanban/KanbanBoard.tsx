import * as React from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  GripVertical,
  Lock,
  Plus,
  Repeat,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { getInitials } from "@/lib/cn";
import { formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import { PriorityBadge } from "@/components/ui/status-badges";
import { Avatar, AvatarFallback } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Task, TaskStatus } from "@/types/database";

export const KANBAN_COLUMNS: Array<{
  id: TaskStatus;
  title: string;
  accentClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "todo",
    title: "To Do",
    accentClass: "border-t-[#78847C]",
    icon: Circle,
  },
  {
    id: "in_progress",
    title: "In Progress",
    accentClass: "border-t-gold",
    icon: Clock,
  },
  {
    id: "under_review",
    title: "Under Review",
    accentClass: "border-t-[#D97724]",
    icon: Eye,
  },
  {
    id: "completed",
    title: "Completed",
    accentClass: "border-t-forest-secondary",
    icon: CheckCircle2,
  },
];

interface KanbanBoardProps {
  tasks: Task[];
  canEdit: boolean;
  canCreate: boolean;
  onSelectTask: (task: Task) => void;
  onStatusChange: (task: Task, nextStatus: TaskStatus) => Promise<void>;
  onQuickAdd?: (status: TaskStatus) => void;
  onRemindTask?: (task: Task) => void;
}

function KanbanCard({
  task,
  canEdit,
  isOverlay = false,
  onSelectTask,
  onStatusChange,
  onRemindTask,
}: {
  task: Task;
  canEdit: boolean;
  isOverlay?: boolean;
  onSelectTask: (task: Task) => void;
  onStatusChange: (task: Task, nextStatus: TaskStatus) => Promise<void>;
  onRemindTask?: (task: Task) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: task.id,
      disabled: !canEdit || isOverlay,
      data: { task },
    });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  const overdue = isTaskOverdue(task.due_date, task.status);
  const assignees =
    task.assignees && task.assignees.length > 0
      ? task.assignees
      : task.assignee
        ? [task.assignee]
        : [];
  const primaryAssigneeName = assignees[0]?.full_name ?? "Unassigned";

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group flex flex-col gap-2.5 rounded-xl border border-line bg-white p-3.5 shadow-card transition-shadow hover:shadow-elevated",
        isDragging && "opacity-40",
        isOverlay && "rotate-1 shadow-elevated ring-2 ring-gold"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <PriorityBadge priority={task.priority} />
          {task.recurrence_rule && (
            <span
              title={`Repeats ${task.recurrence_rule}`}
              className="inline-flex items-center gap-0.5 rounded-md bg-ivory-soft px-1.5 py-0.5 text-[10px] font-medium text-forest"
            >
              <Repeat className="size-2.5" aria-hidden="true" />
              {task.recurrence_rule}
            </span>
          )}
          {task.is_personal && (
            <span
              title="Personal task"
              className="inline-flex items-center rounded-md bg-ivory-soft p-1 text-ink-secondary"
            >
              <Lock className="size-2.5" aria-hidden="true" />
            </span>
          )}
          {task.requires_approval && (
            <span
              title="Requires reviewer approval"
              className="inline-flex items-center rounded-md bg-status-reviewBg p-1 text-status-reviewInk"
            >
              <ShieldCheck className="size-2.5" aria-hidden="true" />
            </span>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            aria-label={`Drag ${task.title}`}
            className="cursor-grab rounded p-1 text-ink-secondary hover:bg-ivory-soft hover:text-ink active:cursor-grabbing"
            {...listeners}
            {...attributes}
          >
            <GripVertical className="size-4" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => onSelectTask(task)}
        className="text-left focus:outline-none focus-visible:underline"
      >
        <p className="text-sm font-semibold leading-snug text-ink group-hover:text-forest">
          {task.title}
        </p>
        <p className="mt-0.5 truncate text-xs text-ink-secondary">
          {task.project?.name ?? "Workspace task"}
        </p>
      </button>

      {task.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {task.labels.slice(0, 3).map((label) => (
            <Badge key={label} variant="outline" className="px-2 py-0 text-[10px]">
              {label}
            </Badge>
          ))}
        </div>
      )}

      {/* Progress bar if > 0 */}
      {task.progress_percent > 0 && task.status !== "completed" && (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ivory-soft">
            <div
              className="h-full rounded-full bg-forest-secondary"
              style={{ width: `${task.progress_percent}%` }}
            />
          </div>
          <span className="text-[11px] font-medium text-ink-secondary">
            {task.progress_percent}%
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          {assignees.length > 0 ? (
            <>
              <div className="flex -space-x-1.5">
                {assignees.slice(0, 3).map((person) => (
                  <Avatar key={person.id} className="size-6 ring-2 ring-white">
                    <AvatarFallback className="text-[10px]">
                      {getInitials(person.full_name)}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {assignees.length > 3 && (
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-ivory-soft text-[10px] font-semibold text-forest ring-2 ring-white">
                    +{assignees.length - 3}
                  </span>
                )}
              </div>
              <span className="truncate text-ink-secondary">
                {assignees.length === 1
                  ? primaryAssigneeName
                  : `${primaryAssigneeName.split(" ")[0]} +${assignees.length - 1}`}
              </span>
            </>
          ) : (
            <span className="truncate text-ink-secondary">Unassigned</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onRemindTask && task.status !== "completed" && assignees.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemindTask(task);
              }}
              title="Send teammate reminder"
              aria-label={`Send reminder for ${task.title}`}
              className="rounded p-1 text-ink-secondary hover:bg-ivory-soft hover:text-forest"
            >
              <Bell className="size-3.5" />
            </button>
          )}
          {task.due_date && (
            <div
              className={cn(
                "flex items-center gap-1",
                overdue ? "font-semibold text-status-overdueInk" : "text-ink-secondary"
              )}
            >
              {overdue ? (
                <AlertTriangle className="size-3.5" aria-hidden="true" />
              ) : (
                <Calendar className="size-3.5" aria-hidden="true" />
              )}
              <span>{formatShortDate(task.due_date)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Accessible status dropdown fallback */}
      {canEdit && (
        <div className="pt-0.5">
          <label className="sr-only" htmlFor={`status-select-${task.id}`}>
            Change status for {task.title}
          </label>
          <select
            id={`status-select-${task.id}`}
            value={task.status}
            onChange={(e) => void onStatusChange(task, e.target.value as TaskStatus)}
            className="w-full rounded-lg border border-line bg-ivory-soft/60 px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-forest-secondary"
          >
            <option value="todo">Status: To Do</option>
            <option value="in_progress">Status: In Progress</option>
            <option value="under_review">Status: Under Review</option>
            <option value="completed">Status: Completed</option>
          </select>
        </div>
      )}
    </div>
  );
}

function KanbanColumn({
  column,
  tasks,
  canEdit,
  canCreate,
  onSelectTask,
  onStatusChange,
  onQuickAdd,
  onRemindTask,
}: {
  column: (typeof KANBAN_COLUMNS)[number];
  tasks: Task[];
  canEdit: boolean;
  canCreate: boolean;
  onSelectTask: (task: Task) => void;
  onStatusChange: (task: Task, nextStatus: TaskStatus) => Promise<void>;
  onQuickAdd?: (status: TaskStatus) => void;
  onRemindTask?: (task: Task) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: column.id });
  const Icon = column.icon;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${column.title} column`}
      className={cn(
        "flex min-h-[28rem] flex-col gap-3 rounded-2xl border border-line border-t-4 bg-ivory-soft/60 p-3.5 transition-colors",
        column.accentClass,
        isOver && "bg-forest-light/40 ring-2 ring-forest-secondary"
      )}
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <Icon className="size-4 text-forest" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-forest">{column.title}</h3>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-ink-secondary border border-line">
            {tasks.length}
          </span>
        </div>
        {canCreate && onQuickAdd && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => onQuickAdd(column.id)}
            aria-label={`Add task to ${column.title}`}
          >
            <Plus className="size-4" />
          </Button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5">
        {tasks.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-line bg-white/50 p-4 text-center text-xs text-ink-secondary">
            Drop tasks here
          </div>
        ) : (
          tasks.map((task) => (
            <KanbanCard
              key={task.id}
              task={task}
              canEdit={canEdit}
              onSelectTask={onSelectTask}
              onStatusChange={onStatusChange}
              onRemindTask={onRemindTask}
            />
          ))
        )}
      </div>
    </section>
  );
}

export function KanbanBoard({
  tasks,
  canEdit,
  canCreate,
  onSelectTask,
  onStatusChange,
  onQuickAdd,
  onRemindTask,
}: KanbanBoardProps) {
  const [activeTask, setActiveTask] = React.useState<Task | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const handleDragStart = (event: DragStartEvent) => {
    const found = tasks.find((t) => t.id === event.active.id) ?? null;
    setActiveTask(found);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;
    const task = tasks.find((t) => t.id === active.id);
    const targetStatus = over.id as TaskStatus;
    if (!task || task.status === targetStatus) return;
    void onStatusChange(task, targetStatus);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {KANBAN_COLUMNS.map((column) => (
          <KanbanColumn
            key={column.id}
            column={column}
            tasks={tasks.filter((t) => t.status === column.id)}
            canEdit={canEdit}
            canCreate={canCreate}
            onSelectTask={onSelectTask}
            onStatusChange={onStatusChange}
            onQuickAdd={onQuickAdd}
            onRemindTask={onRemindTask}
          />
        ))}
      </div>

      <DragOverlay>
        {activeTask ? (
          <KanbanCard
            task={activeTask}
            canEdit={false}
            isOverlay
            onSelectTask={() => {}}
            onStatusChange={async () => {}}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
