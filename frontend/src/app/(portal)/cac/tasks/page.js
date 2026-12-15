"use client";

import Link from "next/link";
import { useState } from "react";
import { RequirePermission } from "../../../../components/auth/RequirePermission";
import { MemberProgressBars } from "../../../../components/cac/TaskCharts";
import { PriorityBadge, ProgressBar, TaskStatusBadge } from "../../../../components/cac/TaskBadges";
import { TaskDetailModal } from "../../../../components/cac/TaskDetailModal";
import { TaskFormModal } from "../../../../components/cac/TaskFormModal";
import { TaskTabs } from "../../../../components/cac/TaskTabs";
import { Button } from "../../../../components/ui/Button";
import { Card, StatGrid } from "../../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../../components/ui/FormField";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { Pagination } from "../../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../../components/ui/States";
import { toQueryString, useApiData } from "../../../../lib/api";
import { optionsFrom, TASK_TABS, TASK_TYPE_LABELS } from "../../../../lib/cac";
import { formatDate } from "../../../../lib/format";
import { useDebouncedValue } from "../../../../lib/use-debounced-value";

function TaskBoard() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [memberId, setMemberId] = useState("");
  const [taskType, setTaskType] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";

  const list = useApiData(`/cac/tasks${toQueryString({ tab, q: term, memberId, taskType, departmentId, semesterId, page })}`);
  const canManage = list.data?.canManage;
  const options = useApiData(canManage ? "/cac/tasks/options" : null);

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  if (!list.data) return list.error ? <ErrorState error={list.error} /> : <LoadingState />;
  const { summary, memberProgress, semesters, departments } = list.data;

  const refresh = () => {
    list.reload();
    options.reload();
  };

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "task", header: "Task", render: (row) => <span className="whitespace-nowrap">{TASK_TYPE_LABELS[row.taskType]}</span> },
    { key: "member", header: "Member", className: "min-w-28", render: (row) => row.assignedTo.fullName },
    ...(departments.length > 1 ? [{ key: "department", header: "Department", render: (row) => row.department.code }] : []),
    { key: "deadline", header: "Deadline", render: (row) => <span className={`whitespace-nowrap ${row.isOverdue ? "font-medium text-red-600" : ""}`}>{formatDate(row.deadline)}</span> },
    { key: "priority", header: "Priority", render: (row) => <PriorityBadge priority={row.priority} /> },
    { key: "progress", header: "Progress", render: (row) => <ProgressBar value={row.progress} tone={row.isOverdue ? "red" : "brand"} /> },
    { key: "status", header: "Status", render: (row) => <TaskStatusBadge task={row} /> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-2 whitespace-nowrap">
          <Link href={`/cac/tasks/${row.id}`} className="inline-flex h-7 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-navy">
            {row.taskType === "PREPARE_CDF" ? "CDF" : "CLOs"}
          </Link>
          <Button size="sm" variant="secondary" onClick={() => setModal({ type: "detail", taskId: row.id })}>
            View
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="CAC Tasks"
        subtitle={`Task assignment, deadlines and progress · ${list.data.semester.name}${list.data.semester.cdfDeadline ? ` · CDF deadline ${formatDate(list.data.semester.cdfDeadline)}` : ""}`}
        actions={
          <>
            <Button variant="secondary" icon="file" onClick={() => window.print()} className="print:hidden">
              Export as PDF
            </Button>
            {canManage && options.data && (
              <Button icon="plus" onClick={() => setModal({ type: "form", task: null })} className="print:hidden">
                Assign task
              </Button>
            )}
          </>
        }
      />

      <StatGrid
        cards={[
          { label: "All tasks", value: summary.all },
          { label: "Open", value: summary.open },
          { label: "Overdue", value: summary.overdue, hint: "deadline passed, not done" },
          { label: "Done", value: summary.done },
        ]}
      />

      <div className="grid items-start gap-4 2xl:grid-cols-4">
        <Card title="Task list" className="2xl:col-span-3" bodyClassName="">
          <TaskTabs tabs={TASK_TABS} value={tab} counts={summary} onChange={filter(setTab)} />
          <div className="filter-bar print:hidden">
            <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by course, member or note" />
            <FilterSelect value={memberId} onChange={filter(setMemberId)} allLabel="All members" options={memberProgress.map((member) => ({ value: member.userId, label: member.fullName }))} />
            <FilterSelect value={taskType} onChange={filter(setTaskType)} allLabel="All task types" options={optionsFrom(TASK_TYPE_LABELS)} />
            {departments.length > 1 && <FilterSelect value={departmentId} onChange={filter(setDepartmentId)} allLabel="All departments" options={departments.map((item) => ({ value: item.id, label: item.name }))} />}
            <FilterSelect value={semesterId} onChange={filter(setSemesterId)} allLabel="Current semester" options={semesters.map((item) => ({ value: item.id, label: item.name }))} />
          </div>
          <DataTable columns={columns} rows={list.data.items} loading={list.loading} emptyMessage="No tasks match these filters." />
          <Pagination {...list.data} itemLabel="tasks" onChange={setPage} />
        </Card>
        <Card title="Progress by member" subtitle="active members">
          <MemberProgressBars members={memberProgress} />
        </Card>
      </div>

      {modal?.type === "form" && options.data && (
        <TaskFormModal
          key={modal.task?.id ?? "new"}
          options={options.data}
          task={modal.task}
          onClose={() => setModal(null)}
          onSaved={() => {
            refresh();
            setModal(null);
          }}
        />
      )}
      {modal?.type === "detail" && (
        <TaskDetailModal
          taskId={modal.taskId}
          canManage={canManage}
          onClose={() => setModal(null)}
          onChanged={(action) => {
            refresh();
            if (action === "delete") setModal(null);
          }}
          onEdit={(task) => setModal({ type: "form", task })}
        />
      )}
    </>
  );
}

export default function CacTasksPage() {
  return (
    <RequirePermission anyOf={["cac_tasks.manage", "cac_tasks.view"]}>
      <TaskBoard />
    </RequirePermission>
  );
}
