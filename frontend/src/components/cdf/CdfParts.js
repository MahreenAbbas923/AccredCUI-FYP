"use client";

import { useId } from "react";
import { ITEM_STATUS_TONES, PROVENANCE, STATUS_LABELS, STATUS_TONES } from "../../lib/cdf";
import { Badge } from "../ui/Badge";
import { Field } from "../ui/FormField";

export function CdfStatusBadge({ status }) {
  return <Badge tone={STATUS_TONES[status] ?? "gray"}>{STATUS_LABELS[status] ?? status}</Badge>;
}

export function ItemStatusBadge({ status }) {
  if (!status) return null;
  return <Badge tone={ITEM_STATUS_TONES[status] ?? "gray"}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
}

export function ProvenanceBadge({ classification }) {
  const item = PROVENANCE[classification];
  if (!item) return null;
  return (
    <span title={item.help}>
      <Badge tone={item.tone}>{item.label}</Badge>
    </span>
  );
}

export function DraftNotice({ status }) {
  if (status === "APPROVED") return null;
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
      DRAFT – not academically approved. AI-generated content and every CLO-to-GA/SO mapping must be reviewed and confirmed by faculty.
    </div>
  );
}

export function TextArea({ label, required, hint, error, rows = 3, ...props }) {
  const id = useId();
  return (
    <Field label={label} required={required} hint={hint} error={error} htmlFor={id}>
      <textarea
        id={id}
        rows={rows}
        className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:bg-slate-50 disabled:text-slate-600 ${error ? "border-red-400" : "border-slate-300 focus:border-brand"}`}
        {...props}
      />
    </Field>
  );
}

const CELL = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:border-transparent disabled:bg-transparent disabled:px-0";

export function CellInput({ value, onChange, disabled, className = "", ...props }) {
  return <input value={value ?? ""} onChange={(event) => onChange(event.target.value)} disabled={disabled} className={`${CELL} ${className}`} {...props} />;
}

export function CellText({ value, onChange, disabled, rows = 2 }) {
  if (disabled) return <p className="whitespace-pre-wrap text-sm text-slate-800">{value || "—"}</p>;
  return <textarea value={value ?? ""} rows={rows} onChange={(event) => onChange(event.target.value)} className={CELL} />;
}

export function CellSelect({ value, onChange, options, disabled }) {
  if (disabled) return <span className="text-sm text-slate-800">{value}</span>;
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className={CELL}>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

export function SectionTitle({ children, actions }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between gap-3 first:mt-0">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-brand">{children}</h3>
      {actions}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200 px-5">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={`-mb-px border-b-2 px-3 py-2.5 text-sm ${tab.value === value ? "border-brand font-semibold text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {tab.label}
          {tab.count !== undefined && tab.count !== null && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
