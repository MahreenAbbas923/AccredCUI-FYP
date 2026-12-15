const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  gray: "bg-slate-100 text-slate-600 ring-slate-500/15",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/15",
  blue: "bg-brand-light text-brand ring-brand/15",
};

const STATUS_TONES = { ACTIVE: "green", INACTIVE: "gray", SET: "green", TEMPORARY: "amber", NOT_SET: "red", RESET_REQUESTED: "amber" };
const STATUS_LABELS = { ACTIVE: "Active", INACTIVE: "Inactive", SET: "Set", TEMPORARY: "Temporary", NOT_SET: "Not set", RESET_REQUESTED: "Reset requested" };

// "dot" adds a small status light in the badge colour.
export function Badge({ tone = "gray", dot = false, children }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 ring-1 ring-inset ${TONES[tone]} ${dot ? "before:mr-1.5 before:h-1.5 before:w-1.5 before:rounded-full before:bg-current before:opacity-80 before:content-['']" : ""}`}>{children}</span>;
}

export function StatusBadge({ status }) {
  return <Badge dot tone={STATUS_TONES[status] ?? "gray"}>{STATUS_LABELS[status] ?? status}</Badge>;
}
