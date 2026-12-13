"use client";

import { useState } from "react";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Checkbox, Field, TextInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";
import { formatSize } from "./FolderParts";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = "application/pdf,image/png,image/jpeg";

export function UploadModal({ title, subtitle, kind, current, totalMarks, onClose, onSave }) {
  const [file, setFile] = useState(null);
  const [fields, setFields] = useState({
    heldOn: current?.heldOn ?? "",
    totalMarks: current?.totalMarks ?? "",
    obtainedMarks: current?.obtainedMarks ?? "",
    identityHiddenConfirmed: false,
  });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const hasFile = Boolean(current?.file);
  const set = (name) => (event) => setFields((previous) => ({ ...previous, [name]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  function chooseFile(event) {
    const chosen = event.target.files?.[0] ?? null;
    setError(chosen && chosen.size > MAX_BYTES ? { message: "Files can be at most 10 MB", fields: {} } : null);
    setFile(chosen && chosen.size <= MAX_BYTES ? chosen : null);
  }

  async function save() {
    if (!file && !hasFile) {
      setError({ message: "Choose a file to upload", fields: { file: "Choose a PDF, PNG or JPEG file" } });
      return;
    }
    const params =
      kind === "assessment"
        ? { heldOn: fields.heldOn, totalMarks: fields.totalMarks }
        : kind === "sample"
          ? { obtainedMarks: fields.obtainedMarks, identityHiddenConfirmed: fields.identityHiddenConfirmed }
          : {};
    if (kind === "document" && !file) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(file, params);
    } catch (saveError) {
      setError(saveError);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {file ? (hasFile ? "Replace file" : "Upload") : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error.message}</Alert>}
        <Field label={hasFile ? "Replace file" : "File"} required={!hasFile} hint="PDF, PNG or JPEG, up to 10 MB" error={error?.fields?.file}>
          <input
            type="file"
            accept={ACCEPT}
            onChange={chooseFile}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-brand-light file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand"
          />
        </Field>
        {file && (
          <p className="text-xs text-slate-500">
            {file.name} · {formatSize(file.size)}
          </p>
        )}
        {hasFile && !file && <p className="text-xs text-slate-500">Current file: {current.file.name}. Leave the file empty to keep it.</p>}
        {kind === "assessment" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Date held" type="date" required value={fields.heldOn} onChange={set("heldOn")} error={error?.fields?.heldOn} />
            <TextInput label="Total marks" type="number" min="0.01" step="0.01" required value={fields.totalMarks} onChange={set("totalMarks")} error={error?.fields?.totalMarks} />
          </div>
        )}
        {kind === "sample" && (
          <>
            <TextInput
              label="Obtained marks"
              type="number"
              min="0"
              max={totalMarks ?? undefined}
              step="0.01"
              required
              hint={totalMarks === null || totalMarks === undefined ? "Checked against the total marks once the question paper is uploaded" : `Out of ${totalMarks}`}
              value={fields.obtainedMarks}
              onChange={set("obtainedMarks")}
              error={error?.fields?.obtainedMarks}
            />
            <Checkbox
              label="I confirm the student's name and registration number are hidden in this sample."
              checked={fields.identityHiddenConfirmed}
              onChange={set("identityHiddenConfirmed")}
            />
            {error?.fields?.identityHiddenConfirmed && <p className="text-xs text-red-600">{error.fields.identityHiddenConfirmed}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
