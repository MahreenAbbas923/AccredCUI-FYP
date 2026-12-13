export function DataTable({ columns, rows, rowKey = "id", emptyMessage = "No records found.", loading = false }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            {columns.map((column) => (
              <th key={column.key} className={`px-5 py-2.5 ${column.className ?? ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={loading ? "opacity-50" : ""}>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-5 py-10 text-center text-slate-500">
                {loading ? "Loading…" : emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row[rowKey]} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                {columns.map((column) => (
                  <td key={column.key} className={`px-5 py-3 align-middle text-slate-700 ${column.className ?? ""}`}>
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

export function PersonCell({ name, detail }) {
  return (
    <div>
      <p className="font-semibold text-slate-900">{name}</p>
      {detail && <p className="text-xs text-slate-500">{detail}</p>}
    </div>
  );
}
