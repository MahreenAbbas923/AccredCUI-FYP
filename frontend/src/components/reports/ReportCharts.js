import { EmptyState } from "../ui/States";

const SERIES_COLORS = ["bg-brand", "bg-emerald-500", "bg-amber-500", "bg-slate-400"];
const BREAKDOWN_COLORS = ["bg-brand", "bg-emerald-500", "bg-amber-500", "bg-sky-400", "bg-red-500", "bg-violet-500", "bg-slate-400"];

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      {items.map((item, index) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${item.color ?? SERIES_COLORS[index]}`} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function TrendChart({ chart }) {
  if (chart.points.length === 0) return <EmptyState>No semesters to compare yet.</EmptyState>;
  return (
    <div className="space-y-3">
      <Legend items={chart.series} />
      <div className="flex h-52 items-end gap-4 border-b border-slate-200 pb-1">
        {chart.points.map((point) => (
          <div key={point.label} className="flex h-full min-w-0 flex-1 flex-col">
            <div className="flex flex-1 items-end justify-center gap-1">
              {chart.series.map((series, index) => {
                const value = point.values[series.key];
                return (
                  <div key={series.key} className="flex h-full w-full max-w-7 flex-col justify-end" title={`${series.label}: ${value === null ? "no data" : `${value}%`}`}>
                    <span className="mb-0.5 text-center text-[10px] text-slate-500">{value === null ? "–" : value}</span>
                    <span className={`w-full rounded-t ${SERIES_COLORS[index]}`} style={{ height: `${value ?? 0}%` }} />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-4">
        {chart.points.map((point) => (
          <span key={point.label} className="min-w-0 flex-1 truncate text-center text-xs text-slate-600">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function BarChart({ chart }) {
  if (chart.items.length === 0) return <EmptyState>No data for these filters.</EmptyState>;
  return (
    <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
      {chart.items.map((item) => (
        <div key={item.label} className="grid grid-cols-[minmax(0,10rem)_1fr_3.5rem] items-center gap-3 text-sm" title={item.hint ?? undefined}>
          <span className="truncate text-slate-700">{item.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, ((item.value ?? 0) / chart.max) * 100)}%` }} />
          </span>
          <span className="text-right text-xs font-medium text-slate-700">{item.value === null ? "–" : `${item.value}${chart.unit}`}</span>
        </div>
      ))}
    </div>
  );
}

function Breakdown({ chart }) {
  const total = chart.items.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return <EmptyState>No data for these filters.</EmptyState>;
  const items = chart.items.map((item, index) => ({ ...item, color: BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] }));
  return (
    <div className="space-y-4">
      <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
        {items.map((item) => (
          <span key={item.label} className={item.color} style={{ width: `${(item.value / total) * 100}%` }} title={`${item.label}: ${item.value}`} />
        ))}
      </div>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-slate-700">
              <span className={`h-2.5 w-2.5 rounded-sm ${item.color}`} />
              {item.label}
            </span>
            <span className="text-xs text-slate-500">
              {item.value} · {Math.round((item.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CHARTS = { trend: TrendChart, bars: BarChart, breakdown: Breakdown };

export function ReportChart({ chart }) {
  const Chart = CHARTS[chart.type];
  return Chart ? <Chart chart={chart} /> : null;
}
