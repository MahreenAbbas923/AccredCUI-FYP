import Link from "next/link";
import { WorkloadBar } from "../allocation/AllocationBadges";
import { Card } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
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
            <Link href="/my-courses" className="text-xs text-brand-accent hover:underline">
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
            { key: "section", header: "Section", render: (row) => row.label },
            { key: "credit", header: "CH", render: (row) => row.course.creditHours },
          ]}
        />
      </Card>
    );
  }

  const { summary } = allocation;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card
        title="Course allocation"
        subtitle={allocation.semester}
        bodyClassName=""
        actions={
          <Link href="/allocations" className="text-xs text-brand-accent hover:underline">
            Open
          </Link>
        }
      >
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
            { key: "section", header: "Section", render: (row) => row.label },
            { key: "credit", header: "CH", render: (row) => row.course.creditHours },
          ]}
        />
      </Card>
    </div>
  );
}
