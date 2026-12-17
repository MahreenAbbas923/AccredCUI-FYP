"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { todayIso } from "../../lib/format";
import { scopeOptionLabel } from "../../lib/managed-roles";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { SelectInput, TextInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";

const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
];
const CAC_POSITION_OPTIONS = [
  { value: "MEMBER", label: "Member" },
  { value: "SECRETARY", label: "Secretary" },
];

function initialForm(row, scopes) {
  return {
    fullName: row?.user.fullName ?? "",
    employeeId: row?.user.employeeId ?? "",
    email: row?.user.email ?? "",
    designation: row?.user.designation ?? "",
    specialization: row?.user.specialization ?? "",
    joiningDate: row?.user.joiningDate ?? "",
    scopeId: row?.scope?.id ?? (scopes.length === 1 ? scopes[0].id : ""),
    userId: "",
    startDate: row?.startDate ?? todayIso(),
    endDate: row?.endDate ?? "",
    cacPosition: row?.cacPosition ?? "MEMBER",
    status: row?.status ?? "ACTIVE",
  };
}

function buildPayload(form, policy, isEdit, mode, replaceHolder) {
  const pick = (...keys) => Object.fromEntries(keys.map((key) => [key, form[key]]));
  const optional = (condition, ...keys) => (condition ? pick(...keys) : {});

  if (policy.createsAccount && !isEdit && mode === "existing") {
    return { ...pick("userId", "scopeId"), ...optional(policy.termEndRequired, "endDate"), ...(replaceHolder ? { replaceHolder: true } : {}) };
  }
  if (policy.createsAccount) {
    return {
      ...pick("fullName", "designation", "scopeId"),
      ...optional(!isEdit, "employeeId", "email"),
      ...optional(isEdit, "status"),
      ...optional(policy.facultyProfile, "specialization", "joiningDate"),
      ...optional(policy.termEndRequired, "endDate"),
      ...(replaceHolder ? { replaceHolder: true } : {}),
    };
  }
  return {
    ...optional(!isEdit, "scopeId", "userId", "startDate"),
    ...optional(isEdit, "status"),
    ...optional(isEdit && policy.hasTerm && !policy.hasPosition, "startDate"),
    ...(policy.hasTerm ? { endDate: form.endDate || null } : {}),
    ...optional(policy.hasPosition, "cacPosition"),
  };
}

