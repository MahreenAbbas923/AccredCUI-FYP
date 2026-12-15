import { ALLOCATION_STATUS_LABELS } from "../../lib/allocation";
import { Badge } from "../ui/Badge";

const TONES = { ALLOCATED: "green", UNALLOCATED: "amber" };

export function AllocationStatusBadge({ status }) {
  return <Badge dot tone={TONES[status]}>{ALLOCATION_STATUS_LABELS[status]}</Badge>;
}

export function WorkloadBar({ hours, max }) {
  const percent = Math.min(100, (hours / max) * 100);
  const tone = hours >= max ? "bg-red-500" : hours >= max - 3 ? "bg-amber-500" : "bg-brand";
  return (
    <div className="flex items-center gap-2">
      <span className="track h-[7px] w-20">
        <span className={`fill ${tone}`} style={{ width: `${percent}%` }} />
      </span>
      <span className="min-w-[3.25rem] whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700">
        {hours}/{max} CH
      </span>
    </div>
  );
}
