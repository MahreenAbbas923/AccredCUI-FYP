"use client";

import { formatScore, sourceText } from "../../lib/cdf";
import { Badge } from "../ui/Badge";

function Row({ entry, tone, label }) {
  const b = entry.breakdown ?? {};
  return (
    <tr className="border-t border-slate-100 align-top">
      <td className="px-3 py-2">
        <p className="font-medium text-slate-900">{entry.topic}</p>
        <p className="text-xs text-slate-500">{(entry.sources ?? []).map(sourceText).join("; ")}</p>
      </td>
      <td className="px-3 py-2">
        <Badge tone={tone}>{label}</Badge>
      </td>
      <td className="px-3 py-2">{formatScore(entry.score)}</td>
      <td className="px-3 py-2">{formatScore(b.relevance?.value)}</td>
      <td className="px-3 py-2">
        {formatScore(b.prerequisite_compatibility?.value)}
        {b.prerequisite_compatibility?.reason && <p className="text-[11px] text-slate-500">{b.prerequisite_compatibility.reason}</p>}
      </td>
      <td className="px-3 py-2">{formatScore(b.curriculum_coverage?.value)}</td>
      <td className="px-3 py-2">{formatScore(b.redundancy?.value)}</td>
      <td className="px-3 py-2 text-xs text-slate-600">{entry.reason ?? ""}</td>
    </tr>
  );
}

export function TopicPreview({ result }) {
  const recommended = result.recommended_additions ?? result.selected ?? [];
  const rows = [
    ...recommended.map((entry) => ({ entry, tone: "blue", label: "Recommended" })),
    ...(result.foundational_revision ?? []).map((entry) => ({ entry, tone: "amber", label: "Foundational revision" })),
    ...(result.not_selected ?? []).slice(0, 8).map((entry) => ({ entry, tone: "gray", label: "Not selected" })),
  ];
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Score = weighted relevance + prerequisite compatibility + coverage − redundancy. These are ranking heuristics for choosing evidence, not accuracy or confidence.
        {result.existing_core?.length ? ` The course's ${result.existing_core.length} existing topics are kept as its core.` : ""}
      </p>
      {(result.warnings ?? []).map((warning) => (
        <p key={warning} className="text-xs text-amber-700">
          {warning}
        </p>
      ))}
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              {["Topic and source", "Decision", "Score", "Relevance", "Prereq. compatibility", "Coverage", "Redundancy", "Reason"].map((header) => (
                <th key={header} className="px-3 py-2">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ entry, tone, label }) => (
              <Row key={`${label}-${entry.key ?? entry.topic}`} entry={entry} tone={tone} label={label} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
