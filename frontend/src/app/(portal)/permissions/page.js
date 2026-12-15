"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, useApiData } from "../../../lib/api";
import { useSession } from "../../../lib/session-context";

// Small permission groups share a row; larger ones use the full width.
const MODULE_SPANS = {
  1: { box: "", grid: "" },
  2: { box: "xl:col-span-2", grid: "sm:grid-cols-2" },
  3: { box: "xl:col-span-3", grid: "sm:grid-cols-2 xl:grid-cols-3" },
};

function RolePermissionsEditor({ matrix, roleCode, onSaved }) {
  const [selected, setSelected] = useState(() => new Set(matrix.grants[roleCode]));
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const modules = [...new Set(matrix.permissions.map((permission) => permission.module))];
  const isLocked = (code) => roleCode === matrix.protectedGrant.roleCode && code === matrix.protectedGrant.permissionCode;

  function toggle(code) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await apiRequest(`/admin/permissions/${roleCode}`, { method: "PUT", body: { permissionCodes: [...selected] } });
      setMessage({ tone: "success", text: "Permissions saved. Users with this role get them at their next request." });
      onSaved();
    } catch (error) {
      setMessage({ tone: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      title={matrix.roles.find((role) => role.code === roleCode).name}
      subtitle={`${selected.size} of ${matrix.permissions.length} permissions`}
      actions={
        <Button icon="check" onClick={save} loading={saving}>
          Save changes
        </Button>
      }
    >
      <div className="space-y-3">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="grid grid-flow-row-dense items-start gap-x-2 gap-y-4 xl:grid-cols-3">
          {modules.map((module) => {
            const span = MODULE_SPANS[Math.min(3, matrix.permissions.filter((permission) => permission.module === module).length)];
            return (
            <div key={module} className={span.box}>
              <p className="text-[11px] font-bold uppercase leading-5 tracking-wider text-brand">{module}</p>
              <div className={`mt-1 grid gap-2 ${span.grid}`}>
                {matrix.permissions
                  .filter((permission) => permission.module === module)
                  .map((permission) => (
                    <label key={permission.code} className="flex cursor-pointer gap-2.5 rounded-lg border border-slate-200 px-3 py-2 has-[:checked]:border-brand/30 has-[:checked]:bg-brand-light/50 text-sm transition-colors hover:border-brand/40 hover:bg-brand-light/40">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand focus:ring-brand"
                        checked={selected.has(permission.code)}
                        disabled={isLocked(permission.code)}
                        onChange={() => toggle(permission.code)}
                      />
                      <span className="min-w-0">
                        <span className="block font-medium leading-[18px] text-slate-900">{permission.description}</span>
                        <span className="mt-0.5 block break-all font-mono text-[11px] text-slate-500">{permission.code}</span>
                      </span>
                    </label>
                  ))}
              </div>
            </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

function PermissionMatrix() {
  const { refresh } = useSession();
  const { data, error, reload } = useApiData("/admin/permissions");
  const [roleCode, setRoleCode] = useState("UNIVERSITY_ADMIN");

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  return (
    <>
      <PageHeader title="Role Permissions" subtitle="Choose what each role can do. Organizational scope still limits which records a user can reach." />
      <div className="flex flex-wrap gap-2">
        {data.roles.map((role) => (
          <button
            key={role.code}
            type="button"
            onClick={() => setRoleCode(role.code)}
            className={`h-8 rounded-full border px-3.5 text-sm font-medium transition-colors ${role.code === roleCode ? "border-brand bg-brand text-white shadow-sm" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {role.name}
          </button>
        ))}
      </div>
      <RolePermissionsEditor
        key={`${roleCode}-${data.grants[roleCode].join(",")}`}
        matrix={data}
        roleCode={roleCode}
        onSaved={() => {
          reload();
          refresh();
        }}
      />
    </>
  );
}

export default function PermissionsPage() {
  return (
    <RequirePermission anyOf={["permissions.manage"]}>
      <PermissionMatrix />
    </RequirePermission>
  );
}
