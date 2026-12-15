export function Pagination({ page, totalPages, total, pageSize, itemLabel, onChange }) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1).filter(
    (number) => number === 1 || number === totalPages || Math.abs(number - page) <= 1,
  );
  const button = "h-7 min-w-7 rounded-lg border px-2 text-xs font-medium transition-colors";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
      <span>
        Showing {first}–{last} of {total} {itemLabel}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className={`${button} border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40`}>
          Previous
        </button>
        {pages.map((number) => (
          <button
            key={number}
            type="button"
            onClick={() => onChange(number)}
            className={`${button} ${number === page ? "border-brand bg-brand text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {number}
          </button>
        ))}
        <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)} className={`${button} border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40`}>
          Next
        </button>
      </div>
    </div>
  );
}
