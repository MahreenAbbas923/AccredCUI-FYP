export function TaskTabs({ tabs, value, counts, onChange }) {
  return (
    <div className="flex gap-1 border-b border-slate-200 px-5">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={`-mb-px border-b-2 px-3 py-2.5 text-sm ${tab.value === value ? "border-brand font-semibold text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {tab.label}
          {counts && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{counts[tab.value] ?? 0}</span>}
        </button>
      ))}
    </div>
  );
}
