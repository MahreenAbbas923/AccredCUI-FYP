"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthLayout } from "../../components/layout/AuthLayout";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { TextInput } from "../../components/ui/FormField";
import { apiRequest } from "../../lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest("/auth/forgot-password", { method: "POST", body: { email } });
      setConfirmation(result.message);
    } catch (requestError) {
      setError(requestError.fields.email ?? requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">Forgot password</h2>
      <p className="mt-1 text-sm text-slate-500">Request a password reset from the University Admin.</p>
      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
        {confirmation ? (
          <Alert tone="success">{confirmation}</Alert>
        ) : (
          <>
            <TextInput
              label="Institutional email"
              required
              type="email"
              placeholder="name@comsats.edu.pk"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={error}
            />
            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Request reset
            </Button>
          </>
        )}
        <Link href="/login" className="block text-sm font-medium text-brand hover:underline">
          Back to sign in
        </Link>
      </form>
    </AuthLayout>
  );
}
