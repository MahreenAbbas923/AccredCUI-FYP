"use client";

import { useState } from "react";
import { AddSectionsModal } from "../../../components/allocation/AddSectionsModal";
import { AllocateModal } from "../../../components/allocation/AllocateModal";
import { CourseAllocationView } from "../../../components/allocation/CourseAllocationView";
import { DepartmentCourses } from "../../../components/allocation/DepartmentCourses";
import { AllocationStatusBadge, WorkloadBar } from "../../../components/allocation/AllocationBadges";
import { SectionHistoryModal } from "../../../components/allocation/SectionHistoryModal";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card, StatGrid } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../../../components/ui/States";
import { statusOptions } from "../../../lib/allocation";
import { apiRequest, toQueryString, useApiData } from "../../../lib/api";
import { useSession } from "../../../lib/session-context";
import { useDebouncedValue } from "../../../lib/use-debounced-value";

function SectionActions({ row, capabilities, closed, onAction }) {
  const actions = [];
  if (!closed && capabilities.canAllocate) {
    actions.push(
      <Button key="allocate" size="sm" variant={row.allocation ? "secondary" : "primary"} onClick={() => onAction("allocate", row)}>
        {row.allocation ? "Change" : "Allocate"}
      </Button>,
    );
  }
  if (!closed && capabilities.canAllocate && row.allocation && !row.hasFolder) {
    actions.push(
      <Button key="remove" size="sm" variant="dangerOutline" onClick={() => onAction("remove", row)}>
        Remove
      </Button>,
    );
  }
  if (!closed && capabilities.canManageSections && !row.allocation) {
    actions.push(
      <Button key="delete" size="sm" variant="dangerOutline" onClick={() => onAction("delete", row)}>
        Delete section
      </Button>,
    );
  }
  actions.push(
    <Button key="history" size="sm" variant="secondary" onClick={() => onAction("history", row)}>
      History
    </Button>,
  );
  return <div className="flex flex-wrap justify-end gap-1.5">{actions}</div>;
}

function CourseAllocation() {
  const [semesterId, setSemesterId] = useState("");
  const [programId, setProgramId] = useState("");
  const [status, setStatus] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading, reload } = useApiData(`/allocations${toQueryString({ semesterId, programId, status, facultyId, q: term, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { summary, capabilities, semester, workloads, maxCreditHours } = data;
  const closed = semester.isClosed;

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  const done = (text) => {
    setModal(null);
    setNotice(text ? { tone: "success", text } : null);
    reload();
  };

  async function runDirect(action, row) {
    try {
      if (action === "remove") await apiRequest(`/sections/${row.id}/allocation`, { method: "DELETE" });
      if (action === "delete") await apiRequest(`/sections/${row.id}`, { method: "DELETE" });
      done(action === "remove" ? `Allocation of ${row.label} removed.` : `Section ${row.label} deleted.`);
    } catch (requestError) {
      setNotice({ tone: "error", text: requestError.message });
    }
  }

  function handleAction(action, row) {
    if (action === "remove" || action === "delete") {
      if (window.confirm(action === "remove" ? `Remove the allocation of ${row.label}?` : `Delete section ${row.label}?`)) runDirect(action, row);
      return;
    }
    setModal({ action, row });
  }

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "section", header: "Section", render: (row) => <span className="whitespace-nowrap font-medium">{row.label}</span> },
    { key: "credit", header: "CH", render: (row) => row.course.creditHours },
    {
      key: "teacher",
      header: "Faculty member",
      render: (row) =>
        row.allocation ? (
          <div>
            <p className="font-medium text-slate-900">{row.allocation.facultyMember.fullName}</p>
            <p className="text-xs text-slate-500">by {row.allocation.allocatedBy.fullName}</p>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    { key: "status", header: "Status", render: (row) => <AllocationStatusBadge status={row.allocationStatus} /> },
    { key: "actions", header: "", className: "text-right", render: (row) => <SectionActions row={row} capabilities={capabilities} closed={closed} onAction={handleAction} /> },
  ];

  return (
    <>
      <PageHeader
        title="Course Allocation"
        subtitle={`${semester.name} · a faculty member can teach at most ${maxCreditHours} credit hours per semester`}
        actions={
          <>
            {capabilities.canManageSections && !closed && (
              <Button icon="plus" onClick={() => setModal({ action: "sections" })}>
                Add sections
              </Button>
            )}
          </>
        }
      />
      {closed && <Alert tone="info">{semester.name} has ended. Its allocations are shown for reference only.</Alert>}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <StatGrid
        cards={[
          { label: "Sections", value: summary.total },
          { label: "Allocated", value: summary.allocated },
          { label: "Not allocated", value: summary.unallocated },
          { label: "Faculty at the limit", value: workloads.filter((workload) => workload.remainingHours <= 0).length, hint: `${maxCreditHours} credit hours each` },
        ]}
      />

      <div className="grid items-start gap-4 2xl:grid-cols-4">
        <Card title="Sections" className="2xl:col-span-3" bodyClassName="">
          <div className="filter-bar">
            <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search course, section or faculty member" />
            <FilterSelect value={semesterId} onChange={filter(setSemesterId)} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
            {data.programs.length > 1 && <FilterSelect value={programId} onChange={filter(setProgramId)} allLabel="All programs" options={data.programs.map((item) => ({ value: item.id, label: item.code }))} />}
            <FilterSelect value={status} onChange={filter(setStatus)} allLabel="All statuses" options={statusOptions()} />
            <FilterSelect value={facultyId} onChange={filter(setFacultyId)} allLabel="All faculty" options={workloads.map((item) => ({ value: item.userId, label: item.fullName }))} />
          </div>
          <DataTable
            columns={columns}
            rows={data.items}
            loading={loading}
            emptyMessage={capabilities.canManageSections ? "No sections yet. Use Add sections to create this semester's sections." : "No sections match these filters."}
          />
          <Pagination {...data} itemLabel="sections" onChange={setPage} />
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
                      {workload.sections} section{workload.sections === 1 ? "" : "s"} · {workload.remainingHours} CH free
                    </span>
                  </span>
                  <WorkloadBar hours={workload.creditHours} max={maxCreditHours} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {modal?.action === "sections" && <AddSectionsModal semester={semester} programs={data.programs} onClose={() => setModal(null)} onSaved={() => done("Sections added.")} />}
      {modal?.action === "allocate" && <AllocateModal section={modal.row} onClose={() => setModal(null)} onSaved={() => done(`${modal.row.label} allocated.`)} />}
      {modal?.action === "history" && <SectionHistoryModal section={modal.row} onClose={() => setModal(null)} />}
    </>
  );
}

// The Chairman only follows courses; allocation itself is done by the Coordinator.
function AllocationsView() {
  const { session } = useSession();
  if (session.role.code === "CHAIRMAN") return <DepartmentCourses />;
  // Allocation is by course: the Coordinator picks a faculty member for each course (no separate section step).
  return session.role.code === "COORDINATOR" ? <CourseAllocationView /> : <CourseAllocation />;
}

export default function AllocationsPage() {
  return (
    <RequirePermission anyOf={["allocations.manage", "allocations.view", "courses.manage"]}>
      <AllocationsView />
    </RequirePermission>
  );
}
