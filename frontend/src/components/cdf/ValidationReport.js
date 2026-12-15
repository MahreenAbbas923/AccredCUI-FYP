"use client";

import { useState } from "react";
import { SEVERITY_TONES } from "../../lib/cdf";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { StatGrid } from "../ui/Card";
import { EmptyState } from "../ui/States";
import { Tabs } from "./CdfParts";

const STATUS_TEXT = { errors_found: "Errors found", warnings_found: "Warnings found", no_issues_found: "No issues found" };
const OUTCOME_TONES = { passed: "green", failed: "red", warning: "amber", information: "blue" };

function targetText(target) {
  if (!target) return "";
  const id = Array.isArray(target.id) ? target.id.join(", ") : target.id;
  const labels = { unit: "Unit", units: "Units", clo: "", clos: "CLOs", requirement: "Requested topic", evidence: "Evidence", reference: "Reference", objective: "Objective", course: "Course", prerequisite: "Prerequisite", prerequisites: "Prerequisites", assessment: "Assessment", addition: "Addition" };
  return `${labels[target.type] ?? target.type} ${id ?? ""}`.trim();
}

export function ValidationReport({ report, fresh, canValidate, validating, onValidate }) {
  const [filter, setFilter] = useState("issues");
  if (!report) {
    return (
      <div className="space-y-3">
        <EmptyState>This version has not been validated yet.</EmptyState>
        {canValidate && (
          <div className="text-center">
            <Button onClick={onValidate} loading={validating} icon="check">
              Validate now
            </Button>
          </div>
        )}
      </div>
    );
  }
  const counts = report.counts;
  const issues = report.issues ?? [];
  const shown = filter === "issues" ? issues : filter === "checks" ? [] : issues.filter((issue) => issue.severity === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={report.status === "errors_found" ? "red" : report.status === "warnings_found" ? "amber" : "green"}>{STATUS_TEXT[report.status] ?? report.status}</Badge>
          <Badge tone="gray">Academically approved: no</Badge>
          <span className="text-xs text-slate-500">Similarity: {report.similarity_source ?? report.similarity_method}</span>
        </div>
        {canValidate && (
          <Button size="sm" variant="secondary" icon="check" onClick={onValidate} loading={validating}>
            Revalidate (no AI quota)
          </Button>
        )}
      </div>
      {!fresh && <Alert tone="warning">The draft changed after this report was produced. Revalidate before submitting.</Alert>}
      <StatGrid
        cards={[
          { label: "Checks passed", value: `${counts.passed} / ${counts.checks_run}` },
          { label: "Errors", value: counts.errors, hint: `${counts.failed} failed check(s)` },
          { label: "Warnings", value: counts.warning_issues, hint: `${counts.warnings} check(s) with warnings` },
          { label: "Faculty confirmation", value: counts.faculty_confirmation_required, hint: "items that faculty must confirm" },
        ]}
      />
      <p className="text-xs text-slate-500">
        {report.note} Deterministic checks test facts in the draft; heuristic checks use verb lists or similarity estimates and can be wrong. Similarity values are estimates, not academic accuracy.
      </p>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <Tabs
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: "issues", label: "All issues", count: issues.length },
            { value: "Error", label: "Errors", count: counts.errors },
            { value: "Warning", label: "Warnings", count: counts.warning_issues },
            { value: "Information", label: "Recommendations", count: counts.information_issues },
            { value: "checks", label: "All checks", count: report.checks?.length },
          ]}
        />
        {filter === "checks" ? (
          <ul className="divide-y divide-slate-100">
            {(report.checks ?? []).map((check) => (
              <li key={check.rule_id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                <span className="w-16 font-mono text-xs text-slate-500">{check.rule_id}</span>
                <span className="flex-1 text-slate-800">{check.description}</span>
                <Badge tone="gray">{check.kind}</Badge>
                <Badge tone={OUTCOME_TONES[check.outcome]}>{check.outcome}</Badge>
              </li>
            ))}
          </ul>
        ) : shown.length === 0 ? (
          <EmptyState>No issues in this group.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((issue, index) => (
              <li key={`${issue.rule_id}-${index}`} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONES[issue.severity]}>{issue.severity}</Badge>
                  <span className="font-mono text-xs text-slate-500">{issue.rule_id}</span>
                  <span className="font-medium text-slate-900">{targetText(issue.target)}</span>
                  <Badge tone="gray">{issue.kind}</Badge>
                  {issue.faculty_confirmation_required && <Badge tone="amber">Faculty confirmation required</Badge>}
                </div>
                <p className="text-slate-800">{issue.message}</p>
                <p className="text-slate-600">
                  <span className="font-medium">Suggested correction:</span> {issue.suggestion}
                </p>
                {issue.heuristic_score && (
                  <p className="text-xs text-slate-500">
                    Heuristic similarity estimate {issue.heuristic_score.value} ({issue.heuristic_score.method}) – not a measure of academic accuracy.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
