import Link from "next/link";
import { FolderTable } from "../folders/FolderTable";
import { Card } from "../ui/Card";
import { Donut } from "../ui/visuals";
import { MetricList } from "./DashboardParts";

const LINKS = { own: "/folders", assigned: "/assigned-folders", monitor: "/folder-monitoring" };
const TITLES = { own: "My course folders", assigned: "Assigned course folders", monitor: "Overdue course folders" };

export function FolderSummary({ folders }) {
  if (!folders) return null;
  const { summary } = folders;
  const open = (
    <Link href={LINKS[folders.type]} className="card-link">
      Open
    </Link>
  );

  return (
    <div className="space-y-4">
      <Card title="Course folders" actions={open} bodyClassName="flex flex-wrap items-center gap-4 px-4 py-3">
        {summary.averageCompletion !== undefined && (
          <Donut
            segments={[
              { key: "complete", value: summary.averageCompletion, stroke: "stroke-brand" },
              { key: "rest", value: 100 - summary.averageCompletion, stroke: "stroke-slate-200" },
            ]}
            label={`${summary.averageCompletion}%`}
            size={72}
            thickness={8}
          />
        )}
        <MetricList
          wide
          items={[
            { label: "Sections", value: summary.sections, hint: folders.type === "own" ? `${summary.created} folders created` : null },
            { label: "Average completion", value: summary.averageCompletion === undefined ? null : `${summary.averageCompletion}%` },
            { label: "Submitted", value: summary.submitted },
            { label: "Overdue", value: summary.overdue },
          ].filter((item) => item.value !== null)}
        />
      </Card>
      <Card title={TITLES[folders.type]} bodyClassName="">
        <FolderTable rows={folders.items} emptyMessage={folders.type === "monitor" ? "No folder is overdue." : "No folders to show."} />
      </Card>
    </div>
  );
}
