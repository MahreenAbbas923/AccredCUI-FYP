"use client";

import { useState } from "react";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function TemporaryPasswordModal({ fullName, email, password, onClose }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(password);
    setCopied(true);
  }

  return (
    <Modal title="Temporary password" subtitle={fullName} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Share this password with <span className="font-medium text-slate-900">{email}</span> through a secure channel. It is shown only once,
          expires in 72 hours and must be changed at first sign-in.
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-base tracking-wide text-slate-900">{password}</code>
          <Button variant="secondary" icon={copied ? "check" : "copy"} onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <Alert tone="warning">Email delivery is not configured yet, so the password is not sent automatically.</Alert>
      </div>
    </Modal>
  );
}
