import { PRIORITY_LABELS, STATUS_LABELS } from "../../lib/cac";
import { Badge } from "../ui/Badge";

const STATUS_TONES = { NOT_STARTED: "gray", IN_PROGRESS: "blue", DONE: "green" };
const PRIORITY_TONES = { LOW: "gray", MEDIUM: "amber", HIGH: "red" };

export function TaskStatusBadge({ task }) {
  if (task.isOverdue) return <Badge tone="red">Overdue</Badge>;
  return <Badge tone={STATUS_TONES[task.status]}>{STATUS_LABELS[task.status]}</Badge>;
}

export function PriorityBadge({ priority }) {
  return <Badge tone={PRIORITY_TONES[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}

export function ProgressBar({ value, tone = "brand" }) {
  const color = tone === "red" ? "bg-red-500" : value === 100 ? "bg-emerald-500" : "bg-brand";
  return (
    <div className="flex items-center gap-2">
      <span className="h-2 w-24 rounded-full bg-slate-100">
        <span className={`block h-2 rounded-full ${color}`} style={{ width: `${value}%` }} />
      </span>
      <span className="w-9 text-right text-xs font-medium text-slate-700">{value}%</span>
    </div>
  );
}
