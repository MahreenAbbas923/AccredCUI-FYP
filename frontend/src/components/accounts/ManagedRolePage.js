"use client";

import { useState } from "react";
import { apiRequest, toQueryString, useApiData } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { MANAGED_ROLE_PAGES } from "../../lib/managed-roles";
import { useHasPermission } from "../../lib/session-context";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { TaskTabs } from "../cac/TaskTabs";
import { Badge, StatusBadge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, StatGrid } from "../ui/Card";
import { DataTable, PersonCell } from "../ui/DataTable";
import { FilterSelect, SearchInput } from "../ui/FormField";
import { PageHeader } from "../ui/PageHeader";
import { Pagination } from "../ui/Pagination";
import { ErrorState, LoadingState } from "../ui/States";
import { AccountFormModal } from "./AccountFormModal";
import { AllAccountsTable } from "./AllAccountsTable";
import { RemoveAccountModal } from "./RemoveAccountModal";
import { TemporaryPasswordModal } from "./TemporaryPasswordModal";

const STATUS_FILTERS = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];

function summaryCards(summary, policy, page) {
  const cards = [
    { label: page.plural.charAt(0).toUpperCase() + page.plural.slice(1), value: summary.total },
    { label: "Active", value: summary.active },
    { label: "Inactive", value: summary.inactive },
  ];
  if (policy.singleHolder) {
    cards.push({ label: `${page.scopeLabel === "Faculty" ? "Faculties" : `${page.scopeLabel}s`} without a ${policy.label}`, value: summary.vacant });
  } else if (!policy.createsAccount) {
    cards.push({ label: "Faculty available", value: summary.availableFaculty, hint: `not yet ${policy.label}s` });
  } else {
    cards.push({ label: "Awaiting first sign-in", value: summary.pendingFirstSignIn, hint: "temporary password not changed" });
  }
  return cards;
}

function tableColumns(policy, page, { onEdit, onRemove, onToggleStatus, togglingId }) {
  return [
    { key: "person", header: policy.label, render: (row) => <PersonCell avatar name={row.user.fullName} detail={row.user.employeeId} /> },
    { key: "scope", header: page.scopeLabel, render: (row) => (row.scope?.code && policy.scopeType === "PROGRAM" ? row.scope.code : row.scope?.name) },
    ...(policy.facultyProfile
      ? [
          { key: "designation", header: "Designation", render: (row) => row.user.designation },
          { key: "specialization", header: "Specialization", render: (row) => row.user.specialization ?? "—" },
        ]
      : [{ key: "email", header: "Email", render: (row) => row.user.email }]),
    ...(policy.facultyProfile && policy.label === "Faculty Member"
      ? [
          {
            key: "roles",
            header: "Roles",
            render: (row) => (
              <div className="flex max-w-[16rem] flex-wrap gap-1">
                {(row.roles ?? []).map((role) => (
                  <Badge key={role.id} tone={role.status !== "ACTIVE" ? "gray" : role.roleCode === "FACULTY_MEMBER" ? "gray" : "blue"}>
                    {role.roleName}
                  </Badge>
                ))}
              </div>
            ),
          },
        ]
      : []),
    ...(policy.hasPosition ? [{ key: "position", header: "CAC role", render: (row) => <Badge tone={row.cacPosition === "SECRETARY" ? "blue" : "gray"}>{row.cacPosition === "SECRETARY" ? "Secretary" : "Member"}</Badge> }] : []),
    ...(!policy.createsAccount ? [{ key: "start", header: "Start date", render: (row) => formatDate(row.startDate) }] : []),
    ...(policy.hasTerm || policy.termEndRequired ? [{ key: "end", header: "Term end", render: (row) => (row.endDate ? formatDate(row.endDate) : "—") }] : []),
    { key: "status", header: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => onEdit(row)}>
            Edit
          </Button>
          <Button size="sm" variant="secondary" loading={togglingId === row.id} onClick={() => onToggleStatus(row)}>
            {row.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </Button>
          <Button size="sm" variant="dangerOutline" onClick={() => onRemove(row)}>
            {page.removeLabel}
          </Button>
        </div>
      ),
    },
  ];
}

const ADMIN_ACCOUNTS_PAGE = {
  title: "User Accounts",
  subtitle: "Every account of the university with its roles — Dean, Chairman, HOD, CAC, Coordinator, Focal Person and faculty. Faculty members are registered here; department roles are assigned from them.",
};

