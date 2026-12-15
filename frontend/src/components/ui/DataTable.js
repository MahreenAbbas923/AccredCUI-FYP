import { Avatar } from "./visuals";

export function DataTable({ columns, rows, rowKey = "id", emptyMessage = "No records found.", loading = false }) {
  return (
    <div className="overflow-x-auto">
      <table className={`min-w-full text-sm ${columns.length > 4 ? "max-md:min-w-[46rem]" : ""}`}>
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11.5px] font-semibold text-slate-600">
            {columns.map((column) => (
              <th key={column.key} className={`whitespace-nowrap px-2.5 py-2 first:pl-4 last:pr-4 ${column.className ?? ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={loading ? "opacity-50" : ""}>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-6 text-center text-slate-500">
                {loading ? "Loading…" : emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row[rowKey]} className="border-b border-slate-100 transition-colors last:border-0 hover:bg-brand-light/40">
                {columns.map((column) => (
                  <td key={column.key} className={`px-3 py-2 align-middle first:pl-4 last:pr-4 text-slate-700 ${column.className ?? ""}`}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function PersonCell({ name, detail, avatar = false }) {
  const text = (
    <div className="min-w-0">
      <p className="font-semibold leading-[18px] text-slate-900">{name}</p>
      {detail && <p className="text-xs text-slate-500">{detail}</p>}
    </div>
  );
  if (!avatar) return text;
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={name} />
      {text}
    </div>
  );
}
