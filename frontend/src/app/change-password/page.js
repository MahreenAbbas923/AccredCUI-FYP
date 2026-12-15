"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthLayout } from "../../components/layout/AuthLayout";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { PasswordInput } from "../../components/ui/FormField";
import { PasswordRules } from "../../components/accounts/PasswordRules";
import { apiRequest } from "../../lib/api";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [form, setForm] = useState({ newPassword: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      setErrors({ confirmPassword: "Passwords do not match" });
      return;
    }
    setSubmitting(true);
    setErrors({});
    setMessage(null);
    try {
      await apiRequest("/auth/change-password", { method: "POST", body: form });
      router.replace("/login?notice=password-changed");
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSubmitting(false);
    }
  }

  async function backToSignIn() {
    await apiRequest("/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/login");
  }

  return (
    <AuthLayout>
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">Reset password</h2>
      <p className="mt-1 text-sm text-slate-500">Choose a strong password for your institutional account.</p>
      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <PasswordInput label="New password" required autoComplete="new-password" value={form.newPassword} onChange={update("newPassword")} error={errors.newPassword} />
        <PasswordInput
          label="Confirm new password"
          required
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={update("confirmPassword")}
          error={errors.confirmPassword}
        />
        <PasswordRules password={form.newPassword} />
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          Reset password
        </Button>
        <button type="button" onClick={backToSignIn} className="text-sm font-medium text-brand hover:underline">
          Back to sign in
        </button>
      </form>
    </AuthLayout>
  );
}
