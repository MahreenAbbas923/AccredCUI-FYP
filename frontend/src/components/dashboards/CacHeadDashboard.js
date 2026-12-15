import Link from "next/link";
import { TASK_TYPE_LABELS } from "../../lib/cac";
import { formatDate } from "../../lib/format";
import { MemberProgressBars, WeeklyDoneChart } from "../cac/TaskCharts";
import { ProgressBar, TaskStatusBadge } from "../cac/TaskBadges";
import { Card, StatGrid } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
import { QuickLinks } from "./DashboardParts";

export function CacHeadDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 xl:grid-cols-5">
        <div className="min-w-0 space-y-4 xl:col-span-3">
      <Card title="Upcoming deadlines" subtitle={`${data.department?.name}${data.cdfDeadline ? ` · CDF deadline ${formatDate(data.cdfDeadline)}` : ""}`} bodyClassName="">
        <DataTable
          rows={data.upcomingDeadlines}
          emptyMessage="No open tasks. Assign tasks from the Tasks screen."
          columns={[
            { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={TASK_TYPE_LABELS[row.taskType]} /> },
            { key: "member", header: "Member", render: (row) => row.assignedTo.fullName },
            { key: "deadline", header: "Deadline", className: "whitespace-nowrap", render: (row) => <span className={row.isOverdue ? "font-medium text-red-600" : ""}>{formatDate(row.deadline)}</span> },
            { key: "progress", header: "Progress", render: (row) => <ProgressBar value={row.progress} tone={row.isOverdue ? "red" : "brand"} /> },
            { key: "status", header: "Status", render: (row) => <TaskStatusBadge task={row} /> },
          ]}
        />
      </Card>
      <QuickLinks
        links={[
          { href: "/cac/tasks", label: "Assign and track tasks", description: "Give members CLO, CDF and mapping work with deadlines" },
          { href: "/cac/reports", label: "Task progress report", description: "Completion, on-time rate and overdue work" },
          { href: "/accounts/cac-members", label: "Manage CAC members", description: "Members, Secretary and terms" },
        ]}
      />
        </div>
        <div className="min-w-0 space-y-4 xl:col-span-2">
          <Card title="Tasks done per week" subtitle="last 8 weeks · current week lighter">
            <WeeklyDoneChart weeks={data.weekly} />
          </Card>
          <Card
            title="Open tasks by member"
            subtitle="members with overdue tasks in red"
            actions={
              <Link href="/cac/tasks" className="card-link">
                All tasks
              </Link>
            }
          >
            <MemberProgressBars members={data.openByMember} />
          </Card>
        </div>
      </div>
    </>
  );
}
