import Link from "next/link";
import { FolderTable } from "../folders/FolderTable";
import { Card } from "../ui/Card";
import { MetricList } from "./DashboardParts";

const LINKS = { own: "/folders", assigned: "/assigned-folders", monitor: "/folder-monitoring" };
const TITLES = { own: "My course folders", assigned: "Assigned course folders", monitor: "Overdue course folders" };

export function FolderSummary({ folders }) {
  if (!folders) return null;
  const { summary } = folders;
  const open = (
    <Link href={LINKS[folders.type]} className="text-xs text-brand-accent hover:underline">
      Open
    </Link>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card title="Course folders" actions={open} bodyClassName="">
        <MetricList
          items={[
            { label: "Sections", value: summary.sections, hint: folders.type === "own" ? `${summary.created} folders created` : null },
            { label: "Average completion", value: summary.averageCompletion === undefined ? null : `${summary.averageCompletion}%` },
            { label: "Submitted", value: summary.submitted },
            { label: "Overdue", value: summary.overdue },
          ].filter((item) => item.value !== null)}
        />
      </Card>
      <Card title={TITLES[folders.type]} className="xl:col-span-2" bodyClassName="">
        <FolderTable rows={folders.items} emptyMessage={folders.type === "monitor" ? "No folder is overdue." : "No folders to show."} />
      </Card>
    </div>
  );
}
