"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Card, StatGrid } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";

const COLUMNS = [
  { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
  { key: "section", header: "Section", render: (row) => row.label },
  { key: "program", header: "Program", render: (row) => row.program.name },
  { key: "credit", header: "Credit hours", render: (row) => `${row.course.creditHours} (${row.course.theoryCreditHours}+${row.course.labCreditHours})` },
  { key: "allocatedBy", header: "Allocated by", render: (row) => row.allocation.allocatedBy.fullName },
];

function MyCourses() {
  const [semesterId, setSemesterId] = useState("");
  const { data, error, loading } = useApiData(`/my-courses${toQueryString({ semesterId })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { workload } = data;

  return (
    <>
      <PageHeader title="My Courses" subtitle={`Courses allocated to you · ${data.semester.name}`} />
      <StatGrid
        cards={[
          { label: "Sections", value: data.items.length },
          { label: "Courses", value: new Set(data.items.map((item) => item.course.id)).size },
          { label: "Credit hours", value: workload.totalHours },
          { label: "Semester load", value: `${workload.totalHours}/${workload.maxCreditHours} CH`, hint: `${workload.maxCreditHours - workload.totalHours} CH below the limit` },
        ]}
      />
      <Card title="Allocated sections" bodyClassName="">
        <div className="px-5 py-4">
          <FilterSelect value={semesterId} onChange={setSemesterId} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
        </div>
        <DataTable columns={COLUMNS} rows={data.items} loading={loading} emptyMessage="No courses are allocated to you for this semester." />
      </Card>
    </>
  );
}

export default function MyCoursesPage() {
  return (
    <RequirePermission anyOf={["allocations.view_own"]}>
      <MyCourses />
    </RequirePermission>
  );
}
