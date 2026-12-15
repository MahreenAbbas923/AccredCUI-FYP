import Link from "next/link";
import { WorkloadBar } from "../allocation/AllocationBadges";
import { Card } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
import { Donut } from "../ui/visuals";
import { MetricList } from "./DashboardParts";

export function AllocationSummary({ allocation }) {
  if (!allocation) return null;

  if (allocation.type === "own") {
    return (
      <Card
        title="My courses"
        subtitle={allocation.semester}
        bodyClassName=""
        actions={
          <span className="flex items-center gap-3">
            <WorkloadBar hours={allocation.workload.totalHours} max={allocation.workload.maxCreditHours} />
            <Link href="/my-courses" className="card-link">
              Details
            </Link>
          </span>
        }
      >
        <DataTable
          rows={allocation.courses}
          emptyMessage="No courses are allocated to you this semester."
          columns={[
            { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
            { key: "section", header: "Section", className: "whitespace-nowrap", render: (row) => row.label },
            { key: "credit", header: "CH", render: (row) => row.course.creditHours },
          ]}
        />
      </Card>
    );
  }

  const { summary } = allocation;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card
        title="Course allocation"
        subtitle={allocation.semester}
        bodyClassName="flex flex-wrap items-center pl-4"
        actions={
          <Link href="/allocations" className="card-link">
            Open
          </Link>
        }
      >
        <Donut
          segments={[
            { key: "allocated", value: summary.allocated, stroke: "stroke-brand" },
            { key: "unallocated", value: summary.unallocated, stroke: "stroke-amber-400" },
          ]}
          label={summary.total ? `${Math.round((summary.allocated / summary.total) * 100)}%` : "–"}
          caption="allocated"
          size={116}
        />
        <MetricList
          items={[
            { label: "Sections", value: summary.total, hint: `${summary.allocated} allocated` },
            { label: "Not allocated", value: summary.unallocated, hint: allocation.canAllocate ? "waiting for you to allocate" : null },
            { label: "Faculty at the 12 CH limit", value: allocation.facultyAtLimit },
            { label: "Faculty without courses", value: allocation.facultyWithoutCourses },
          ]}
        />
      </Card>
      <Card title="Sections not yet allocated" bodyClassName="">
        <DataTable
          rows={allocation.unallocated}
          emptyMessage="Every section has a faculty member."
          columns={[
            { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
            { key: "section", header: "Section", className: "whitespace-nowrap", render: (row) => row.label },
            { key: "credit", header: "CH", render: (row) => row.course.creditHours },
          ]}
        />
      </Card>
    </div>
  );
}
