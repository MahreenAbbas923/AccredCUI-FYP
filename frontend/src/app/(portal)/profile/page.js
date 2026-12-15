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

function DetailRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm first:pt-0 last:pb-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value}</dd>
    </div>
  );
}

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

function Profile() {
  const { refresh } = useSession();
  const { data, error, reload } = useApiData("/profile");

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { user, assignments, createdAt } = data;

  return (
    <>
      <PageHeader title="Profile" subtitle="Your account details, roles and password." />
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Card title="Account details">
          <dl className="divide-y divide-slate-100">
            <DetailRow label="Name" value={user.fullName} />
            <DetailRow label="Email" value={user.email} />
            <DetailRow label="Employee ID" value={user.employeeId} />
            <DetailRow label="Designation" value={user.designation} />
            <DetailRow label="Specialization" value={user.specialization ?? "—"} />
            <DetailRow label="Joining date" value={formatDate(user.joiningDate)} />
            <DetailRow label="Account status" value={<StatusBadge status={user.status} />} />
            <DetailRow label="Account created" value={formatDate(createdAt)} />
            <DetailRow label="Last sign-in" value={formatDateTime(user.lastLoginAt)} />
            <DetailRow label="Password changed" value={formatDateTime(user.passwordChangedAt)} />
          </dl>
        </Card>
        <div className="space-y-4 xl:col-span-2">
          <Card title="Roles" bodyClassName="">
            <ul className="divide-y divide-slate-100">
              {assignments.map((assignment) => (
                <li key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge tone="blue">{assignment.roleName}</Badge>
                    <span className="text-slate-700">{assignment.scope?.name ?? "COMSATS University Islamabad"}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    Since {formatDate(assignment.startDate)}
                    {assignment.endDate ? ` · term ends ${formatDate(assignment.endDate)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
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
        </div>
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
