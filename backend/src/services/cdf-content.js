// Pure helpers for CLO/CDF content: hashing, conversion from AI and institutional results, faculty-edit tracking and comparison.
// Content uses the same field names as the AI service (snake_case) so drafts can be validated without conversion.
import { createHash } from "node:crypto";

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hashContent(content) {
  return createHash("sha256").update(stableStringify(content)).digest("hex");
}

const AI_RESULT_KEYS = [
  "mode", "clo_only", "course_code", "request", "candidate_topics", "supporting_evidence", "retained_content", "excluded_recommendations",
  "prerequisite_considerations", "warnings", "unresolved", "needs_faculty_confirmation", "validation", "provider", "usage", "latency_ms", "cached",
  "generated_at", "refinement", "explanation", "mock",
];

// Splits an AI service result into the editable content and the read-only AI record (evidence, explanation, provider, usage).
export function splitAiResult(result, original = null) {
  const content = { ...result.generated_cdf, proposed_additions: result.proposed_additions ?? [] };
  const aiResult = Object.fromEntries(AI_RESULT_KEYS.filter((key) => result[key] !== undefined).map((key) => [key, result[key]]));
  aiResult.generated = content;
  if (original) aiResult.original = original;
  return { content, aiResult, validationReport: result.academic_validation ?? null };
}

// Institutional CDF (from the AI service /cdfs endpoints) as editable content; everything is marked retained.
export function contentFromInstitutional(cdf, { program, kind }) {
  const content = {
    ...cdf,
    course_information: { ...cdf.course_information, program },
    units: (cdf.units ?? []).map(({ page, ...unit }) => ({ ...unit, status: "retained", change_note: null, evidence_ids: [] })),
    clos: (cdf.clos ?? []).map(({ page, ...clo }) => ({ ...clo, status: "retained", evidence_ids: [] })),
    proposed_additions: [],
  };
  if (kind === "CLO_SET") {
    const { objectives, contents, references, units, ...rest } = content;
    return { ...rest, units_used_for_mapping: units };
  }
  return content;
}

export function blankContent({ code, title, program, creditHours, prerequisites = [], kind }) {
  const base = {
    course_information: { code: code ?? "TO BE ASSIGNED", code_status: code ? "existing" : "to be assigned by the department", title, program,
      based_on_cdf_version: null, credit_hours: creditHours, prerequisites, mapping_type: "GA", total_contact_hours: 0, target_contact_hours: creditHours?.theory ? creditHours.theory * 15 : null },
    clos: [],
    assessment: [],
    proposed_additions: [],
  };
  return kind === "CLO_SET" ? { ...base, units_used_for_mapping: [] } : { ...base, objectives: [], contents: "", units: [], references: [] };
}

function withoutFlag(item) {
  const { faculty_edited: _flag, ...rest } = item ?? {};
  return rest;
}

function markItems(items = [], generated = [], keyOf) {
  const byKey = new Map(generated.map((item) => [keyOf(item), item]));
  return items.map((item) => {
    const original = byKey.get(keyOf(item));
    const edited = !original || stableStringify(withoutFlag(item)) !== stableStringify(withoutFlag(original));
    return edited ? { ...item, faculty_edited: true } : withoutFlag(item);
  });
}

// Marks units, CLOs and proposed additions that differ from what the AI generated (or that are new) as faculty-edited, so
// validation labels them faculty-authored rather than AI proposals.
export function markFacultyEdits(content, generated) {
  if (!generated) return content;
  const unitKey = content.units_used_for_mapping ? "units_used_for_mapping" : "units";
  return {
    ...content,
    [unitKey]: markItems(content[unitKey], generated[unitKey], (item) => String(item.unit)),
    clos: markItems(content.clos, generated.clos, (item) => item.clo_id),
    proposed_additions: markItems(content.proposed_additions, generated.proposed_additions, (item) => item.topic),
  };
}

export function totalHours(content) {
  return (content.units ?? []).reduce((sum, unit) => sum + (Number(unit.teaching_hours) || 0), 0);
}

// Draft in the shape the AI service validates. Manual documents are validated as faculty-authored.
export function validationDraft(document, version) {
  const content = version.content;
  const ai = version.aiResult ?? {};
  const { proposed_additions: additions = [], ...cdf } = content;
  const kind = document.kind;
  const mode = ai.mode ?? (document.basedOnCdfVersion && document.courseId ? "revision" : "new_course");
  return {
    origin: document.origin === "MANUAL" ? "manual" : "ai",
    mode,
    clo_only: kind === "CLO_SET",
    status: "DRAFT - requires academic review",
    generated_cdf: { ...cdf, course_information: { ...cdf.course_information, total_contact_hours: kind === "CLO_SET" ? cdf.course_information?.total_contact_hours : totalHours(content) } },
    proposed_additions: additions,
    supporting_evidence: ai.supporting_evidence ?? [],
    excluded_recommendations: ai.excluded_recommendations ?? [],
    candidate_topics: ai.candidate_topics ?? null,
    prerequisite_considerations: ai.prerequisite_considerations ?? [],
    request: ai.request ?? null,
  };
}

function itemChange(before, after, fields) {
  if (!before) return "added";
  if (!after) return "removed";
  return fields.some((field) => stableStringify(before[field]) !== stableStringify(after[field])) ? "modified" : "retained";
}

// Item-by-item comparison of an original (institutional or previously approved) CDF with a revision.
export function compareContent(original, revised) {
  if (!original || !revised) return null;
  const unitKey = revised.units_used_for_mapping ? "units_used_for_mapping" : "units";
  const pair = (before = [], after = [], keyOf) => {
    const keys = [...new Set([...before.map(keyOf), ...after.map(keyOf)])];
    const left = new Map(before.map((item) => [keyOf(item), item]));
    const right = new Map(after.map((item) => [keyOf(item), item]));
    return keys.map((key) => ({ key, before: left.get(key) ?? null, after: right.get(key) ?? null }));
  };
  const units = pair(original[unitKey] ?? original.units, revised[unitKey], (item) => String(item.unit)).map((row) => ({
    ...row,
    change: itemChange(row.before, row.after, ["topics", "teaching_hours"]),
  }));
  const clos = pair(original.clos, revised.clos, (item) => item.clo_id).map((row) => ({
    ...row,
    change: itemChange(row.before, row.after, ["statement", "clo_type", "bloom_domain", "bloom_level", "units", "mapping"]),
  }));
  const count = (rows) => rows.reduce((totals, row) => ({ ...totals, [row.change]: (totals[row.change] ?? 0) + 1 }), {});
  const textChanged = (field) => stableStringify(original[field] ?? null) !== stableStringify(revised[field] ?? null);
  return {
    units,
    clos,
    summary: { units: count(units), clos: count(clos) },
    objectivesChanged: textChanged("objectives"),
    contentsChanged: textChanged("contents"),
    referencesChanged: textChanged("references"),
    hours: { before: (original[unitKey] ?? original.units ?? []).reduce((s, u) => s + (Number(u.teaching_hours) || 0), 0), after: totalHours({ units: revised[unitKey] }) },
  };
}
