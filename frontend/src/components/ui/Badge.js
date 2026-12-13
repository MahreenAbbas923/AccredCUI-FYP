const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  gray: "bg-slate-100 text-slate-600 ring-slate-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-brand-light text-brand ring-blue-200",
};

const STATUS_TONES = { ACTIVE: "green", INACTIVE: "gray", SET: "green", TEMPORARY: "amber", NOT_SET: "red", RESET_REQUESTED: "amber" };
const STATUS_LABELS = { ACTIVE: "Active", INACTIVE: "Inactive", SET: "Set", TEMPORARY: "Temporary", NOT_SET: "Not set", RESET_REQUESTED: "Reset requested" };

export function Badge({ tone = "gray", children }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}

export function StatusBadge({ status }) {
  return <Badge tone={STATUS_TONES[status] ?? "gray"}>{STATUS_LABELS[status] ?? status}</Badge>;
}
