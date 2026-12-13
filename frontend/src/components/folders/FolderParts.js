import { Badge } from "../ui/Badge";

const STATE_BADGES = {
  NOT_CREATED: { tone: "gray", label: "Not created" },
  IN_PROGRESS: { tone: "amber", label: "In progress" },
  COMPLETE: { tone: "blue", label: "Complete" },
  SUBMITTED: { tone: "green", label: "Submitted" },
  IN_REVIEW: { tone: "blue", label: "In review" },
  RETURNED: { tone: "red", label: "Returned" },
  ACCEPTED: { tone: "green", label: "Accepted" },
};

export const STATE_FILTERS = [
  { value: "NOT_CREATED", label: "Not created" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETE", label: "Complete, not submitted" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "OVERDUE", label: "Overdue" },
];

export function FolderStateBadge({ state, overdue }) {
  const badge = STATE_BADGES[state] ?? { tone: "gray", label: state };
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={badge.tone}>{badge.label}</Badge>
      {overdue && <Badge tone="red">Overdue</Badge>}
    </span>
  );
}

export function ProgressBar({ percent, wide = false }) {
  const tone = percent === 100 ? "bg-emerald-500" : percent >= 50 ? "bg-brand" : "bg-amber-500";
  return (
    <span className={`flex items-center gap-2 ${wide ? "w-full" : "w-36"}`}>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${percent}%` }} />
      </span>
      <span className="w-9 text-right text-xs font-medium text-slate-700">{percent}%</span>
    </span>
  );
}

export function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
