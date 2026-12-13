"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { optionsFrom, PROGRESS_STEPS, STATUS_LABELS, TASK_TYPE_LABELS } from "../../lib/cac";
import { formatDate } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Field, SelectInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";

const NOTE_LIMIT = 300;
const PROGRESS_FOR_STATUS = { NOT_STARTED: [0], IN_PROGRESS: PROGRESS_STEPS.slice(1, -1), DONE: [100] };

export function UpdateTaskStatusModal({ task, onClose, onSaved }) {
  const [form, setForm] = useState({ status: task.status, progress: task.progress, note: "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  function changeStatus(status) {
    const allowed = PROGRESS_FOR_STATUS[status];
    setForm((current) => ({ ...current, status, progress: allowed.includes(current.progress) ? current.progress : allowed[0] }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      const saved = await apiRequest(`/cac/my-tasks/${task.id}/status`, { method: "PATCH", body: { ...form, note: form.note.trim() || null } });
      onSaved(saved);
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Update task status"
      subtitle={`${TASK_TYPE_LABELS[task.taskType]} · ${task.course.code}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="status-form" icon="check" loading={saving}>
            Save update
          </Button>
        </>
      }
    >
      <form id="status-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <dl className="grid grid-cols-2 gap-3 rounded-md bg-slate-50 p-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Course</dt>
            <dd className="font-medium">{task.course.title}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Deadline</dt>
            <dd className={`font-medium ${task.isOverdue ? "text-red-600" : ""}`}>{formatDate(task.deadline)}</dd>
          </div>
        </dl>
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectInput label="Status" required options={optionsFrom(STATUS_LABELS)} value={form.status} onChange={(event) => changeStatus(event.target.value)} error={errors.status} />
          <SelectInput
            label="Progress"
            required
            options={PROGRESS_FOR_STATUS[form.status].map((value) => ({ value: String(value), label: `${value}%` }))}
            value={String(form.progress)}
            onChange={(event) => setForm((current) => ({ ...current, progress: Number(event.target.value) }))}
            error={errors.progress}
          />
        </div>
        <Field label={task.isOverdue ? "Note for the CAC Head *" : "Note for the CAC Head"} error={errors.note} hint={`${form.note.length}/${NOTE_LIMIT} characters${task.isOverdue ? " · required because the task is late" : ""}`}>
          <textarea
            rows={3}
            maxLength={NOTE_LIMIT}
            value={form.note}
            onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </Field>
        {form.status === "DONE" && <Alert tone="warning">Done tasks can be reopened only by the CAC Head.</Alert>}
      </form>
    </Modal>
  );
}
