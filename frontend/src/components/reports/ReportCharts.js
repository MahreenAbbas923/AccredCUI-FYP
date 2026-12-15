import { EmptyState } from "../ui/States";
import { Donut } from "../ui/visuals";

const SERIES_COLORS = ["bg-brand", "bg-emerald-500", "bg-amber-500", "bg-slate-400"];
const BREAKDOWN_COLORS = [
  { color: "bg-brand", stroke: "stroke-brand" },
  { color: "bg-emerald-500", stroke: "stroke-emerald-500" },
  { color: "bg-amber-500", stroke: "stroke-amber-500" },
  { color: "bg-sky-400", stroke: "stroke-sky-400" },
  { color: "bg-red-500", stroke: "stroke-red-500" },
  { color: "bg-violet-500", stroke: "stroke-violet-500" },
  { color: "bg-slate-400", stroke: "stroke-slate-400" },
];

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      {items.map((item, index) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.color ?? SERIES_COLORS[index]}`} />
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
      <div className="relative flex h-60 items-end gap-4 border-b border-slate-300">
        <span className="pointer-events-none absolute inset-x-0 bottom-0 top-[18px] flex flex-col justify-between" aria-hidden="true">
          {[0, 1, 2, 3].map((line) => (
            <span key={line} className="border-t border-dashed border-slate-200" />
          ))}
          <span />
        </span>
        {chart.points.map((point) => (
          <div key={point.label} className="relative flex h-full min-w-0 flex-1 flex-col pt-[18px]">
            <div className="flex flex-1 items-end justify-center gap-1.5">
              {chart.series.map((series, index) => {
                const value = point.values[series.key];
                return (
                  <div key={series.key} className="relative h-full w-full max-w-8" title={`${series.label}: ${value === null ? "no data" : `${value}%`}`}>
                    <span className="absolute inset-x-0 text-center text-[10.5px] font-semibold leading-[18px] text-slate-600" style={{ bottom: `${value ?? 0}%` }}>
                      {value === null ? "–" : value}
                    </span>
                    <span className={`absolute inset-x-0 bottom-0 rounded-t-md ${SERIES_COLORS[index]}`} style={{ height: `${value ?? 0}%` }} />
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
    <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
      {chart.items.map((item) => (
        <div key={item.label} className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-2.5 text-sm" title={item.hint ?? undefined}>
          <span className="truncate text-slate-700">{item.label}</span>
          <span className="track h-2.5">
            <span className="fill bg-brand" style={{ width: `${Math.min(100, ((item.value ?? 0) / chart.max) * 100)}%` }} />
          </span>
          <span className="text-right text-xs font-bold tabular-nums text-slate-800">{item.value === null ? "–" : `${item.value}${chart.unit}`}</span>
        </div>
      ))}
    </div>
  );
}

function Breakdown({ chart }) {
  const total = chart.items.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return <EmptyState>No data for these filters.</EmptyState>;
  const items = chart.items.map((item, index) => ({ ...item, ...BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] }));
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <Donut segments={items.map((item) => ({ key: item.label, value: item.value, stroke: item.stroke }))} label={total} caption="total" size={124} thickness={16} />
      <ul className="min-w-48 flex-1 divide-y divide-slate-100 text-sm">
        {items.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-2 py-1.5" title={`${item.label}: ${item.value}`}>
            <span className="flex items-center gap-2 text-slate-700">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.color}`} />
              {item.label}
            </span>
            <span className="text-xs font-semibold tabular-nums text-slate-700">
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
