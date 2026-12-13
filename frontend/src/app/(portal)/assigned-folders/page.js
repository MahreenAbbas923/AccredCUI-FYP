"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { STATE_FILTERS } from "../../../components/folders/FolderParts";
import { FolderTable } from "../../../components/folders/FolderTable";
import { Card, StatGrid } from "../../../components/ui/Card";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";

function AssignedFolders() {
  const [filters, setFilters] = useState({ semesterId: "", state: "", q: "" });
  const { data, error, loading } = useApiData(`/folders/assigned${toQueryString(filters)}`);
  const setFilter = (name) => (value) => setFilters((previous) => ({ ...previous, [name]: value }));

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { summary } = data;

  return (
    <>
      <PageHeader title="Assigned Course Folders" subtitle={`Folders of the courses assigned to you for evaluation · ${data.semester.name}`} />
      <StatGrid
        cards={[
          { label: "Assigned courses", value: summary.courses, hint: `${summary.sections} sections` },
          { label: "Average completion", value: `${summary.averageCompletion}%` },
          { label: "Submitted", value: summary.submitted },
          { label: "Overdue", value: summary.overdue },
        ]}
      />
      <Card title="Course folders" bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <SearchInput value={filters.q} onChange={setFilter("q")} placeholder="Search by course, section or teacher" />
          <FilterSelect value={filters.semesterId} onChange={setFilter("semesterId")} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
          <FilterSelect value={filters.state} onChange={setFilter("state")} allLabel="All statuses" options={STATE_FILTERS} />
        </div>
        <FolderTable rows={data.items} loading={loading} emptyMessage="No course is assigned to you for this semester, or its sections are not allocated yet." />
      </Card>
    </>
  );
}

export default function AssignedFoldersPage() {
  return (
    <RequirePermission anyOf={["folders.view_assigned"]}>
      <AssignedFolders />
    </RequirePermission>
  );
}
