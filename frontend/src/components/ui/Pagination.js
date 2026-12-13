export function Pagination({ page, totalPages, total, pageSize, itemLabel, onChange }) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1).filter(
    (number) => number === 1 || number === totalPages || Math.abs(number - page) <= 1,
  );
  const button = "h-7 min-w-7 rounded border px-2 text-xs";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
      <span>
        Showing {first}–{last} of {total} {itemLabel}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className={`${button} border-slate-300 bg-white disabled:opacity-40`}>
          Previous
        </button>
        {pages.map((number) => (
          <button
            key={number}
            type="button"
            onClick={() => onChange(number)}
            className={`${button} ${number === page ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}
          >
            {number}
          </button>
        ))}
        <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)} className={`${button} border-slate-300 bg-white disabled:opacity-40`}>
          Next
        </button>
      </div>
    </div>
  );
}
