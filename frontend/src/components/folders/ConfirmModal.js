"use client";

import { useState } from "react";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function ConfirmModal({ title, message, confirmLabel = "Delete", onClose, onConfirm }) {
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      await onConfirm();
    } catch (confirmError) {
      setError(confirmError);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} loading={saving}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error.message}</Alert>}
        <p className="text-sm text-slate-600">{message}</p>
      </div>
    </Modal>
  );
}
