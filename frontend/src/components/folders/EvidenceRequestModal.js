"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Field } from "../ui/FormField";
import { Modal } from "../ui/Modal";

export function EvidenceRequestModal({ folder, onClose, onSent }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function send() {
    setSaving(true);
    setError(null);
    try {
      const result = await apiRequest(`/folders/${folder.folderId}/evidence-requests`, { method: "POST", body: { message: message.trim() || undefined } });
      onSent(result);
    } catch (requestError) {
      setError(requestError);
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Request missing evidence"
      subtitle={`${folder.course.code} · ${folder.label} · ${folder.teacher?.fullName ?? ""}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} loading={saving}>
            Send request
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          The teacher will see this request in the folder with the {folder.progress.missingCount} items that are still missing. A folder can receive one evidence request every 48 hours.
        </p>
        {error && <Alert tone="error">{error.message}</Alert>}
        <Field label="Message" hint="Optional, up to 1000 characters" error={error?.fields?.message}>
          <textarea
            value={message}
            maxLength={1000}
            rows={4}
            onChange={(event) => setMessage(event.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
          />
        </Field>
      </div>
    </Modal>
  );
}