export function ManagedRolePage({ roleKey }) {
  const hasPermission = useHasPermission();
  const showsAllAccounts = roleKey === "faculty" && hasPermission("users.view.all");
  const [view, setView] = useState("faculty");
  const page = showsAllAccounts ? { ...MANAGED_ROLE_PAGES[roleKey], ...ADMIN_ACCOUNTS_PAGE } : MANAGED_ROLE_PAGES[roleKey];
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [scopeId, setScopeId] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [modal, setModal] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const debouncedSearch = useDebouncedValue(search);

  const options = useApiData(`/accounts/${roleKey}/options`);
  const list = useApiData(`/accounts/${roleKey}${toQueryString({ q: debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "", status, scopeId, page: pageNumber })}`);

  if (options.error) return <ErrorState error={options.error} />;
  if (!options.data || !list.data) return list.error ? <ErrorState error={list.error} /> : <LoadingState />;

  const { policy, scopes } = options.data;
  const refresh = () => {
    list.reload();
    options.reload();
  };
  const closeModal = () => setModal(null);
  async function toggleStatus(row) {
    setTogglingId(row.id);
    setActionError(null);
    try {
      await apiRequest(`/accounts/${roleKey}/${row.id}`, { method: "PATCH", body: { status: row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } });
      refresh();
    } catch (error) {
      setActionError(error);
    } finally {
      setTogglingId(null);
    }
  }
  const resetPage = (setter) => (value) => {
    setter(value);
    setPageNumber(1);
  };

  return (
    <>
      <PageHeader
        title={page.title}
        subtitle={page.subtitle}
        actions={
          <Button icon="plus" onClick={() => setModal({ type: "form", row: null })}>
            {page.addLabel}
          </Button>
        }
      />

      <StatGrid cards={summaryCards(list.data.summary, policy, page)} />

      <Card title={showsAllAccounts ? "Accounts" : page.listTitle} bodyClassName="">
        {showsAllAccounts && (
          <TaskTabs
            tabs={[
              { value: "faculty", label: "Faculty members" },
              { value: "all", label: "All accounts and roles" },
            ]}
            value={view}
            onChange={setView}
          />
        )}
        {view === "all" && showsAllAccounts ? (
          <AllAccountsTable />
        ) : (
          <>
        <div className="filter-bar">
          <SearchInput value={search} onChange={resetPage(setSearch)} placeholder={`Search by name, ID or ${page.scopeLabel.toLowerCase()}`} />
          {scopes.length > 1 && (
            <FilterSelect
              value={scopeId}
              onChange={resetPage(setScopeId)}
              allLabel={`All ${page.scopeLabel === "Faculty" ? "faculties" : `${page.scopeLabel.toLowerCase()}s`}`}
              options={scopes.map((scope) => ({ value: scope.id, label: scope.code && policy.scopeType === "PROGRAM" ? scope.code : scope.name }))}
            />
          )}
          <FilterSelect value={status} onChange={resetPage(setStatus)} allLabel="All statuses" options={STATUS_FILTERS} />
        </div>
        {(list.error || actionError) && (
          <div className="px-4 pb-4">
            <ErrorState error={list.error ?? actionError} />
          </div>
        )}
        <DataTable
          loading={list.loading}
          columns={tableColumns(policy, page, {
            onEdit: (row) => setModal({ type: "form", row }),
            onRemove: (row) => setModal({ type: "remove", row }),
            onToggleStatus: toggleStatus,
            togglingId,
          })}
          rows={list.data.items}
          emptyMessage={`No ${page.plural} found.`}
        />
        <Pagination {...list.data} itemLabel={page.plural} onChange={setPageNumber} />
          </>
        )}
      </Card>

      {modal?.type === "form" && (
        <AccountFormModal
          key={modal.row?.id ?? "new"}
          roleKey={roleKey}
          page={page}
          options={options.data}
          row={modal.row}
          onClose={closeModal}
          onSaved={(result) => {
            refresh();
            setModal(result?.temporaryPassword ? { type: "password", user: result.item.user, password: result.temporaryPassword } : null);
          }}
        />
      )}
      {modal?.type === "remove" && (
        <RemoveAccountModal
          roleKey={roleKey}
          page={page}
          policy={policy}
          row={modal.row}
          onClose={closeModal}
          onRemoved={() => {
            refresh();
            closeModal();
          }}
        />
      )}
      {modal?.type === "password" && <TemporaryPasswordModal fullName={modal.user.fullName} email={modal.user.email} password={modal.password} onClose={closeModal} />}
    </>
  );
}
