"use client";

import { listText } from "../../lib/cdf";
import { EmptyState } from "../ui/States";
import { ItemStatusBadge, SectionTitle } from "./CdfParts";

const ROW_TONES = { added: "bg-blue-50/60", removed: "bg-red-50/60", modified: "bg-amber-50/60", retained: "" };

function Summary({ counts }) {
  return (
    <span className="text-xs text-slate-500">
      {Object.entries(counts ?? {})
        .map(([change, count]) => `${count} ${change}`)
        .join(" · ") || "no items"}
    </span>
  );
}

function Side({ children, empty }) {
  return <td className="w-1/2 px-3 py-2 align-top text-sm">{empty ? <span className="text-slate-400">—</span> : children}</td>;
}

export function ComparisonView({ comparison, originalLabel }) {
  if (!comparison) return <EmptyState>There is no original CDF to compare with. Comparison is available for revisions of existing CDFs and new revisions of approved documents.</EmptyState>;
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">
        Left: {originalLabel}. Right: this version. Teaching hours {comparison.hours.before} → {comparison.hours.after}.
        {comparison.objectivesChanged && " Objectives changed."}
        {comparison.contentsChanged && " Course contents changed."}
        {comparison.referencesChanged && " References changed."}
      </p>
      <SectionTitle actions={<Summary counts={comparison.summary.units} />}>Units</SectionTitle>
      <CompareTable
        rows={comparison.units}
        render={(item) => (
          <>
            <p>{item.topics}</p>
            <p className="text-xs text-slate-500">{item.teaching_hours ?? "—"} hours</p>
          </>
        )}
        label={(row) => `Unit ${row.key}`}
      />
      <SectionTitle actions={<Summary counts={comparison.summary.clos} />}>CLOs</SectionTitle>
      <CompareTable
        rows={comparison.clos}
        render={(item) => (
          <>
            <p>{item.statement}</p>
            <p className="text-xs text-slate-500">
              {item.clo_type} · {item.bloom_domain} / {item.bloom_level} · units {listText(item.units)} · GA/SO {listText(item.mapping)}
            </p>
          </>
        )}
        label={(row) => row.key}
      />
    </div>
  );
}

function CompareTable({ rows, render, label }) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="min-w-full">
        <thead>
          <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-3 py-2">Item</th>
            <th className="px-3 py-2">Original</th>
            <th className="px-3 py-2">Revised</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={`border-t border-slate-100 ${ROW_TONES[row.change]}`}>
              <td className="whitespace-nowrap px-3 py-2 align-top text-sm">
                <p className="font-medium">{label(row)}</p>
                <ItemStatusBadge status={row.change} />
              </td>
              <Side empty={!row.before}>{row.before && render(row.before)}</Side>
              <Side empty={!row.after}>{row.after && render(row.after)}</Side>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
