import { IconTile, labelVisual, titleVisual, TONES } from "./visuals";

export function Card({ title, subtitle, actions, children, className = "", bodyClassName = "p-4" }) {
  const visual = title ? titleVisual(title) : null;
  return (
    <section className={`min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-card print:shadow-none ${className}`}>
      {(title || actions) && (
        <header className="card-header flex min-h-[46px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {visual && <IconTile icon={visual.icon} tone={visual.tone} size="sm" />}
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <h2 className="text-[15px] font-semibold leading-5 tracking-tight text-slate-900">{title}</h2>
              {subtitle && <span className="text-xs text-slate-500">{subtitle}</span>}
            </div>
          </div>
          {actions}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint }) {
  const { icon, tone } = labelVisual(label);
  const longText = typeof value === "string" && value.length > 9;
  const percent = /^\d+(\.\d+)?%$/.test(String(value)) ? Math.min(100, parseFloat(value)) : null;
  return (
    <div
      className={`relative flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl sm:gap-3 border border-slate-200/80 bg-gradient-to-br from-white from-55% px-3 py-3 sm:px-3.5 shadow-card transition-shadow hover:shadow-raised print:shadow-none ${TONES[tone].wash}`}
    >
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className={`min-w-0 flex-1 ${longText ? "" : "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2"}`}>
        <p className="col-span-2 text-xs font-medium leading-4 text-slate-600">{label}</p>
        <p className={`font-bold tracking-tight text-slate-900 ${longText ? "break-words text-base leading-6" : "text-2xl leading-7"}`}>{value}</p>
        {hint && <p className={`text-[11px] leading-[14px] text-slate-500 ${longText ? "" : "col-span-2 pt-0.5 sm:col-span-1"}`}>{hint}</p>}
      </div>
      {percent !== null && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-slate-200/50" aria-hidden="true">
          <span className={`block h-full rounded-r-full ${TONES[tone].bar}`} style={{ width: `${percent}%` }} />
        </span>
      )}
    </div>
  );
}

// Keeps the cards in full rows on wide screens.
const GRID_COLUMNS = { 1: "", 2: "", 3: "lg:grid-cols-3", 5: "lg:grid-cols-3 xl:grid-cols-5", 6: "lg:grid-cols-3 2xl:grid-cols-6" };

export function StatGrid({ cards }) {
  return (
    <div className={`grid grid-cols-2 gap-2.5 sm:gap-3 ${GRID_COLUMNS[cards.length] ?? "lg:grid-cols-4"}`}>
      {cards.map((card) => (
        <StatCard key={card.label} {...card} />
      ))}
    </div>
  );
}
