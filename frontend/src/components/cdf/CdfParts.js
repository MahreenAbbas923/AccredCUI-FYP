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
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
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
        className={`control block w-full px-3 py-2 ${error ? "control-error" : ""}`}
        {...props}
      />
    </Field>
  );
}

const CELL = "w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:border-transparent disabled:bg-transparent disabled:px-0";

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
      <h3 className="flex items-center gap-2 pt-2 text-sm font-semibold text-navy before:h-4 before:w-1 before:rounded-full before:bg-brand before:content-['']">{children}</h3>
      {actions}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={`-mb-px border-b-2 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors ${tab.value === value ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {tab.label}
          {tab.count !== undefined && tab.count !== null && <span className="ml-1.5 rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
