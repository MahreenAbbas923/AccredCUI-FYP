import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { HolderCell, QuickLinks } from "./DashboardParts";

export function ChairmanDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <Card title="Your departments" bodyClassName="">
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
      <QuickLinks
        links={[
          { href: "/accounts/hods", label: "Manage HOD", description: "Assign heads of department and their terms" },
          { href: "/accounts/coordinators", label: "Manage Coordinators", description: "Assign program coordinators" },
          { href: "/accounts/faculty", label: "Faculty accounts", description: "Add faculty members to your departments" },
          { href: "/users", label: "Department users", description: "Search everyone in your departments" },
        ]}
      />
    </>
  );
}
