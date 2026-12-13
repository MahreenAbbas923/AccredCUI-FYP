import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { HolderCell, QuickLinks } from "./DashboardParts";

export function DeanDashboard({ data }) {
  return (
    <>
      <StatGrid cards={data.cards} />
      <Card title="Departments of your faculty" subtitle={data.faculty?.name} bodyClassName="">
        <DataTable
          rows={data.departments}
          emptyMessage="No departments in your faculty."
          columns={[
            { key: "name", header: "Department", render: (row) => <span className="font-semibold text-slate-900">{row.name}</span> },
            { key: "programs", header: "Programs", render: (row) => row.programs.join(", ") || "—" },
            { key: "chairman", header: "Chairman", render: (row) => <HolderCell holder={row.chairman} emptyLabel="No Chairman" manageHref="/accounts/chairmen" /> },
            { key: "cacHead", header: "CAC Head", render: (row) => <HolderCell holder={row.cacHead} emptyLabel="No CAC Head" manageHref="/accounts/cac-heads" /> },
          ]}
        />
      </Card>
      <QuickLinks
        links={[
          { href: "/accounts/chairmen", label: "Manage Chairman accounts", description: "Add, edit or deactivate department Chairmen" },
          { href: "/accounts/cac-heads", label: "Manage CAC Head accounts", description: "Appoint CAC Heads and set their terms" },
        ]}
      />
    </>
  );
}
