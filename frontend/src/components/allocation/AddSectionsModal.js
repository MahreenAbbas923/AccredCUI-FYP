"use client";

import { useState } from "react";
import { apiRequest, toQueryString, useApiData } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { SelectInput, TextInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";

export function AddSectionsModal({ semester, programs, onClose, onSaved }) {
  const [form, setForm] = useState({ programId: programs.length === 1 ? programs[0].id : "", courseId: "", sectionCodes: "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const courses = useApiData(form.programId ? `/courses${toQueryString({ programId: form.programId, status: "ACTIVE", pageSize: 50 })}` : null);

  async function save() {
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      await apiRequest("/sections", { method: "POST", body: { ...form, semesterId: semester.id } });
      onSaved();
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  const courseOptions = (courses.data?.items ?? []).map((course) => {
    const mapping = course.programs.find((program) => program.id === form.programId);
    return { value: course.id, label: `${course.code} — ${course.title}${mapping?.semesterNumber ? ` (semester ${mapping.semesterNumber})` : ""}` };
  });

  return (
    <Modal
      title="Add sections"
      subtitle={semester.name}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={saving}>
            Add sections
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <SelectInput
          label="Program"
          required
          placeholder="Select program"
          options={programs.map((program) => ({ value: program.id, label: `${program.code} — ${program.name}` }))}
          value={form.programId}
          onChange={(event) => setForm({ ...form, programId: event.target.value, courseId: "" })}
          error={errors.programId}
        />
        <SelectInput
          label="Course"
          required
          placeholder={form.programId ? (courseOptions.length ? "Select course" : "No courses mapped to this program") : "Select a program first"}
          options={courseOptions}
          value={form.courseId}
          onChange={(event) => setForm({ ...form, courseId: event.target.value })}
          error={errors.courseId}
          hint="Only courses mapped to the program in the Course Catalog are listed"
        />
        <TextInput
          label="Section codes"
          required
          placeholder="5A, 5B"
          value={form.sectionCodes}
          onChange={(event) => setForm({ ...form, sectionCodes: event.target.value })}
          error={errors.sectionCodes}
          hint="Separate several sections with commas"
        />
      </div>
    </Modal>
  );
}
