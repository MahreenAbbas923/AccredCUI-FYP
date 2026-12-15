"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthLayout } from "../layout/AuthLayout";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Checkbox, PasswordInput, SelectInput, TextInput } from "../ui/FormField";
import { apiRequest, clearApiCache, prefetchApi, useApiData } from "../../lib/api";

export function LoginForm({ notice }) {
  const router = useRouter();
  const { data } = useApiData("/auth/roles");
  const [form, setForm] = useState({ email: "", password: "", role: "", rememberMe: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({});
    setMessage(null);
    try {
      const result = await apiRequest("/auth/login", { method: "POST", body: form });
      clearApiCache();
      if (!result.mustChangePassword) {
        prefetchApi("/auth/me");
        prefetchApi(`/dashboard?role=${form.role}`);
      }
      router.replace(result.mustChangePassword ? "/change-password" : "/dashboard");
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign in</h2>
      <p className="mt-1 text-sm text-slate-500">Use your institutional email and password.</p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
        {notice && <Alert tone="success">{notice}</Alert>}
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <TextInput
          label="Institutional email"
          required
          type="email"
          autoComplete="username"
          placeholder="name@comsats.edu.pk"
          hint="Use your university-issued email address."
          value={form.email}
          onChange={update("email")}
          error={errors.email}
        />
        <PasswordInput label="Password" required autoComplete="current-password" value={form.password} onChange={update("password")} error={errors.password} />
        <SelectInput
          label="Role"
          required
          placeholder="Select your role"
          options={(data?.roles ?? []).map((role) => ({ value: role.code, label: role.name }))}
          value={form.role}
          onChange={update("role")}
          error={errors.role}
        />
        <div className="flex items-center justify-between">
          <Checkbox label="Remember me" checked={form.rememberMe} onChange={update("rememberMe")} />
          <Link href="/forgot-password" className="text-sm font-medium text-brand hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
