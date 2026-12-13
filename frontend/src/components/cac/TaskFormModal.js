"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { optionsFrom, PRIORITY_LABELS, TASK_TYPE_LABELS } from "../../lib/cac";
import { formatDate, todayIso } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Field, SelectInput, TextInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";

const NOTE_LIMIT = 500;

function initialForm(task) {
  return {
    taskType: task?.taskType ?? "",
    courseId: task?.course.id ?? "",
    assignedToId: task?.assignedTo.id ?? "",
    deadline: task?.deadline ?? "",
    priority: task?.priority ?? "MEDIUM",
    note: task?.note ?? "",
  };
}

export function TaskFormModal({ options, task, onClose, onSaved }) {
  const isEdit = Boolean(task);
  const [form, setForm] = useState(() => initialForm(task));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [minimumDate] = useState(todayIso);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const course = options.courses.find((item) => item.id === form.courseId);
  const members = options.members.filter((member) => !course || member.departmentId === course.departmentId);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      const body = { ...form, note: form.note.trim() || null };
      const saved = isEdit ? await apiRequest(`/cac/tasks/${task.id}`, { method: "PATCH", body }) : await apiRequest("/cac/tasks", { method: "POST", body });
      onSaved(saved);
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEdit ? "Edit task" : "Assign task"}
      subtitle={`${options.semester.name} · deadline no later than ${formatDate(options.semester.deadlineLimit)}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="task-form" icon="check" loading={saving}>
            {isEdit ? "Save changes" : "Assign task"}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        {options.courses.length === 0 && <Alert tone="warning">Your department has no active courses yet. The HOD or a Coordinator can add them in the Course Catalog.</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectInput label="Task type" required placeholder="Select task type" options={optionsFrom(TASK_TYPE_LABELS)} value={form.taskType} onChange={update("taskType")} error={errors.taskType} />
          <SelectInput
            label="Course"
            required
            placeholder="Select course"
            options={options.courses.map((item) => ({ value: item.id, label: `${item.code} — ${item.title}` }))}
            value={form.courseId}
            onChange={update("courseId")}
            error={errors.courseId}
          />
          <SelectInput
            label="Assign to"
            required
            placeholder={members.length ? "Select member" : "No active CAC members"}
            options={members.map((member) => ({ value: member.userId, label: `${member.fullName} — ${member.openTasks} open task${member.openTasks === 1 ? "" : "s"}` }))}
            value={form.assignedToId}
            onChange={update("assignedToId")}
            error={errors.assignedToId}
            hint="Members with the fewest open tasks are listed first"
          />
          <TextInput
            label="Deadline"
            required
            type="date"
            min={minimumDate}
            max={options.semester.deadlineLimit}
            value={form.deadline}
            onChange={update("deadline")}
            error={errors.deadline}
            hint={options.semester.hasCdfDeadline ? "Must be on or before the CDF deadline" : "Must be within the semester"}
          />
          <SelectInput label="Priority" required options={optionsFrom(PRIORITY_LABELS)} value={form.priority} onChange={update("priority")} error={errors.priority} />
        </div>
        <Field label="Note for the member" error={errors.note} hint={`${form.note.length}/${NOTE_LIMIT} characters`}>
          <textarea
            rows={3}
            maxLength={NOTE_LIMIT}
            value={form.note}
            onChange={update("note")}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </Field>
        {!isEdit && <Alert tone="info">The member sees the task on their dashboard and My Tasks screen as soon as it is saved.</Alert>}
      </form>
    </Modal>
  );
}
