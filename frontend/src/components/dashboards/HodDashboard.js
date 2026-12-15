import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { HolderCell, QuickLinks } from "./DashboardParts";

export function HodDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" title="Program coordinators" subtitle={data.department?.name} bodyClassName="">
          <DataTable
            rows={data.programs}
            emptyMessage="No programs in your department."
            columns={[
              { key: "code", header: "Program", render: (row) => <span className="font-semibold text-slate-900">{row.code}</span> },
              { key: "name", header: "Name", render: (row) => row.name },
              { key: "coordinator", header: "Coordinator", render: (row) => <HolderCell holder={row.coordinator} emptyLabel="No coordinator" manageHref="/accounts/coordinators" /> },
            ]}
          />
        </Card>
        <div className="min-w-0 xl:col-span-2">
          <QuickLinks columns="sm:grid-cols-2"
            links={[
              { href: "/accounts/coordinators", label: "Manage Coordinators", description: "One coordinator for each program" },
              { href: "/accounts/focal-persons", label: "Manage Focal Persons", description: "Faculty who evaluate course folders" },
              { href: "/accounts/faculty", label: "Faculty accounts", description: "Add faculty members to your department" },
              { href: "/users", label: "Department users", description: "Search everyone in your department" },
            ]}
          />
        </div>
      </div>
    </>
  );
}