export function AccountFormModal({ roleKey, page, options, row, onClose, onSaved }) {
  const { policy, scopes, candidates, designations } = options;
  const isEdit = Boolean(row);
  const [form, setForm] = useState(() => initialForm(row, scopes));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [minimumDate] = useState(todayIso);
  const offersExisting = policy.createsAccount && policy.allowsExistingFaculty && !isEdit;
  const [mode, setMode] = useState(offersExisting && candidates.length > 0 ? "existing" : "new");
  const usesExistingFaculty = !policy.createsAccount || (offersExisting && mode === "existing");

  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const selectedScope = scopes.find((scope) => scope.id === form.scopeId);
  // A new account-holding role (Dean, Chairman, CAC Head) may replace the current holder; edits and assigned roles still need a vacant unit.
  const canReplaceHolder = Boolean(policy.singleHolder && policy.createsAccount && !isEdit);
  const currentHolder = canReplaceHolder && selectedScope?.holder ? selectedScope.holder : null;
  const scopeChoices = scopes.map((scope) => ({
    value: scope.id,
    label: scopeOptionLabel(scope, policy),
    disabled: Boolean(policy.singleHolder && scope.holder && scope.holder.assignmentId !== row?.id && !canReplaceHolder),
  }));
  const chooseScope = (event) => {
    setReplaceConfirmed(false);
    setForm((current) => ({ ...current, scopeId: event.target.value, userId: "" }));
  };
  const matchesScope = (candidate) =>
    !selectedScope || (policy.scopeType === "FACULTY" ? candidate.facultyId === selectedScope.id : candidate.departmentId === selectedScope.departmentId);
  const candidateChoices = candidates
    .filter(matchesScope)
    .map((candidate) => ({ value: candidate.id, label: `${candidate.fullName} — ${candidate.designation}${candidate.specialization ? `, ${candidate.specialization}` : ""}` }));

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      if (currentHolder && !replaceConfirmed) {
        setErrors({ scopeId: `Confirm that ${currentHolder.fullName} should be replaced, or pick another ${page.scopeLabel.toLowerCase()}` });
        setMessage(null);
        setSaving(false);
        return;
      }
      const body = buildPayload(form, policy, isEdit, mode, Boolean(currentHolder && replaceConfirmed));
      const result = isEdit
        ? await apiRequest(`/accounts/${roleKey}/${row.id}`, { method: "PATCH", body })
        : await apiRequest(`/accounts/${roleKey}`, { method: "POST", body });
      onSaved(result, form);
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  const title = isEdit ? `Edit ${policy.label}` : page.addLabel;
  const subtitle = isEdit ? row.user.fullName : policy.createsAccount ? `New ${policy.label} account` : `Assign the ${policy.label} role`;

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="account-form" icon="check" loading={saving}>
            {isEdit ? "Save changes" : page.addLabel}
          </Button>
        </>
      }
    >
      <form id="account-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <Alert tone="error">{message}</Alert>}

        {offersExisting && (
          <fieldset className="flex flex-wrap gap-5 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
            {[
              ["existing", "Existing faculty member"],
              ["new", "New account"],
            ].map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-slate-700">
                <input type="radio" name="account-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="text-brand focus:ring-brand" />
                {label}
              </label>
            ))}
          </fieldset>
        )}

        {offersExisting && mode === "existing" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput
              label={page.scopeLabel}
              required
              placeholder={`Select ${page.scopeLabel.toLowerCase()}`}
              options={scopeChoices}
              value={form.scopeId}
              onChange={chooseScope}
              error={errors.scopeId}
            />
            <SelectInput
              label="Faculty member"
              required
              placeholder={candidateChoices.length ? "Select faculty member" : "No eligible faculty members"}
              options={candidateChoices}
              value={form.userId}
              onChange={update("userId")}
              error={errors.userId}
              hint={`Faculty of the selected ${page.scopeLabel.toLowerCase()} who are not already ${policy.label}s`}
            />
            {policy.termEndRequired && (
              <TextInput
                label="Term end date"
                required
                type="date"
                min={minimumDate}
                value={form.endDate}
                onChange={update("endDate")}
                error={errors.endDate}
                hint={`A future date, at most ${policy.maxTermYears} years from today`}
              />
            )}
          </div>
        )}

        {policy.createsAccount && !usesExistingFaculty && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Full name" required value={form.fullName} onChange={update("fullName")} error={errors.fullName} placeholder="Dr. Hamid Raza" />
            <TextInput
              label="Employee ID"
              required
              value={form.employeeId}
              onChange={update("employeeId")}
              error={errors.employeeId}
              disabled={isEdit}
              placeholder="CUI-EMP-0510"
              hint={isEdit ? "Cannot be changed" : undefined}
            />
            <TextInput
              label="Institutional email"
              required
              type="email"
              value={form.email}
              onChange={update("email")}
              error={errors.email}
              disabled={isEdit}
              placeholder="name@comsats.edu.pk"
              hint={isEdit ? "Cannot be changed" : undefined}
            />
            <SelectInput
              label="Designation"
              required
              placeholder="Select designation"
              options={designations.map((designation) => ({ value: designation, label: designation }))}
              value={form.designation}
              onChange={update("designation")}
              error={errors.designation}
            />
            {policy.facultyProfile && (
              <>
                <TextInput label="Specialization" required value={form.specialization} onChange={update("specialization")} error={errors.specialization} />
                <TextInput label="Joining date" required type="date" value={form.joiningDate} onChange={update("joiningDate")} error={errors.joiningDate} />
              </>
            )}
            <SelectInput
              label={page.scopeLabel}
              required
              placeholder={`Select ${page.scopeLabel.toLowerCase()}`}
              options={scopeChoices}
              value={form.scopeId}
              onChange={isEdit ? update("scopeId") : chooseScope}
              error={errors.scopeId}
            />
            {policy.termEndRequired && (
              <TextInput
                label="Term end date"
                required
                type="date"
                min={minimumDate}
                value={form.endDate}
                onChange={update("endDate")}
                error={errors.endDate}
                hint={`A future date, at most ${policy.maxTermYears} years from today`}
              />
            )}
          </div>
        )}

        {!policy.createsAccount && (
          <div className="grid gap-4 sm:grid-cols-2">
            {isEdit ? (
              <>
                <TextInput label="Faculty member" value={row.user.fullName} disabled />
                <TextInput label={page.scopeLabel} value={row.scope?.name ?? ""} disabled />
              </>
            ) : (
              <>
                <SelectInput
                  label={page.scopeLabel}
                  required
                  placeholder={`Select ${page.scopeLabel.toLowerCase()}`}
                  options={scopeChoices}
                  value={form.scopeId}
                  onChange={(event) => setForm((current) => ({ ...current, scopeId: event.target.value, userId: "" }))}
                  error={errors.scopeId}
                />
                <SelectInput
                  label="Faculty member"
                  required
                  placeholder={candidateChoices.length ? "Select faculty member" : "No eligible faculty members"}
                  options={candidateChoices}
                  value={form.userId}
                  onChange={update("userId")}
                  error={errors.userId}
                  hint={`Faculty members who are already ${policy.label}s are not listed`}
                />
              </>
            )}
            {policy.hasPosition && (
              <SelectInput label="CAC role" required options={CAC_POSITION_OPTIONS} value={form.cacPosition} onChange={update("cacPosition")} error={errors.cacPosition} hint="The CAC can have only one Secretary" />
            )}
            {(!isEdit || (policy.hasTerm && !policy.hasPosition)) && (
              <TextInput
                label="Start date"
                required
                type="date"
                min={isEdit ? undefined : minimumDate}
                value={form.startDate}
                onChange={update("startDate")}
                error={errors.startDate}
                hint={isEdit ? undefined : "Cannot be in the past"}
              />
            )}
            {policy.hasTerm && (
              <TextInput label="Term end date" type="date" value={form.endDate} onChange={update("endDate")} error={errors.endDate} hint="Optional" />
            )}
          </div>
        )}

        {currentHolder && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-semibold">
              {selectedScope.name} already has a {policy.label}: {currentHolder.fullName}
            </p>
            <p className="mt-1 text-amber-800">
              To appoint someone else, replace the current {policy.label}. Their {policy.label} role ends today and the new {policy.label} takes over. Their account and
              past records are kept.
            </p>
            <label className="mt-2.5 flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={replaceConfirmed}
                onChange={(event) => setReplaceConfirmed(event.target.checked)}
                className="rounded border-amber-300 text-brand focus:ring-brand"
              />
              Replace {currentHolder.fullName} as {policy.label}
            </label>
          </div>
        )}

        {isEdit && (
          <div className="sm:w-1/2">
            <SelectInput
              label="Status"
              required
              options={STATUS_OPTIONS}
              value={form.status}
              onChange={update("status")}
              error={errors.status}
              hint={`An inactive ${policy.label} cannot sign in with this role`}
            />
          </div>
        )}

        {!isEdit && usesExistingFaculty && candidateChoices.length === 0 && (
          <Alert tone="warning">
            No eligible faculty members{selectedScope ? ` in ${selectedScope.name}` : ""}. {policy.label}s are chosen from existing faculty member
            accounts, which the University Admin creates under Faculty Accounts.
          </Alert>
        )}

        {!isEdit && usesExistingFaculty && policy.createsAccount && (
          <Alert tone="info">The {policy.label} role is added to the faculty member&apos;s existing account. They sign in with their current password and pick this role.</Alert>
        )}

        {!isEdit && policy.createsAccount && !usesExistingFaculty && (
          <Alert tone="info">A temporary password will be generated for the new {policy.label}. They must change it at first sign-in; it expires after 72 hours.</Alert>
        )}
      </form>
    </Modal>
  );
}
