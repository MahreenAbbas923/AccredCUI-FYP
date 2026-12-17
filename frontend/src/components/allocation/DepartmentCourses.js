"use client";

import { useState } from "react";
import { toQueryString, useApiData } from "../../lib/api";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { Card, StatGrid } from "../ui/Card";
import { DataTable } from "../ui/DataTable";
import { FilterSelect, SearchInput } from "../ui/FormField";
import { PageHeader } from "../ui/PageHeader";
import { Pagination } from "../ui/Pagination";
import { ErrorState, LoadingState } from "../ui/States";

const ALLOCATION_FILTERS = [
  { value: "ALLOCATED", label: "Allocated" },
  { value: "UNALLOCATED", label: "Not allocated" },
];

const COLUMNS = [
  { key: "code", header: "Course ID", className: "whitespace-nowrap", render: (row) => <span className="font-semibold text-slate-900">{row.course.code}</span> },
  { key: "name", header: "Course name", render: (row) => row.course.title },
  { key: "credit", header: "Credit hours", className: "text-center", render: (row) => row.course.creditHours },
  { key: "program", header: "Program", className: "whitespace-nowrap", render: (row) => row.program.code },
  { key: "semester", header: "Semester", className: "text-center", render: (row) => row.semesterNumber ?? "" },
  { key: "section", header: "Section", className: "whitespace-nowrap", render: (row) => row.label },
  // Left blank when the section has no teacher yet.
  { key: "teacher", header: "Allocated teacher", render: (row) => (row.allocation ? <span className="font-medium text-slate-900">{row.allocation.facultyMember.fullName}</span> : "") },
];

/** Read-only course list for the Chairman: course, credit hours, program, semester and allocated teacher. */
export function DepartmentCourses() {
  const [semesterId, setSemesterId] = useState("");
  const [programId, setProgramId] = useState("");
  const [semesterNumber, setSemesterNumber] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading } = useApiData(`/allocations${toQueryString({ semesterId, programId, semesterNumber, status, q: term, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Courses" subtitle={`${data.semester.name} · courses offered in your department, by program and semester`} />
      <StatGrid
        cards={[
          { label: "Course sections", value: data.summary.total },
          { label: "Allocated", value: data.summary.allocated },
          { label: "Not allocated", value: data.summary.unallocated },
        ]}
      />
      <Card title="Course list" bodyClassName="">
        <div className="filter-bar">
          <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search course name, ID or teacher" />
          <FilterSelect value={semesterId} onChange={filter(setSemesterId)} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
          <FilterSelect value={programId} onChange={filter(setProgramId)} allLabel="All programs" options={data.programs.map((item) => ({ value: item.id, label: item.code }))} />
          <FilterSelect
            value={semesterNumber}
            onChange={filter(setSemesterNumber)}
            allLabel="All semesters"
            options={(data.semesterNumbers ?? []).map((number) => ({ value: String(number), label: `Semester ${number}` }))}
          />
          <FilterSelect value={status} onChange={filter(setStatus)} allLabel="Allocated and not" options={ALLOCATION_FILTERS} />
        </div>
        <DataTable columns={COLUMNS} rows={data.items} loading={loading} emptyMessage="No courses match these filters." />
        <Pagination {...data} itemLabel="courses" onChange={setPage} />
      </Card>
    </>
  );
}
