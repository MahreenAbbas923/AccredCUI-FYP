import { formatDate } from "../../lib/format";
import { EmptyState } from "../ui/States";

export function MemberProgressBars({ members }) {
  if (members.length === 0) return <EmptyState>No active CAC members.</EmptyState>;
  const max = Math.max(1, ...members.map((member) => member.done + member.open));

  return (
    <div className="space-y-3">
      <div className="flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Done</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand" />Open</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" />Overdue</span>
      </div>
      {members.map((member) => {
        const onTimeOpen = member.open - member.overdue;
        return (
          <div key={member.userId} className="grid grid-cols-[9rem_1fr_4.5rem] items-center gap-3 text-sm">
            <span className={`truncate ${member.overdue > 0 ? "font-medium text-red-600" : "text-slate-700"}`}>{member.fullName}</span>
            <span className="flex h-3 overflow-hidden rounded-full bg-slate-100">
              <span className="bg-emerald-500" style={{ width: `${(member.done / max) * 100}%` }} />
              <span className="bg-brand" style={{ width: `${(onTimeOpen / max) * 100}%` }} />
              <span className="bg-red-500" style={{ width: `${(member.overdue / max) * 100}%` }} />
            </span>
            <span className="text-right text-xs text-slate-500">
              {member.done}/{member.done + member.open} done
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function WeeklyDoneChart({ weeks }) {
  const max = Math.max(1, ...weeks.map((week) => week.done));
  return (
    <div className="flex h-44 items-end gap-3">
      {weeks.map((week) => (
        <div key={week.weekStart} className="flex flex-1 flex-col items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-700">{week.done}</span>
          <span className="flex h-28 w-full items-end">
            <span className={`w-full rounded-t ${week.current ? "bg-brand/40" : "bg-brand"}`} style={{ height: `${Math.max(4, (week.done / max) * 100)}%` }} />
          </span>
          <span className="text-[10px] text-slate-500">{formatDate(week.weekStart).slice(0, 6)}</span>
        </div>
      ))}
    </div>
  );
}
