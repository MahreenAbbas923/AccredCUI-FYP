"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Card } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";
import { formatDateTime, humanize } from "../../../lib/format";
import { useDebouncedValue } from "../../../lib/use-debounced-value";

function summarizeChanges(values) {
  if (!values) return null;
  return Object.entries(values)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.length + " items" : value === null ? "—" : String(value)}`)
    .join(" · ");
}

const COLUMNS = [
  { key: "time", header: "Time", render: (row) => <span className="whitespace-nowrap text-xs">{formatDateTime(row.createdAt)}</span> },
  { key: "actor", header: "User", render: (row) => (row.actor ? <PersonCell name={row.actor.fullName} detail={row.actor.email} /> : <span className="text-slate-500">System / unknown</span>) },
  { key: "action", header: "Action", render: (row) => <span className="font-medium text-slate-900">{humanize(row.action)}</span> },
  { key: "entity", header: "Record", render: (row) => humanize(row.entityType) },
  {
    key: "details",
    header: "Details",
    render: (row) => (
      <div className="max-w-md space-y-0.5 text-xs text-slate-500">
        {row.oldValues && <p>Before: {summarizeChanges(row.oldValues)}</p>}
        {row.newValues && <p>{row.oldValues ? "After: " : ""}{summarizeChanges(row.newValues)}</p>}
        {row.ipAddress && <p>IP {row.ipAddress}</p>}
      </div>
    ),
  },
];

function AuditLogList() {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading } = useApiData(`/admin/audit-logs${toQueryString({ q: term, action, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  return (
    <>
      <PageHeader title="Audit Logs" subtitle="Sign-ins, account changes, role assignments, password resets and permission changes." />
      <Card title="Activity" subtitle={`${data.total} entries`} bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Search by user, action or record"
          />
          <FilterSelect
            value={action}
            onChange={(value) => {
              setAction(value);
              setPage(1);
            }}
            allLabel="All actions"
            options={data.actions.map((item) => ({ value: item, label: humanize(item) }))}
          />
        </div>
        <DataTable columns={COLUMNS} rows={data.items} loading={loading} emptyMessage="No audit entries found." />
        <Pagination {...data} itemLabel="entries" onChange={setPage} />
      </Card>
    </>
  );
}

export default function AuditLogsPage() {
  return (
    <RequirePermission anyOf={["audit_logs.view"]}>
      <AuditLogList />
    </RequirePermission>
  );
}
