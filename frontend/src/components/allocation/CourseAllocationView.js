"use client";

import { useState } from "react";
import { statusOptions } from "../../lib/allocation";
import { apiRequest, toQueryString, useApiData } from "../../lib/api";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card, StatGrid } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
import { FilterSelect, SearchInput } from "../ui/FormField";
import { PageHeader } from "../ui/PageHeader";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { AllocateModal } from "./AllocateModal";
import { AllocationStatusBadge, WorkloadBar } from "./AllocationBadges";
import { AllocateCourseModal } from "./AllocateCourseModal";
import { SectionHistoryModal } from "./SectionHistoryModal";

function TeacherCell({ row }) {
  const allocated = row.sections.filter((section) => section.allocation);
  if (allocated.length === 0) return <span className="text-slate-400">—</span>;
  return (
    <div className="space-y-1">
      {allocated.map((section) => (
        <div key={section.id}>
          <p className="font-medium leading-[18px] text-slate-900">
            {section.allocation.facultyMember.fullName}
            {row.sections.length > 1 ? <span className="ml-1 text-xs font-normal text-slate-500">({section.label})</span> : null}
          </p>
          <p className="text-xs text-slate-500">by {section.allocation.allocatedBy.fullName}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * Course allocation for the Coordinator: every course of the program with the faculty member who teaches it.
 * Allocating a course creates its section automatically; the allocated faculty member then maintains the course folder.
 */
export function CourseAllocationView() {
  const [semesterId, setSemesterId] = useState("");
  const [programId, setProgramId] = useState("");
  const [semesterNumber, setSemesterNumber] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading, reload } = useApiData(`/allocations/courses${toQueryString({ semesterId, programId, semesterNumber, status, q: term, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { summary, capabilities, semester, workloads, maxCreditHours } = data;
  const closed = semester.isClosed;
  const canAllocate = capabilities.canAllocate && !closed;

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  const done = (text) => {
    setModal(null);
    setNotice(text ? { tone: "success", text } : null);
    reload();
  };

  async function removeAllocation(row) {
    const section = row.sections.find((item) => item.allocation);
    if (!window.confirm(`Remove ${section.allocation.facultyMember.fullName} from ${row.course.code}?`)) return;
    try {
      await apiRequest(`/sections/${section.id}/allocation`, { method: "DELETE" });
      done(`${row.course.code} is no longer allocated.`);
    } catch (requestError) {
      setNotice({ tone: "error", text: requestError.message });
    }
  }

  const offering = (row) => {
    const allocated = row.sections?.find((section) => section.allocation);
    return { ...row, semesterId: semester.id, allocation: allocated?.allocation ?? row.allocation ?? null };
  };

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "credit", header: "CH", className: "text-center", render: (row) => row.course.creditHours },
    { key: "program", header: "Program", className: "whitespace-nowrap", render: (row) => row.program.code },
    { key: "semester", header: "Semester", className: "text-center", render: (row) => row.semesterNumber ?? "—" },
    { key: "teacher", header: "Faculty member", render: (row) => <TeacherCell row={row} /> },
    { key: "status", header: "Status", render: (row) => <AllocationStatusBadge status={row.allocationStatus} /> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => {
        const allocated = row.sections.filter((section) => section.allocation);
        const single = row.sections.length <= 1;
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            {canAllocate && single && (
              <Button size="sm" variant={allocated.length ? "secondary" : "primary"} onClick={() => setModal({ action: "allocate", row })}>
                {allocated.length ? "Change" : "Allocate"}
              </Button>
            )}
            {canAllocate && !single &&
              row.sections.map((section) => (
                <Button key={section.id} size="sm" variant="secondary" onClick={() => setModal({ action: "section", section })}>
                  {section.allocation ? `Change ${section.label}` : `Allocate ${section.label}`}
                </Button>
              ))}
            {canAllocate && single && allocated.length === 1 && !allocated[0].hasFolder && (
              <Button size="sm" variant="dangerOutline" onClick={() => removeAllocation(row)}>
                Remove
              </Button>
            )}
            {row.sections[0] && (
              <Button size="sm" variant="secondary" onClick={() => setModal({ action: "history", section: row.sections[0] })}>
                History
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Course Allocation"
        subtitle={`${semester.name} · assign a faculty member to each course · at most ${maxCreditHours} credit hours per faculty member`}
        actions={
          canAllocate && (
            <Button icon="plus" onClick={() => setModal({ action: "pick" })}>
              Allocate course
            </Button>
          )
        }
      />
      {closed && <Alert tone="info">{semester.name} has ended. Its allocations are shown for reference only.</Alert>}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <StatGrid
        cards={[
          { label: "Courses", value: summary.total },
          { label: "Allocated", value: summary.allocated },
          { label: "Not allocated", value: summary.unallocated },
          { label: "Faculty at the limit", value: workloads.filter((workload) => workload.remainingHours <= 0).length, hint: `${maxCreditHours} credit hours each` },
        ]}
      />

      <div className="grid items-start gap-4 2xl:grid-cols-4">
        <Card title="Courses" className="2xl:col-span-3" bodyClassName="">
          <div className="filter-bar">
            <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search course code or name" />
            <FilterSelect value={semesterId} onChange={filter(setSemesterId)} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
            {data.programs.length > 1 && <FilterSelect value={programId} onChange={filter(setProgramId)} allLabel="All programs" options={data.programs.map((item) => ({ value: item.id, label: item.code }))} />}
            <FilterSelect value={semesterNumber} onChange={filter(setSemesterNumber)} allLabel="All semesters" options={data.semesterNumbers.map((number) => ({ value: String(number), label: `Semester ${number}` }))} />
            <FilterSelect value={status} onChange={filter(setStatus)} allLabel="All statuses" options={statusOptions()} />
          </div>
          <DataTable columns={columns} rows={data.items} loading={loading} emptyMessage="No courses found. Add courses to your program under Manage Courses." />
          <Pagination {...data} itemLabel="courses" onChange={setPage} />
        </Card>
        <Card title="Faculty workload" subtitle="this semester">
          {workloads.length === 0 ? (
            <EmptyState>No active faculty members.</EmptyState>
          ) : (
            <ul className="grid gap-x-8 gap-y-2.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-1">
              {workloads.map((workload) => (
                <li key={workload.userId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium leading-[18px] text-slate-900">{workload.fullName}</span>
                    <span className="block text-[11px] leading-4 text-slate-500">
                      {workload.sections} course{workload.sections === 1 ? "" : "s"} · {workload.remainingHours} CH free
                    </span>
                  </span>
                  <WorkloadBar hours={workload.creditHours} max={maxCreditHours} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {modal?.action === "pick" && <AllocateCourseModal semesterId={semester.id} onClose={() => setModal(null)} onSaved={(text) => done(text)} />}
      {modal?.action === "allocate" && (
        <AllocateModal offering={offering(modal.row)} onClose={() => setModal(null)} onSaved={() => done(`${modal.row.course.code} allocated.`)} />
      )}
      {modal?.action === "section" && <AllocateModal section={modal.section} onClose={() => setModal(null)} onSaved={() => done(`${modal.section.label} allocated.`)} />}
      {modal?.action === "history" && <SectionHistoryModal section={modal.section} onClose={() => setModal(null)} />}
    </>
  );
}
