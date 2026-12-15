export function TaskTabs({ tabs, value, counts, onChange }) {
  return (
    <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 [scrollbar-width:none] px-4">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={`border-b-2 shrink-0 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors ${tab.value === value ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {tab.label}
          {counts && <span className="ml-1.5 rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{counts[tab.value] ?? 0}</span>}
        </button>
      ))}
    </div>
  );
}
