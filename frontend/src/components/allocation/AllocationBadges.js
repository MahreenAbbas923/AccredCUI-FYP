import { ALLOCATION_STATUS_LABELS } from "../../lib/allocation";
import { Badge } from "../ui/Badge";

const TONES = { ALLOCATED: "green", UNALLOCATED: "gray" };

export function AllocationStatusBadge({ status }) {
  return <Badge tone={TONES[status]}>{ALLOCATION_STATUS_LABELS[status]}</Badge>;
}

export function WorkloadBar({ hours, max }) {
  const percent = Math.min(100, (hours / max) * 100);
  const tone = hours >= max ? "bg-red-500" : hours >= max - 3 ? "bg-amber-500" : "bg-brand";
  return (
    <div className="flex items-center gap-2">
      <span className="h-2 w-24 rounded-full bg-slate-100">
        <span className={`block h-2 rounded-full ${tone}`} style={{ width: `${percent}%` }} />
      </span>
      <span className="whitespace-nowrap text-xs font-medium text-slate-700">
        {hours}/{max} CH
      </span>
    </div>
  );
}
