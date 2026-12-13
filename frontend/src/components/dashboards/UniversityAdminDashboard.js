import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { ActivityCard, HolderCell, MetricList, QuickLinks } from "./DashboardParts";

export function UniversityAdminDashboard({ data }) {
  const maxRoleCount = Math.max(1, ...data.usersByRole.map((role) => role.count));

  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Faculties" subtitle={`${data.faculties.length} total`} className="xl:col-span-3" bodyClassName="">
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
        <Card title="Accounts" className="xl:col-span-2" bodyClassName="">
          <MetricList items={data.accounts} />
        </Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Active users by role">
          <ul className="space-y-3">
            {data.usersByRole.map((role) => (
              <li key={role.code} className="grid grid-cols-[10rem_1fr_2.5rem] items-center gap-3 text-sm">
                <span className="text-slate-700">{role.name}</span>
                <span className="h-2.5 rounded-full bg-slate-100">
                  <span className="block h-2.5 rounded-full bg-brand" style={{ width: `${(role.count / maxRoleCount) * 100}%` }} />
                </span>
                <span className="text-right font-semibold text-slate-900">{role.count}</span>
              </li>
            ))}
          </ul>
        </Card>
        <ActivityCard activity={data.recentActivity} />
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
