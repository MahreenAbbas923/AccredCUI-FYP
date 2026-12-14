"use client";

import { PROVENANCE, formatScore, sourceText } from "../../lib/cdf";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/States";
import { ProvenanceBadge, SectionTitle } from "./CdfParts";

const KIND_LABELS = {
  existing_course: "Existing CDF",
  recommended_topic: "Recommended topic",
  foundational_revision: "Foundational revision",
  prerequisite_unit: "Prerequisite unit",
  reference_evidence: "Reference books",
};

export function ExplanationPanel({ aiResult, report }) {
  const explanation = aiResult?.explanation;
  const provenance = report?.provenance?.items ?? [];
  if (!explanation && !aiResult?.supporting_evidence?.length && provenance.length === 0) {
    return <EmptyState>This document was written manually, so there is no AI evidence to explain.</EmptyState>;
  }
  const evidence = explanation?.retrieved_evidence ?? aiResult?.supporting_evidence ?? [];
  const cited = new Set((aiResult?.supporting_evidence ?? []).map((item) => item.id));
  const included = explanation?.topics?.included ?? [];
  const excluded = explanation?.topics?.excluded ?? aiResult?.excluded_recommendations ?? [];
  const groups = Object.keys(PROVENANCE).map((key) => ({ key, items: provenance.filter((item) => item.classification === key) }));

  return (
    <div className="space-y-2">
      <Alert tone="info">
        How this draft was produced: the AI service retrieved institutional CDF content (keyword and semantic search), ranked candidate topics by relevance, prerequisite compatibility, curriculum coverage and redundancy, sent the
        selected evidence to {aiResult?.provider?.model ?? "the model"}, and validated the result against 39 academic rules. Scores are ranking heuristics, not accuracy or confidence.
        {aiResult?.mock && " This draft came from mock mode (replayed content), not a new Gemini generation."}
      </Alert>

      {aiResult?.request?.query && (
        <p className="text-sm text-slate-700">
          <span className="font-medium">Requirements used:</span> {aiResult.request.query}
        </p>
      )}

      <SectionTitle>Content by source</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        {groups.map((group) => (
          <div key={group.key} className="rounded-md border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <ProvenanceBadge classification={group.key} />
              <span className="text-xs text-slate-500">{group.items.length}</span>
            </div>
            <p className="mb-2 text-xs text-slate-500">{PROVENANCE[group.key].help}</p>
            <ul className="space-y-1 text-sm">
              {group.items.map((item) => (
                <li key={`${item.type}-${item.id}`}>
                  <span className="font-medium">{item.type === "unit" ? `Unit ${item.id}` : item.type === "clo" ? item.id : item.id}</span>
                  {item.evidence_ids?.length > 0 && <span className="text-xs text-slate-500"> · {item.evidence_ids.join(", ")}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {included.length > 0 && (
        <>
          <SectionTitle>Recommended topics and their scores</SectionTitle>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {["Topic", "Type", "Relevance", "Prerequisite compatibility", "Coverage", "Redundancy", "Source"].map((header) => (
                    <th key={header} className="px-3 py-2">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {included.map((topic) => (
                  <tr key={topic.topic} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2 font-medium">{topic.topic}</td>
                    <td className="px-3 py-2">
                      <Badge tone={topic.kind === "foundational_revision" ? "amber" : "blue"}>{KIND_LABELS[topic.kind] ?? topic.kind}</Badge>
                    </td>
                    <td className="px-3 py-2">{formatScore(topic.relevance)}</td>
                    <td className="px-3 py-2">
                      {formatScore(topic.prerequisite_compatibility?.value)}
                      {topic.prerequisite_compatibility?.reason && <p className="text-xs text-slate-500">{topic.prerequisite_compatibility.reason}</p>}
                    </td>
                    <td className="px-3 py-2">
                      {formatScore(topic.coverage?.value)}
                      {topic.coverage?.new_aspects?.length > 0 && <p className="text-xs text-slate-500">new: {topic.coverage.new_aspects.join(", ")}</p>}
                    </td>
                    <td className="px-3 py-2">{formatScore(topic.redundancy?.value)}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{(topic.sources ?? []).map(sourceText).join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {excluded.length > 0 && (
        <>
          <SectionTitle>Topics not included and why</SectionTitle>
          <ul className="space-y-1 text-sm">
            {excluded.map((item, index) => (
              <li key={`${item.topic}-${index}`}>
                <span className="font-medium">{item.topic}</span> – <span className="text-slate-600">{item.reason}</span>
                {item.sources?.[0] && <span className="text-xs text-slate-500"> ({sourceText(item.sources[0])})</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      {(aiResult?.prerequisite_considerations?.length > 0 || explanation?.prerequisites?.length > 0) && (
        <>
          <SectionTitle>Prerequisite considerations</SectionTitle>
          {explanation?.prerequisites?.length > 0 && (
            <p className="text-sm text-slate-700">
              Prerequisites: {explanation.prerequisites.map((item) => `${item.code}${item.in_dataset ? "" : " (no CDF in dataset)"}`).join(", ")}
              {explanation.foundation?.length > 0 && ` · foundation considered: ${explanation.foundation.join(", ")}`}
            </p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {(aiResult?.prerequisite_considerations ?? []).map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </>
      )}

      <SectionTitle>Retrieved institutional evidence</SectionTitle>
      {evidence.length === 0 ? (
        <EmptyState>No evidence recorded.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {evidence.map((item) => (
            <li key={item.id} className="space-y-1 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-brand-accent">{item.id}</span>
                <Badge tone="gray">{KIND_LABELS[item.kind] ?? item.kind}</Badge>
                {cited.has(item.id) && <Badge tone="green">Cited in draft</Badge>}
                <span className="text-xs text-slate-500">{(item.sources ?? []).map(sourceText).join("; ")}</span>
              </div>
              <p className="text-slate-700">{item.text}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
