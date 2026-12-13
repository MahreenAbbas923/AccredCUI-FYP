"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { EvidenceRequestModal } from "../../../components/folders/EvidenceRequestModal";
import { STATE_FILTERS } from "../../../components/folders/FolderParts";
import { FolderTable } from "../../../components/folders/FolderTable";
import { Alert } from "../../../components/ui/Alert";
import { Card, StatGrid } from "../../../components/ui/Card";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";

function FolderMonitoring() {
  const [filters, setFilters] = useState({ semesterId: "", programId: "", state: "", q: "" });
  const [page, setPage] = useState(1);
  const [requesting, setRequesting] = useState(null);
  const [notice, setNotice] = useState(null);
  const { data, error, loading, reload } = useApiData(`/folders/monitoring${toQueryString({ ...filters, page })}`);
  const setFilter = (name) => (value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    setPage(1);
  };

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { summary } = data;

  return (
    <>
      <PageHeader title="Course Folder Monitoring" subtitle={`Folder progress for allocated sections · ${data.semester.name}`} />
      <StatGrid
        cards={[
          { label: "Allocated sections", value: summary.sections, hint: `${summary.notCreated} folders not created` },
          { label: "Average completion", value: `${summary.averageCompletion}%` },
          { label: "Submitted", value: summary.submitted, hint: `${summary.complete} complete, not submitted` },
          { label: "Overdue", value: summary.overdue },
        ]}
      />
      {notice && <Alert tone="success">{notice}</Alert>}
      <Card title="Course folders" bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <SearchInput value={filters.q} onChange={setFilter("q")} placeholder="Search by course, section or teacher" />
          <FilterSelect value={filters.semesterId} onChange={setFilter("semesterId")} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
          <FilterSelect value={filters.programId} onChange={setFilter("programId")} allLabel="All programs" options={data.programs.map((item) => ({ value: item.id, label: item.code }))} />
          <FilterSelect value={filters.state} onChange={setFilter("state")} allLabel="All statuses" options={STATE_FILTERS} />
        </div>
        <FolderTable
          rows={data.items}
          loading={loading}
          emptyMessage="No allocated sections match these filters."
          onRequestEvidence={data.canRequestEvidence ? setRequesting : null}
        />
        <Pagination {...data} itemLabel="sections" onChange={setPage} />
      </Card>
      {requesting && (
        <EvidenceRequestModal
          folder={requesting}
          onClose={() => setRequesting(null)}
          onSent={() => {
            setNotice(`Evidence request sent to ${requesting.teacher?.fullName ?? "the teacher"}.`);
            setRequesting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

export default function FolderMonitoringPage() {
  return (
    <RequirePermission anyOf={["folders.monitor"]}>
      <FolderMonitoring />
    </RequirePermission>
  );
}
