import Link from "next/link";
import { TASK_TYPE_LABELS } from "../../lib/cac";
import { formatDate, formatDateTime } from "../../lib/format";
import { ProgressBar, TaskStatusBadge } from "../cac/TaskBadges";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Card, StatGrid } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";

export function CacMemberDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      {data.reminders.length > 0 && (
        <Alert tone="warning">
          <p className="font-semibold">Deadline reminders</p>
          <ul className="mt-1 space-y-0.5">
            {data.reminders.map((task) => (
              <li key={task.id}>
                {TASK_TYPE_LABELS[task.taskType]} for {task.course.code} is due {formatDate(task.deadline)} (reminded {formatDateTime(task.lastReminderAt)})
              </li>
            ))}
          </ul>
        </Alert>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card
          title="My tasks"
          subtitle="late tasks first"
          className="xl:col-span-2"
          bodyClassName=""
          actions={
            <Link href="/cac/my-tasks" className="text-xs text-brand-accent hover:underline">
              Open My Tasks
            </Link>
          }
        >
          <DataTable
            rows={data.myTasks}
            emptyMessage="You have no open tasks."
            columns={[
              { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={TASK_TYPE_LABELS[row.taskType]} /> },
              { key: "deadline", header: "Deadline", render: (row) => <span className={row.isOverdue ? "font-medium text-red-600" : ""}>{formatDate(row.deadline)}</span> },
              { key: "progress", header: "Progress", render: (row) => <ProgressBar value={row.progress} tone={row.isOverdue ? "red" : "brand"} /> },
              { key: "status", header: "Status", render: (row) => <TaskStatusBadge task={row} /> },
              {
                key: "open",
                header: "",
                render: (row) => (
                  <Link href={`/cac/my-tasks/${row.id}`} className="whitespace-nowrap text-xs font-medium text-brand-accent hover:underline">
                    {row.taskType === "PREPARE_CDF" ? "Prepare CDF" : "Prepare CLOs"}
                  </Link>
                ),
              },
            ]}
          />
        </Card>
        <Card title="Committee" subtitle={`${data.department?.name} · term ends ${formatDate(data.membership.endDate)}`} bodyClassName="">
          <ul className="divide-y divide-slate-100">
            {data.members.map((member) => (
              <li key={member.fullName} className="flex items-center justify-between px-5 py-2.5 text-sm">
                <span>
                  <span className="block font-medium text-slate-900">{member.fullName}</span>
                  <span className="block text-xs text-slate-500">{member.designation}</span>
                </span>
                {member.cacPosition === "SECRETARY" && <Badge tone="blue">Secretary</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
