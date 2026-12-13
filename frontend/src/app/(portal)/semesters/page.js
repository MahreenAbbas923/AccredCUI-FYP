"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { DataTable } from "../../../components/ui/DataTable";
import { SelectInput, TextInput } from "../../../components/ui/FormField";
import { Modal } from "../../../components/ui/Modal";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, useApiData } from "../../../lib/api";
import { formatDate } from "../../../lib/format";
import { useSession } from "../../../lib/session-context";

const TERMS = [
  { value: "SPRING", label: "Spring" },
  { value: "SUMMER", label: "Summer" },
  { value: "FALL", label: "Fall" },
];

function SemesterFormModal({ semester, onClose, onSaved }) {
  const isEdit = Boolean(semester);
  const [form, setForm] = useState({
    term: semester?.term ?? "FALL",
    year: String(semester?.year ?? new Date().getFullYear()),
    startDate: semester?.startDate ?? "",
    endDate: semester?.endDate ?? "",
    cdfDeadline: semester?.cdfDeadline ?? "",
    folderDeadline: semester?.folderDeadline ?? "",
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function save() {
    setSaving(true);
    setErrors({});
    setMessage(null);
    const dates = { startDate: form.startDate, endDate: form.endDate, cdfDeadline: form.cdfDeadline || null, folderDeadline: form.folderDeadline || null };
    try {
      await (isEdit
        ? apiRequest(`/semesters/${semester.id}`, { method: "PATCH", body: dates })
        : apiRequest("/semesters", { method: "POST", body: { ...dates, term: form.term, year: Number(form.year) } }));
      onSaved();
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEdit ? `Edit ${semester.name}` : "Add semester"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        {!isEdit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput label="Term" required options={TERMS} value={form.term} onChange={update("term")} error={errors.term} />
            <TextInput label="Year" required type="number" min="2000" max="2100" value={form.year} onChange={update("year")} error={errors.year} />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Start date" required type="date" value={form.startDate} onChange={update("startDate")} error={errors.startDate} />
          <TextInput label="End date" required type="date" value={form.endDate} onChange={update("endDate")} error={errors.endDate} />
          <TextInput label="CDF deadline" type="date" value={form.cdfDeadline} onChange={update("cdfDeadline")} error={errors.cdfDeadline} hint="Latest deadline for CAC tasks" />
          <TextInput label="Folder deadline" type="date" value={form.folderDeadline} onChange={update("folderDeadline")} error={errors.folderDeadline} hint="Course folder submission deadline" />
        </div>
      </div>
    </Modal>
  );
}

function SemesterManagement() {
  const { refresh } = useSession();
  const { data, error, reload } = useApiData("/semesters");
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  async function makeCurrent(semester) {
    if (!window.confirm(`Make ${semester.name} the current semester for everyone?`)) return;
    try {
      await apiRequest(`/semesters/${semester.id}/current`, { method: "POST" });
      setNotice({ tone: "success", text: `${semester.name} is now the current semester.` });
      reload();
      refresh();
    } catch (requestError) {
      setNotice({ tone: "error", text: requestError.message });
    }
  }

  const columns = [
    {
      key: "name",
      header: "Semester",
      render: (row) => (
        <span className="flex items-center gap-2 font-semibold text-slate-900">
          {row.name}
          {row.isCurrent && <Badge tone="green">Current</Badge>}
        </span>
      ),
    },
    { key: "dates", header: "Dates", render: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}` },
    { key: "cdf", header: "CDF deadline", render: (row) => formatDate(row.cdfDeadline) },
    { key: "folder", header: "Folder deadline", render: (row) => formatDate(row.folderDeadline) },
    { key: "sections", header: "Sections", render: (row) => row.sections },
    {
      key: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setModal({ semester: row })}>
            Edit
          </Button>
          {!row.isCurrent && (
            <Button size="sm" onClick={() => makeCurrent(row)}>
              Make current
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Semesters"
        subtitle="Academic calendar used for CAC tasks, sections, allocations and course folders."
        actions={
          <Button icon="plus" onClick={() => setModal({ semester: null })}>
            Add semester
          </Button>
        }
      />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Card title="All semesters" bodyClassName="">
        <DataTable columns={columns} rows={data.items} emptyMessage="No semesters yet." />
      </Card>
      {modal && (
        <SemesterFormModal
          key={modal.semester?.id ?? "new"}
          semester={modal.semester}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload();
            refresh();
          }}
        />
      )}
    </>
  );
}

export default function SemestersPage() {
  return (
    <RequirePermission anyOf={["organization.manage"]}>
      <SemesterManagement />
    </RequirePermission>
  );
}
