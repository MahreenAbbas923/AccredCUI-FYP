"use client";

import Link from "next/link";
import { useState } from "react";
import { RequirePermission } from "../../../../components/auth/RequirePermission";
import { PriorityBadge, ProgressBar, TaskStatusBadge } from "../../../../components/cac/TaskBadges";
import { TaskDetailModal } from "../../../../components/cac/TaskDetailModal";
import { TaskTabs } from "../../../../components/cac/TaskTabs";
import { UpdateTaskStatusModal } from "../../../../components/cac/UpdateTaskStatusModal";
import { Button } from "../../../../components/ui/Button";
import { Card, StatGrid } from "../../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../../components/ui/FormField";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { Pagination } from "../../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../../components/ui/States";
import { toQueryString, useApiData } from "../../../../lib/api";
import { TASK_TYPE_LABELS } from "../../../../lib/cac";
import { formatDate } from "../../../../lib/format";
import { useDebouncedValue } from "../../../../lib/use-debounced-value";

const MEMBER_TABS = [
  { value: "open", label: "Open" },
  { value: "overdue", label: "Overdue" },
  { value: "done", label: "Done" },
  { value: "all", label: "All" },
];

function MyTasks() {
  const [tab, setTab] = useState("open");
  const [search, setSearch] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading, reload } = useApiData(`/cac/my-tasks${toQueryString({ tab, q: term, semesterId, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const columns = [
    { key: "course", header: "Course", className: "min-w-32", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "task", header: "Task", render: (row) => <span className="whitespace-nowrap">{TASK_TYPE_LABELS[row.taskType]}</span> },
    { key: "note", header: "CAC Head's note", render: (row) => <span className="line-clamp-2 max-w-32 text-xs text-slate-600">{row.note ?? "—"}</span> },
    {
      key: "deadline",
      header: "Deadline",
      render: (row) => (
        <div className="whitespace-nowrap">
          <p className={row.isOverdue ? "font-medium text-red-600" : ""}>{formatDate(row.deadline)}</p>
          {row.lastReminderAt && row.status !== "DONE" && <p className="text-[11px] text-amber-700">Reminder {formatDate(row.lastReminderAt)}</p>}
        </div>
      ),
    },
    { key: "priority", header: "Priority", render: (row) => <PriorityBadge priority={row.priority} /> },
    { key: "progress", header: "Progress", render: (row) => <ProgressBar value={row.progress} tone={row.isOverdue ? "red" : "brand"} /> },
    { key: "status", header: "Status", render: (row) => <TaskStatusBadge task={row} /> },
    {
      key: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="ml-auto flex w-[7.75rem] flex-wrap justify-end gap-1.5 min-[1400px]:w-auto min-[1400px]:flex-nowrap">
          <Link href={`/cac/my-tasks/${row.id}`} className="inline-flex h-7 items-center rounded-lg bg-gradient-to-b from-[#1D3F73] to-navy px-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:from-brand hover:to-brand">
            {row.taskType === "PREPARE_CDF" ? "Prepare CDF" : "Prepare CLOs"}
          </Link>
          <Button size="sm" variant="secondary" onClick={() => setModal({ type: "detail", taskId: row.id })}>
            View
          </Button>
          {row.status !== "DONE" && (
            <Button size="sm" onClick={() => setModal({ type: "status", task: row })}>
              Update
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="My Tasks" subtitle={`Tasks assigned to you by the CAC Head · ${data.semester.name}`} />
      <StatGrid
        cards={[
          { label: "All tasks", value: data.summary.all },
          { label: "Open", value: data.summary.open },
          { label: "Overdue", value: data.summary.overdue, hint: "deadline passed, not done" },
          { label: "Done", value: data.summary.done },
        ]}
      />
      <Card title="Tasks" bodyClassName="">
        <TaskTabs tabs={MEMBER_TABS} value={tab} counts={data.summary} onChange={filter(setTab)} />
        <div className="filter-bar">
          <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by course code or title" />
          <FilterSelect value={semesterId} onChange={filter(setSemesterId)} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyMessage={tab === "open" ? "You have no open tasks." : "No tasks found."} />
        <Pagination {...data} itemLabel="tasks" onChange={setPage} />
      </Card>

      {modal?.type === "detail" && (
        <TaskDetailModal taskId={modal.taskId} canManage={false} onClose={() => setModal(null)} onChanged={reload} onUpdateStatus={(task) => setModal({ type: "status", task })} />
      )}
      {modal?.type === "status" && (
        <UpdateTaskStatusModal
          task={modal.task}
          onClose={() => setModal(null)}
          onSaved={() => {
            reload();
            setModal(null);
          }}
        />
      )}
    </>
  );
}

export default function MyTasksPage() {
  return (
    <RequirePermission anyOf={["cac_tasks.view_own"]}>
      <MyTasks />
    </RequirePermission>
  );
}
