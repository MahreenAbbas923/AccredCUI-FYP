"use client";

import { useState } from "react";
import { ResetPasswordModal } from "../../../components/accounts/ResetPasswordModal";
import { TemporaryPasswordModal } from "../../../components/accounts/TemporaryPasswordModal";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { StatusBadge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card, StatGrid } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect, SearchInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { Alert } from "../../../components/ui/Alert";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { toQueryString, useApiData } from "../../../lib/api";
import { formatDateTime } from "../../../lib/format";
import { useDebouncedValue } from "../../../lib/use-debounced-value";

const STATE_FILTERS = [
  { value: "SET", label: "Set" },
  { value: "TEMPORARY", label: "Temporary" },
  { value: "NOT_SET", label: "Not set" },
  { value: "RESET_REQUESTED", label: "Reset requested" },
];

function PasswordManagement() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading, reload } = useApiData(`/admin/passwords${toQueryString({ q: term, role, state, page })}`);

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  const columns = [
    { key: "user", header: "User", render: (row) => <PersonCell name={row.fullName} detail={row.email} /> },
    { key: "role", header: "Role", render: (row) => row.primaryRole?.roleName ?? "—" },
    { key: "unit", header: "Department / Faculty", render: (row) => row.primaryRole?.scope?.name ?? "—" },
    { key: "state", header: "Password", render: (row) => <StatusBadge status={row.passwordState} /> },
    { key: "lastLogin", header: "Last sign-in", render: (row) => <span className="whitespace-nowrap text-xs">{formatDateTime(row.lastLoginAt)}</span> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => setModal({ type: "reset", user: row })}>
          {row.passwordState === "NOT_SET" ? "Set password" : "Reset"}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Manage User Passwords" subtitle="Set first passwords and reset passwords for AccredCUI users. Passwords are never shown here." />
      <StatGrid
        cards={[
          { label: "Total users", value: data.summary.total },
          { label: "With a password", value: data.summary.withPassword, hint: `${data.summary.temporary} temporary` },
          { label: "Without a password", value: data.summary.notSet },
          { label: "Reset requests", value: data.summary.resetRequests, hint: "last 7 days" },
        ]}
      />
      {notice && <Alert tone="success">{notice}</Alert>}
      <Card title="User list" bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by name or email" />
          <FilterSelect value={role} onChange={filter(setRole)} allLabel="All roles" options={data.roles.map((item) => ({ value: item.code, label: item.name }))} />
          <FilterSelect value={state} onChange={filter(setState)} allLabel="All password states" options={STATE_FILTERS} />
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyMessage="No users match your filters." />
        <Pagination {...data} itemLabel="users" onChange={setPage} />
      </Card>

      {modal?.type === "reset" && (
        <ResetPasswordModal
          user={modal.user}
          onClose={() => setModal(null)}
          onReset={(temporaryPassword) => {
            reload();
            setNotice(`Password reset for ${modal.user.fullName}. They have been signed out of all devices.`);
            setModal(temporaryPassword ? { type: "password", user: modal.user, password: temporaryPassword } : null);
          }}
        />
      )}
      {modal?.type === "password" && <TemporaryPasswordModal fullName={modal.user.fullName} email={modal.user.email} password={modal.password} onClose={() => setModal(null)} />}
    </>
  );
}

export default function PasswordsPage() {
  return (
    <RequirePermission anyOf={["passwords.manage"]}>
      <PasswordManagement />
    </RequirePermission>
  );
}
