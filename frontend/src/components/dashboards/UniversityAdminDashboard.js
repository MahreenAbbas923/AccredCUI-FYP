import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { ActivityCard, HolderCell, MetricList, QuickLinks } from "./DashboardParts";

export function UniversityAdminDashboard({ data }) {
  const maxRoleCount = Math.max(1, ...data.usersByRole.map((role) => role.count));

  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 xl:grid-cols-5">
        <div className="min-w-0 space-y-4 xl:col-span-3">
          <Card title="Faculties" subtitle={`${data.faculties.length} total`} bodyClassName="">
            <DataTable
              rows={data.faculties}
              emptyMessage="No faculties found."
              columns={[
                { key: "name", header: "Faculty", render: (row) => <span className="font-semibold text-slate-900">{row.name}</span> },
                { key: "departments", header: "Departments", render: (row) => row.departments },
                { key: "dean", header: "Dean", render: (row) => <HolderCell holder={row.dean} emptyLabel="No Dean" manageHref="/accounts/deans" /> },
              ]}
            />
          </Card>
          <Card title="Active users by role">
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
        </div>
        <div className="min-w-0 space-y-4 xl:col-span-2">
          <Card title="Accounts" bodyClassName="">
            <MetricList items={data.accounts} />
          </Card>
          <ActivityCard activity={data.recentActivity} />
        </div>
      </div>
      <QuickLinks
        links={[
          { href: "/accounts/faculty", label: "Faculty accounts", description: "Register faculty members; department roles are assigned from them" },
          { href: "/accounts/deans", label: "Dean accounts", description: "Appoint Deans from faculty or create new accounts" },
          { href: "/passwords", label: "User passwords", description: "Reset passwords and review reset requests" },
          { href: "/permissions", label: "Role permissions", description: "Adjust what each role can do" },
        ]}
      />
    </>
  );
}
