import Link from "next/link";
import { formatDate, formatDateTime } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { StatusBadge } from "../ui/Badge";
import { Card, StatGrid } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
import { ActivityCard, HolderCell, MetricList, QuickLinks } from "./DashboardParts";

function indicatorText(item) {
  if (item.value === null || item.value === undefined) return "—";
  return item.type === "percent" ? `${item.value}%` : item.value;
}

function Indicators({ items }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">No course or task data for the current semester yet.</p>;
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const percent = item.type === "percent" && item.value !== null ? Math.min(100, item.value) : null;
        const tone = percent === null ? "bg-brand" : percent >= 75 ? "bg-emerald-500" : percent >= 50 ? "bg-amber-500" : "bg-red-500";
        return (
          <li key={item.label} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-slate-800">{item.label}</span>
              <span className="font-bold tabular-nums text-slate-900">{indicatorText(item)}</span>
            </div>
            {percent !== null && (
              <span className="track mt-1 block h-2">
                <span className={`fill ${tone}`} style={{ width: `${percent}%` }} />
              </span>
            )}
            {item.hint && <p className="mt-0.5 text-[11px] text-slate-500">{item.hint}</p>}
          </li>
        );
      })}
    </ul>
  );
}

const LEADER_COLUMNS = [
  {
    key: "department",
    header: "Department",
    render: (row) => (
      <div>
        <p className="font-semibold text-slate-900">{row.name}</p>
        <p className="text-xs text-slate-500">{row.programs.length ? row.programs.join(" · ") : "No programs"}</p>
      </div>
    ),
  },
  { key: "chairman", header: "Chairman", render: (row) => <HolderCell holder={row.chairman} emptyLabel="No Chairman" /> },
  { key: "hod", header: "HOD", render: (row) => <HolderCell holder={row.hod} emptyLabel="No HOD" /> },
  { key: "cacHead", header: "CAC Head", render: (row) => <HolderCell holder={row.cacHead} emptyLabel="No CAC Head" /> },
  { key: "faculty", header: "Faculty members", className: "text-right", render: (row) => <span className="font-semibold tabular-nums">{row.facultyMembers}</span> },
  { key: "cac", header: "CAC members", className: "text-right", render: (row) => <span className="tabular-nums">{row.cacMembers}</span> },
  {
    key: "coordinators",
    header: "Coordinators",
    className: "text-right",
    render: (row) => (
      <span className={`tabular-nums ${row.coordinators < row.programs.length ? "font-semibold text-amber-700" : ""}`}>
        {row.coordinators} / {row.programs.length}
      </span>
    ),
  },
];

const DEAN_COLUMNS = [
  { key: "dean", header: "Dean", render: (row) => <PersonCell avatar name={row.fullName} detail={row.email} /> },
  { key: "faculty", header: "Faculty", render: (row) => row.faculty ?? "—" },
  {
    key: "term",
    header: "Term",
    render: (row) => (
      <span className="whitespace-nowrap text-xs">
        Since {formatDate(row.startDate)}
        {row.endDate ? (
          <>
            <br />
            ends {formatDate(row.endDate)}
          </>
        ) : null}
      </span>
    ),
  },
  { key: "login", header: "Last sign-in", render: (row) => <span className="whitespace-nowrap text-xs">{formatDateTime(row.lastLoginAt)}</span> },
  { key: "status", header: "Status", render: (row) => <StatusBadge status={row.status} /> },
];

export function UniversityAdminDashboard({ data }) {
  const maxRoleCount = Math.max(1, ...data.usersByRole.map((role) => role.count));
  const { cdf } = data;

  return (
    <>
      <StatGrid cards={data.cards} />

      <div className="grid items-start gap-4 xl:grid-cols-5">
        <div className="min-w-0 space-y-4 xl:col-span-3">
          <Card
            title="Deans"
            subtitle={`${data.deans.length} appointed`}
            actions={
              <Link href="/accounts/deans" className="card-link">
                Manage Deans
              </Link>
            }
            bodyClassName=""
          >
            {data.facultiesWithoutDean.length > 0 && (
              <div className="px-4 pt-3">
                <Alert tone="warning">No Dean for: {data.facultiesWithoutDean.join(", ")}</Alert>
              </div>
            )}
            <DataTable rows={data.deans} columns={DEAN_COLUMNS} emptyMessage="No Dean has been appointed yet." />
          </Card>

          <Card title="This semester at a glance" subtitle="from the Quality Report">
            <Indicators items={data.indicators} />
          </Card>
        </div>

        <div className="min-w-0 space-y-4 xl:col-span-2">
          <Card title="University members" subtitle="people, not roles" bodyClassName="">
            <MetricList items={data.members} />
          </Card>
          <Card title="CLOs and CDFs" bodyClassName="">
            <MetricList
              items={[
                { label: "CLO sets and CDFs prepared", value: cdf.documents, hint: "documents started by CAC members" },
                { label: "Approved by a CAC Head", value: cdf.approved, hint: "have an approved version" },
                { label: "Awaiting CAC Head review", value: cdf.awaitingReview, hint: "submitted versions" },
                { label: "Returned for changes", value: cdf.returned, hint: "with reviewer comments" },
              ]}
            />
          </Card>
          <Card title="Accounts" bodyClassName="">
            <MetricList items={data.accounts} />
          </Card>
        </div>
      </div>

      <Card title="Department leadership" subtitle={`${data.departments.length} departments`} bodyClassName="">
        <DataTable rows={data.departments} columns={LEADER_COLUMNS} emptyMessage="No departments found." />
      </Card>

      <div className="grid items-start gap-4 xl:grid-cols-5">
        <Card title="Active users by role" subtitle="a person with two roles appears under both" className="xl:col-span-3">
          <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
            {data.usersByRole.map((role) => (
              <li key={role.code} className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-2.5 text-sm">
                <span className="truncate text-slate-700">{role.name}</span>
                <span className="track h-2">
                  <span className="fill bg-brand" style={{ width: `${(role.count / maxRoleCount) * 100}%` }} />
                </span>
                <span className="text-right font-bold tabular-nums text-slate-900">{role.count}</span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="min-w-0 xl:col-span-2">
          <ActivityCard activity={data.recentActivity} />
        </div>
      </div>

      <QuickLinks
        links={[
          { href: "/accounts/faculty", label: "User accounts", description: "Every account with its roles; register faculty members here" },
          { href: "/accounts/deans", label: "Dean accounts", description: "Appoint or replace Deans" },
          { href: "/reports", label: "Quality report", description: "CLO attainment, folder completion and other quality indicators" },
          { href: "/cac/reports", label: "CAC report", description: "CAC task progress by member and department" },
        ]}
      />
    </>
  );
}
