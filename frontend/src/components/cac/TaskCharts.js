import { formatDate } from "../../lib/format";
import { EmptyState } from "../ui/States";

export function MemberProgressBars({ members }) {
  if (members.length === 0) return <EmptyState>No active CAC members.</EmptyState>;
  const max = Math.max(1, ...members.map((member) => member.done + member.open));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Done</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand" />Open</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-red-500" />Overdue</span>
      </div>
      {members.map((member) => {
        const onTimeOpen = member.open - member.overdue;
        return (
          <div key={member.userId} className="grid grid-cols-[minmax(0,11rem)_1fr_3.75rem] items-center gap-2.5 text-sm">
            <span className={`truncate ${member.overdue > 0 ? "font-medium text-red-600" : "text-slate-700"}`}>{member.fullName}</span>
            <span className="track flex h-2.5 gap-0.5">
              <span className="bg-emerald-500" style={{ width: `${(member.done / max) * 100}%` }} />
              <span className="bg-brand" style={{ width: `${(onTimeOpen / max) * 100}%` }} />
              <span className="bg-red-500" style={{ width: `${(member.overdue / max) * 100}%` }} />
            </span>
            <span className="text-right text-xs tabular-nums text-slate-500">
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
    <div className="relative flex gap-2 sm:gap-3">
      <span className="pointer-events-none absolute inset-x-0 top-5 flex h-28 flex-col justify-between" aria-hidden="true">
        {[0, 1, 2].map((line) => (
          <span key={line} className="border-t border-dashed border-slate-200" />
        ))}
        <span className="border-t border-slate-300" />
      </span>
      {weeks.map((week) => (
        <div key={week.weekStart} className="relative flex min-w-0 flex-1 flex-col items-center">
          <span className="flex h-[132px] w-full flex-col items-center justify-end">
            <span className="mb-1 text-xs font-bold leading-4 text-slate-800">{week.done}</span>
            <span
              className={`w-full max-w-9 shrink-0 rounded-t-md bg-gradient-to-t ${week.current ? "from-brand/30 to-brand/50" : "from-brand to-[#4C83DA]"}`}
              style={{ height: `${Math.max(3, (week.done / max) * 112)}px` }}
            />
          </span>
          <span className="mt-1.5 whitespace-nowrap text-[10px] font-medium text-slate-500">{formatDate(week.weekStart).slice(0, 6)}</span>
        </div>
      ))}
    </div>
  );
}
