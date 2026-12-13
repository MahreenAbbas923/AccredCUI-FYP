"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Badge, StatusBadge } from "../../../components/ui/Badge";
import { Card } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";
import { formatDateTime } from "../../../lib/format";
import { useDebouncedValue } from "../../../lib/use-debounced-value";

const STATUS_FILTERS = [
  { value: "ACTIVE", label: "Active accounts" },
  { value: "INACTIVE", label: "Inactive accounts" },
];

const COLUMNS = [
  { key: "name", header: "User", render: (row) => <PersonCell name={row.fullName} detail={`${row.employeeId} · ${row.designation}`} /> },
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

function UserDirectory() {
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

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  return (
    <>
      <PageHeader title="User Directory" subtitle="Search accounts within your organizational scope." />
      <Card title="Users" subtitle={`${data.total} found`} bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by name, email or employee ID" />
          <FilterSelect value={role} onChange={filter(setRole)} allLabel="All roles" options={data.roles.map((item) => ({ value: item.code, label: item.name }))} />
          <FilterSelect value={status} onChange={filter(setStatus)} allLabel="All statuses" options={STATUS_FILTERS} />
        </div>
        <DataTable columns={COLUMNS} rows={data.items} loading={loading} emptyMessage="No users match your search." />
        <Pagination {...data} itemLabel="users" onChange={setPage} />
      </Card>
    </>
  );
}

export default function UsersPage() {
  return (
    <RequirePermission anyOf={["users.view.all", "users.view.faculty", "users.view.department"]}>
      <UserDirectory />
    </RequirePermission>
  );
}
