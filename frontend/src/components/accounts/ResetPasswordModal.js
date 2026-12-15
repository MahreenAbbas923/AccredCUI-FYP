"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Checkbox, PasswordInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";
import { PasswordRules } from "./PasswordRules";

export function ResetPasswordModal({ user, onClose, onReset }) {
  const [method, setMethod] = useState("TEMPORARY");
  const [password, setPassword] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const isFirstPassword = user.passwordState === "NOT_SET";

  async function handleReset() {
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      const result = await apiRequest(`/admin/passwords/${user.id}/reset`, {
        method: "POST",
        body: { method, password: method === "MANUAL" ? password : undefined, mustChangePassword },
      });
      onReset(result.temporaryPassword);
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isFirstPassword ? "Set password" : "Reset password"}
      subtitle={user.fullName}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleReset} loading={saving}>
            {isFirstPassword ? "Set password" : "Reset password"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Role</dt>
            <dd className="font-medium">{user.primaryRole?.roleName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Department / Faculty</dt>
            <dd className="font-medium">{user.primaryRole?.scope?.name ?? "—"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-slate-500">Email</dt>
            <dd className="font-medium">{user.email}</dd>
          </div>
        </dl>

        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Reset method</legend>
          {[
            ["TEMPORARY", "Generate a temporary password"],
            ["MANUAL", "Type a new password"],
          ].map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-sm text-slate-700">
              <input type="radio" name="method" value={value} checked={method === value} onChange={() => setMethod(value)} className="text-brand focus:ring-brand" />
              {label}
            </label>
          ))}
        </fieldset>

        {method === "MANUAL" && (
          <>
            <PasswordInput label="New password" required value={password} onChange={(event) => setPassword(event.target.value)} error={errors.password} autoComplete="new-password" />
            <PasswordRules password={password} />
            <Checkbox label="Ask the user to change the password at next sign-in" checked={mustChangePassword} onChange={(event) => setMustChangePassword(event.target.checked)} />
          </>
        )}

        <Alert tone="info">The user is signed out of all devices after the reset.</Alert>
      </div>
    </Modal>
  );
}
