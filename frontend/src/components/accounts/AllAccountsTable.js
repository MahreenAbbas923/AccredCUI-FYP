"use client";

import { useState } from "react";
import { toQueryString, useApiData } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { Badge, StatusBadge } from "../ui/Badge";
import { DataTable, PersonCell } from "../ui/DataTable";
import { FilterSelect, SearchInput } from "../ui/FormField";
import { Pagination } from "../ui/Pagination";
import { ErrorState, LoadingState } from "../ui/States";

const STATUS_FILTERS = [
  { value: "ACTIVE", label: "Active accounts" },
  { value: "INACTIVE", label: "Inactive accounts" },
];

const COLUMNS = [
  { key: "name", header: "User", render: (row) => <PersonCell avatar name={row.fullName} detail={`${row.employeeId} · ${row.designation}`} /> },
  { key: "email", header: "Email", render: (row) => row.email },
  {
    key: "roles",
    header: "Roles",
    render: (row) => (
      <div className="flex flex-wrap gap-1">
        {row.roles.map((role) => (
          <Badge key={role.id} tone={role.status === "ACTIVE" ? "blue" : "gray"}>
            {role.roleName}
            {role.scope?.code ? ` · ${role.scope.code}` : ""}
          </Badge>
        ))}
      </div>
    ),
  },
  { key: "status", header: "Account", render: (row) => <StatusBadge status={row.status} /> },
  { key: "lastLogin", header: "Last sign-in", render: (row) => <span className="whitespace-nowrap text-xs">{formatDateTime(row.lastLoginAt)}</span> },
];

/** Every account in the viewer's scope with all of its roles (Dean, Chairman, HOD, CAC, faculty, ...). */
export function AllAccountsTable() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading } = useApiData(`/users${toQueryString({ q: term, role, status, page })}`);

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  if (!data) return error ? <div className="p-4"><ErrorState error={error} /></div> : <LoadingState />;

  return (
    <>
      <div className="filter-bar">
        <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by name, email or employee ID" />
        <FilterSelect value={role} onChange={filter(setRole)} allLabel="All roles" options={data.roles.map((item) => ({ value: item.code, label: item.name }))} />
        <FilterSelect value={status} onChange={filter(setStatus)} allLabel="All statuses" options={STATUS_FILTERS} />
      </div>
      <DataTable columns={COLUMNS} rows={data.items} loading={loading} emptyMessage="No users match your search." />
      <Pagination {...data} itemLabel="accounts" onChange={setPage} />
    </>
  );
}
