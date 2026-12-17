"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordRules } from "../../../components/accounts/PasswordRules";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Badge, StatusBadge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { PasswordInput, TextInput } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, useApiData } from "../../../lib/api";
import { formatDate, formatDateTime } from "../../../lib/format";
import { useSession } from "../../../lib/session-context";

function ProfileForm({ user, onSaved }) {
  const [form, setForm] = useState({ fullName: user.fullName, specialization: user.specialization ?? "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      await apiRequest("/profile", { method: "PATCH", body: form });
      setMessage({ tone: "success", text: "Profile updated." });
      onSaved();
    } catch (error) {
      setErrors(error.fields);
      setMessage({ tone: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Edit profile">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <TextInput label="Full name" required value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} error={errors.fullName} />
        <TextInput label="Specialization" value={form.specialization} onChange={(event) => setForm({ ...form, specialization: event.target.value })} error={errors.specialization} />
        <p className="text-xs text-slate-500">Email, employee ID and designation are managed by the account that created you.</p>
        <Button type="submit" loading={saving}>
          Save profile
        </Button>
      </form>
    </Card>
  );
}

function ChangePasswordForm() {
  const router = useRouter();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      await apiRequest("/auth/change-password", { method: "POST", body: form });
      router.replace("/login?notice=password-changed");
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Card title="Change password">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <PasswordInput label="Current password" required autoComplete="current-password" value={form.currentPassword} onChange={update("currentPassword")} error={errors.currentPassword} />
        <PasswordInput label="New password" required autoComplete="new-password" value={form.newPassword} onChange={update("newPassword")} error={errors.newPassword} />
        <PasswordInput label="Confirm new password" required autoComplete="new-password" value={form.confirmPassword} onChange={update("confirmPassword")} error={errors.confirmPassword} />
        <PasswordRules password={form.newPassword} />
        <Alert tone="info">You will be signed out of all devices and asked to sign in again.</Alert>
        <Button type="submit" loading={saving}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

function initials(name) {
  return name
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function Fact({ label, value }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3.5 py-2.5">
      <dt className="text-[11.5px] font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

function ProfileSummary({ user, assignments, createdAt }) {
  return (
    <Card>
      <div className="flex flex-col gap-5 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand text-xl font-bold text-white">{initials(user.fullName) || "?"}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">{user.fullName}</h2>
              <StatusBadge status={user.status} />
            </div>
            <p className="text-sm text-slate-600">
              {user.designation}
              {user.specialization ? ` · ${user.specialization}` : ""}
            </p>
            <p className="break-all text-sm text-slate-500">{user.email}</p>
          </div>
        </div>
        <div className="min-w-0 md:max-w-[50%]">
          <p className="mb-1.5 text-[11.5px] font-medium uppercase tracking-wide text-slate-500 md:text-right">Roles</p>
          <ul className="flex flex-wrap gap-2 md:justify-end">
            {assignments.map((assignment) => (
              <li key={assignment.id} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                <Badge tone="blue">{assignment.roleName}</Badge>
                <span className="ml-2 text-slate-700">{assignment.scope?.name ?? "COMSATS University Islamabad"}</span>
                <span className="block text-xs text-slate-500">
                  Since {formatDate(assignment.startDate)}
                  {assignment.endDate ? ` · term ends ${formatDate(assignment.endDate)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
        <Fact label="Employee ID" value={user.employeeId} />
        <Fact label="Joining date" value={formatDate(user.joiningDate)} />
        <Fact label="Account created" value={formatDate(createdAt)} />
        <Fact label="Last sign-in" value={formatDateTime(user.lastLoginAt)} />
        <Fact label="Password changed" value={formatDateTime(user.passwordChangedAt)} />
      </dl>
    </Card>
  );
}

function Profile() {
  const { refresh } = useSession();
  const { data, error, reload } = useApiData("/profile");

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { user, assignments, createdAt } = data;

  return (
    <>
      <PageHeader title="Profile" subtitle="Your account details, roles and password." />
      <ProfileSummary user={user} assignments={assignments} createdAt={createdAt} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ProfileForm
          user={user}
          onSaved={() => {
            reload();
            refresh();
          }}
        />
        <ChangePasswordForm />
      </div>
    </>
  );
}

export default function ProfilePage() {
  return (
    <RequirePermission anyOf={["profile.manage_own"]}>
      <Profile />
    </RequirePermission>
  );
}
