"use client";

import { useState } from "react";
import { RequirePermission } from "../../../../components/auth/RequirePermission";
import { WeeklyDoneChart } from "../../../../components/cac/TaskCharts";
import { PriorityBadge, ProgressBar, TaskStatusBadge } from "../../../../components/cac/TaskBadges";
import { Button } from "../../../../components/ui/Button";
import { Card, StatGrid } from "../../../../components/ui/Card";
import { DataTable } from "../../../../components/ui/DataTable";
import { FilterSelect } from "../../../../components/ui/FormField";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../../components/ui/States";
import { toQueryString, useApiData } from "../../../../lib/api";
import { TASK_TYPE_LABELS } from "../../../../lib/cac";
import { formatDate, formatDateTime } from "../../../../lib/format";

function rate(value) {
  return value === null ? "—" : `${value}%`;
}

function RateBar({ value }) {
  const tone = value === null ? "bg-slate-200" : value >= 75 ? "bg-emerald-500" : value >= 60 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <span className="track h-[7px] w-20">
        <span className={`fill ${tone}`} style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="text-xs font-semibold tabular-nums">{rate(value)}</span>
    </div>
  );
}

const RATE_COLUMNS = [
  { key: "all", header: "Assigned", render: (row) => row.all },
  { key: "done", header: "Done", render: (row) => row.done },
  { key: "overdue", header: "Overdue", render: (row) => <span className={row.overdue ? "font-semibold text-red-600" : ""}>{row.overdue}</span> },
  { key: "completion", header: "Completion", render: (row) => <RateBar value={row.completionRate} /> },
  { key: "onTime", header: "On time", render: (row) => rate(row.onTimeRate) },
];

function CacReport() {
  const [semesterId, setSemesterId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const { data, error } = useApiData(`/cac/reports${toQueryString({ semesterId, departmentId })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { totals } = data;

  return (
    <>
      <PageHeader
        title="CAC Task Progress Report"
        subtitle={`${data.semester.name} · generated ${formatDateTime(data.generatedAt)}`}
        actions={
          <>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <FilterSelect value={semesterId} onChange={setSemesterId} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
              {data.departments.length > 1 && <FilterSelect value={departmentId} onChange={setDepartmentId} allLabel="All departments" options={data.departments.map((item) => ({ value: item.id, label: item.name }))} />}
            </div>
          <Button variant="secondary" icon="file" onClick={() => window.print()} className="print:hidden">
            Export as PDF
          </Button>
          </>
        }
      />
      <StatGrid
        cards={[
          { label: "Tasks assigned", value: totals.all },
          { label: "Completion", value: rate(totals.completionRate), hint: `${totals.done} done` },
          { label: "Completed on time", value: rate(totals.onTimeRate) },
          { label: "Overdue", value: totals.overdue, hint: `average progress ${rate(totals.averageProgress)}` },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Tasks completed per week" subtitle="last 8 weeks">
          <WeeklyDoneChart weeks={data.weekly} />
        </Card>
        <Card title="By task type" bodyClassName="">
          <DataTable rowKey="taskType" rows={data.byType} columns={[{ key: "type", header: "Task type", render: (row) => TASK_TYPE_LABELS[row.taskType] }, ...RATE_COLUMNS.slice(0, 2), RATE_COLUMNS[2], RATE_COLUMNS[3]]} />
        </Card>
      </div>

      {data.byDepartment.length > 1 && (
        <Card title="By department" bodyClassName="">
          <DataTable rows={data.byDepartment} columns={[{ key: "name", header: "Department", render: (row) => <span className="font-semibold text-slate-900">{row.name}</span> }, ...RATE_COLUMNS]} />
        </Card>
      )}

      <Card title="By CAC member" bodyClassName="">
        <DataTable
          rowKey="userId"
          rows={data.byMember}
          emptyMessage="No CAC members in this scope."
          columns={[
            { key: "name", header: "Member", render: (row) => <span className={`font-semibold ${row.overdue ? "text-red-600" : "text-slate-900"}`}>{row.fullName}</span> },
            ...RATE_COLUMNS,
            { key: "progress", header: "Avg progress", render: (row) => rate(row.averageProgress) },
          ]}
        />
      </Card>

      <Card title="CAC member tasks" subtitle="each assigned task with its description" bodyClassName="">
        <DataTable
          rows={data.byMember.flatMap((member) => (member.tasks ?? []).map((task) => ({ ...task, memberName: member.fullName })))}
          emptyMessage="No tasks assigned in this semester."
          columns={[
            { key: "member", header: "Member", className: "whitespace-nowrap", render: (row) => <span className="font-semibold text-slate-900">{row.memberName}</span> },
            { key: "course", header: "Course", render: (row) => (row.course ? `${row.course.code} — ${row.course.title}` : "—") },
            { key: "task", header: "Task", className: "whitespace-nowrap", render: (row) => TASK_TYPE_LABELS[row.taskType] },
            {
              key: "description",
              header: "Task description",
              className: "min-w-[16rem]",
              render: (row) => (row.note ? <span className="whitespace-pre-line">{row.note}</span> : <span className="text-slate-400">No description given</span>),
            },
            { key: "deadline", header: "Deadline", className: "whitespace-nowrap", render: (row) => <span className={row.isOverdue ? "text-red-600" : ""}>{formatDate(row.deadline)}</span> },
            { key: "progress", header: "Progress", render: (row) => <ProgressBar value={row.progress} tone={row.isOverdue ? "red" : "brand"} /> },
            { key: "status", header: "Status", render: (row) => <TaskStatusBadge task={row} /> },
          ]}
        />
      </Card>

      <Card title="Overdue tasks" subtitle={`${data.overdueTasks.length}`} bodyClassName="">
        <DataTable
          rows={data.overdueTasks}
          emptyMessage="No overdue tasks."
          columns={[
            { key: "course", header: "Course", render: (row) => `${row.course.code} — ${row.course.title}` },
            { key: "task", header: "Task", render: (row) => TASK_TYPE_LABELS[row.taskType] },
            { key: "member", header: "Member", render: (row) => row.assignedTo.fullName },
            { key: "deadline", header: "Deadline", render: (row) => <span className="text-red-600">{formatDate(row.deadline)}</span> },
            { key: "progress", header: "Progress", render: (row) => `${row.progress}%` },
            { key: "priority", header: "Priority", render: (row) => <PriorityBadge priority={row.priority} /> },
          ]}
        />
      </Card>
    </>
  );
}

export default function CacReportPage() {
  return (
    <RequirePermission anyOf={["cac_reports.view"]}>
      <CacReport />
    </RequirePermission>
  );
}
