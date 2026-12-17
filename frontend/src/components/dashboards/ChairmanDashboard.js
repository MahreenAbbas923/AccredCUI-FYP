import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { HolderCell, QuickLinks } from "./DashboardParts";

export function ChairmanDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <div className="grid items-start gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" title="Your departments" bodyClassName="">
          <DataTable
            rows={data.departments}
            columns={[
              { key: "name", header: "Department", render: (row) => <span className="font-semibold text-slate-900">{row.name}</span> },
              { key: "hod", header: "HOD", render: (row) => <HolderCell holder={row.hod} emptyLabel="Vacant" manageHref="/accounts/hods" /> },
              { key: "programs", header: "Programs", render: (row) => row.programs },
              { key: "coordinators", header: "Coordinators", render: (row) => `${row.coordinators} of ${row.programs}` },
            ]}
          />
        </Card>
        <div className="min-w-0 xl:col-span-2">
          <QuickLinks columns="sm:grid-cols-2"
            links={[
              { href: "/accounts/hods", label: "Manage HOD", description: "Assign heads of department and their terms" },
              { href: "/allocations", label: "Courses", description: "Every course with its program, semester and allocated teacher" },
              { href: "/folder-monitoring", label: "Folder monitoring", description: "Course folder completion of your departments" },
              { href: "/users", label: "Department users", description: "Search everyone in your departments" },
            ]}
          />
        </div>
      </div>
    </>
  );
}
