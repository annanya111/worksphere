import * as React from "react";
import { Download, FileBarChart2, Printer } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useProjects } from "@/hooks/useProjects";
import { useTasks } from "@/hooks/useTasks";
import { useTeamDirectory } from "@/hooks/useTeam";
import { downloadCsvFile } from "@/lib/csv-export";
import { formatShortDate, isTaskOverdue } from "@/lib/date-formatting";
import { evaluateProjectHealth } from "@/lib/project-health";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PriorityBadge, TaskStatusBadge } from "@/components/ui/status-badges";
import { ProjectHealthBadge } from "@/components/projects/ProjectHealthBadge";

export function ReportsPage() {
  const { activeWorkspace } = useAuth();
  const { data: projects = [] } = useProjects();
  const { data: tasks = [] } = useTasks();
  const { data: team = [] } = useTeamDirectory();

  const [projectFilter, setProjectFilter] = React.useState("all");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const scopedTasks = React.useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilter !== "all" && t.project_id !== projectFilter) return false;
      if (fromDate && t.due_date && t.due_date < fromDate) return false;
      if (toDate && t.due_date && t.due_date > toDate) return false;
      return true;
    });
  }, [tasks, projectFilter, fromDate, toDate]);

  const scopedProjects = React.useMemo(
    () =>
      projectFilter === "all"
        ? projects
        : projects.filter((p) => p.id === projectFilter),
    [projects, projectFilter]
  );

  const overdueTasks = scopedTasks.filter((t) =>
    isTaskOverdue(t.due_date, t.status)
  );

  const handleExportTasksCsv = () => {
    downloadCsvFile(
      `worksphere-tasks-report-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Project",
        "Task Title",
        "Status",
        "Priority",
        "Assignee",
        "Start Date",
        "Due Date",
        "Progress %",
        "Overdue",
      ],
      scopedTasks.map((t) => [
        t.project?.name ?? "",
        t.title,
        t.status,
        t.priority,
        t.assignee?.full_name ?? "Unassigned",
        t.start_date ?? "",
        t.due_date ?? "",
        t.progress_percent,
        isTaskOverdue(t.due_date, t.status) ? "Yes" : "No",
      ])
    );
  };

  const handleExportWorkloadCsv = () => {
    downloadCsvFile(
      `worksphere-workload-report-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Member",
        "Email",
        "Role",
        "Department",
        "Assigned Projects",
        "Active Tasks",
        "Completed Tasks",
        "Overdue Tasks",
      ],
      team.map((m) => [
        m.profile.full_name,
        m.profile.email,
        m.role,
        m.profile.department,
        m.assignedProjectsCount,
        m.activeTasksCount,
        m.completedTasksCount,
        m.overdueTasksCount,
      ])
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Branded Print Header (visible cleanly when printing / saving PDF) */}
      <div className="hidden items-center justify-between border-b border-line pb-4 print:flex">
        <WorkSphereLogo variant="dark" />
        <div className="text-right text-xs text-ink-secondary">
          <p className="font-semibold text-forest">{activeWorkspace?.name}</p>
          <p>Generated {formatShortDate(new Date().toISOString())}</p>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end print:hidden">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">
            Reports &amp; Analytics
          </h1>
          <p className="text-sm text-ink-secondary">
            Export real workspace metrics to CSV or generate WorkSphere-branded printable reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={handleExportWorkloadCsv}>
            <Download aria-hidden="true" />
            Export Workload CSV
          </Button>
          <Button type="button" variant="outline" onClick={handleExportTasksCsv}>
            <Download aria-hidden="true" />
            Export Tasks CSV
          </Button>
          <Button type="button" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-line bg-white p-4 shadow-card sm:grid-cols-3 print:hidden">
        <div className="flex flex-col gap-1">
          <Label htmlFor="rep-proj">Project Filter</Label>
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger id="rep-proj">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="rep-from">Due Date From</Label>
          <Input
            id="rep-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="rep-to">Due Date To</Label>
          <Input
            id="rep-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
      </div>

      {/* Project Progress Report */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileBarChart2 className="size-4 text-forest" aria-hidden="true" />
            Project Progress &amp; Health Summary
          </CardTitle>
          <CardDescription>
            {scopedProjects.length} project(s) • {scopedTasks.length} scoped task(s) •{" "}
            {overdueTasks.length} overdue
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-ivory-soft/70 text-xs font-semibold text-ink-secondary">
              <tr>
                <th className="px-3 py-2.5">Project</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Health</th>
                <th className="px-3 py-2.5">Completed</th>
                <th className="px-3 py-2.5">Pending</th>
                <th className="px-3 py-2.5">Overdue</th>
                <th className="px-3 py-2.5">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {scopedProjects.map((p) => {
                const pTasks = scopedTasks.filter((t) => t.project_id === p.id);
                const comp = pTasks.filter((t) => t.status === "completed").length;
                const pend = pTasks.filter((t) => t.status !== "completed").length;
                const over = pTasks.filter((t) =>
                  isTaskOverdue(t.due_date, t.status)
                ).length;
                const pct =
                  pTasks.length === 0 ? 0 : Math.round((comp / pTasks.length) * 100);
                const health = evaluateProjectHealth(p, pTasks);
                return (
                  <tr key={p.id}>
                    <td className="px-3 py-2.5 font-medium text-forest">{p.name}</td>
                    <td className="px-3 py-2.5 capitalize text-xs">{p.status}</td>
                    <td className="px-3 py-2.5">
                      <ProjectHealthBadge health={health} />
                    </td>
                    <td className="px-3 py-2.5">{comp}</td>
                    <td className="px-3 py-2.5">{pend}</td>
                    <td className="px-3 py-2.5 font-semibold text-status-overdueInk">
                      {over}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">{pct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Overdue Task Report */}
      <Card>
        <CardHeader>
          <CardTitle>Overdue Tasks Report ({overdueTasks.length})</CardTitle>
          <CardDescription>
            Pending deliverables whose target deadline has passed.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {overdueTasks.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Zero overdue tasks match the selected filters.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-ivory-soft/70 text-xs font-semibold text-ink-secondary">
                <tr>
                  <th className="px-3 py-2.5">Task</th>
                  <th className="px-3 py-2.5">Project</th>
                  <th className="px-3 py-2.5">Assignee</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {overdueTasks.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2.5 font-medium text-ink">{t.title}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-secondary">
                      {t.project?.name ?? "Project"}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {t.assignee?.full_name ?? "Unassigned"}
                    </td>
                    <td className="px-3 py-2.5">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="px-3 py-2.5">
                      <TaskStatusBadge status={t.status} isOverdue />
                    </td>
                    <td className="px-3 py-2.5 text-xs font-semibold text-status-overdueInk">
                      {formatShortDate(t.due_date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
