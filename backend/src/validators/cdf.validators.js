import { AI_PROGRAM_CODES, BLOOM_DOMAINS, COMMENT_MAX, CONTENT_LIMITS, MAX_REFINE_ATTEMPTS, REQUIREMENTS_MAX } from "../config/cdf.js";
import { createHttpError } from "../utils/http-error.js";
import { createFieldReader } from "./field-reader.js";

const CREDIT_PATTERN = /^\s*(\d)\s*\(\s*(\d)\s*,\s*(\d)\s*\)\s*$/;
const COURSE_CODE = /^[A-Z]{2,4}\d{3}[A-Z]?$/;
const VERSION_PATTERN = /^\d{1,2}(\.\d{1,2})?$/;

export function aiProgramCode(code) {
  return AI_PROGRAM_CODES[code] ?? code;
}

export function parseCreditHours(raw) {
  const match = CREDIT_PATTERN.exec(String(raw ?? ""));
  if (!match) return null;
  const [total, theory, lab] = match.slice(1).map(Number);
  return total === theory + lab && total > 0 ? { raw: `${total}(${theory},${lab})`, total, theory, lab } : null;
}


function refineAttempts(body, fields, field = "refineAttempts", min = 0) {
  const value = body?.[field] ?? min;
  return Number.isInteger(value) && value >= min && value <= MAX_REFINE_ATTEMPTS ? value : fields.fail(field, `Use ${min}–${MAX_REFINE_ATTEMPTS} attempts`);
}

// Generation from a CAC task: course and task come from the task itself; the member chooses mode, program and requirements.
export function validateGenerateRequest(body) {
  const fields = createFieldReader(body);
  const mode = fields.oneOf("mode", ["clos", "revision", "new_course"], { label: "Generation mode" });
  const result = {
    mode,
    programId: fields.uuid("programId", { label: "Program" }),
    version: fields.text("version", { label: "CDF version", required: false, max: 10 }) ?? null,
    requirements: fields.text("requirements", { label: mode === "new_course" ? "Desired topics" : "Requirements", required: mode === "new_course", max: REQUIREMENTS_MAX }) ?? "",
    refineAttempts: refineAttempts(body, fields),
    useCache: fields.boolean("useCache", { defaultValue: true }),
  };
  if (result.version && !VERSION_PATTERN.test(result.version)) fields.fail("version", "CDF version must look like 4.0");
  return fields.result(result);
}

export function validateManualCreate(body) {
  const fields = createFieldReader(body);
  const result = {
    startFrom: fields.oneOf("startFrom", ["blank", "institutional"], { label: "Starting point" }),
    programId: fields.uuid("programId", { label: "Program" }),
    version: fields.text("version", { label: "CDF version", required: false, max: 10 }) ?? null,
  };
  if (result.version && !VERSION_PATTERN.test(result.version)) fields.fail("version", "CDF version must look like 4.0");
  return fields.result(result);
}

// ---- content -------------------------------------------------------------------------------------------------------------

function text(value, max, path, errors, { required = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) errors.push(`${path} is required`);
    return required ? "" : null;
  }
  if (typeof value !== "string") {
    errors.push(`${path} must be text`);
    return "";
  }
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length > max) errors.push(`${path} must be at most ${max} characters`);
  return clean.slice(0, max);
}

function list(value, max, path, errors) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${path} must be a list`);
    return [];
  }
  if (value.length > max) errors.push(`${path} can have at most ${max} items`);
  return value.slice(0, max);
}

function integers(value, max, path, errors, { min = 1, upper = 99 } = {}) {
  return list(value, max, path, errors).filter((item) => {
    const ok = Number.isInteger(item) && item >= min && item <= upper;
    if (!ok) errors.push(`${path} must contain whole numbers between ${min} and ${upper}`);
    return ok;
  });
}

const STATUSES = ["retained", "revised", "added"];
const EVIDENCE_ID = /^E\d{1,3}$/;

function evidenceIds(value, path, errors) {
  return list(value, 20, path, errors).filter((item) => typeof item === "string" && EVIDENCE_ID.test(item));
}

function unit(item, index, errors) {
  const path = `Unit ${index + 1}`;
  const hours = item?.teaching_hours === "" || item?.teaching_hours === null || item?.teaching_hours === undefined ? null : Number(item.teaching_hours);
  if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 60)) errors.push(`${path} teaching hours must be between 0 and 60`);
  return {
    unit: index + 1,
    topics: text(item?.topics, CONTENT_LIMITS.text, `${path} topics`, errors, { required: true }),
    teaching_hours: hours,
    status: STATUSES.includes(item?.status) ? item.status : "added",
    change_note: text(item?.change_note, 300, `${path} change note`, errors),
    evidence_ids: evidenceIds(item?.evidence_ids, `${path} evidence`, errors),
    ...(item?.faculty_edited ? { faculty_edited: true } : {}),
  };
}

function clo(item, index, errors) {
  const path = `CLO-${index + 1}`;
  const domain = Object.hasOwn(BLOOM_DOMAINS, item?.bloom_domain) ? item.bloom_domain : null;
  if (!domain) errors.push(`${path} needs a Bloom domain (Cognitive, Psychomotor or Affective)`);
  const level = domain && BLOOM_DOMAINS[domain].includes(item?.bloom_level) ? item.bloom_level : null;
  if (domain && !level) errors.push(`${path} needs a ${domain} Bloom level`);
  return {
    clo_id: `CLO-${index + 1}`,
    clo_type: item?.clo_type === "lab" ? "lab" : "theory",
    statement: text(item?.statement, CONTENT_LIMITS.text, `${path} statement`, errors, { required: true }),
    bloom_domain: domain ?? "Cognitive",
    bloom_level: level ?? "Understanding",
    units: integers(item?.units, CONTENT_LIMITS.units, `${path} units`, errors),
    mapping: integers(item?.mapping, CONTENT_LIMITS.mapping, `${path} GA/SO mapping`, errors, { upper: 30 }),
    status: STATUSES.includes(item?.status) ? item.status : "added",
    evidence_ids: evidenceIds(item?.evidence_ids, `${path} evidence`, errors),
    ...(item?.faculty_edited ? { faculty_edited: true } : {}),
  };
}

// Validates and cleans edited CDF content. Fixed course facts (code, program, version) are restored by the service, not taken from here.
export function validateContentUpdate(body) {
  const errors = [];
  const fields = createFieldReader(body);
  const versionId = fields.uuid("versionId", { label: "Version" });
  const baseHash = fields.text("baseHash", { label: "Base content", required: false, max: 64 }) ?? null;
  const input = body?.content;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { content: "Content is required" } });
  }
  const info = input.course_information ?? {};
  const unitKey = Array.isArray(input.units_used_for_mapping) ? "units_used_for_mapping" : "units";
  const content = {
    course_information: {
      title: text(info.title, CONTENT_LIMITS.title, "Course title", errors, { required: true }),
      credit_hours: info.credit_hours?.raw ? parseCreditHours(info.credit_hours.raw) : null,
      prerequisites: list(info.prerequisites, 10, "Prerequisites", errors)
        .map((item) => ({ code: String(item?.code ?? "").toUpperCase().replace(/\s+/g, ""), title: text(item?.title, 200, "Prerequisite title", errors), in_dataset: Boolean(item?.in_dataset) }))
        .filter((item) => COURSE_CODE.test(item.code)),
    },
    clos: list(input.clos, CONTENT_LIMITS.clos, "CLOs", errors).map((item, index) => clo(item, index, errors)),
    assessment: list(input.assessment, CONTENT_LIMITS.clos, "Assessment", errors).map((item) => ({
      clo_id: text(item?.clo_id, 10, "Assessment CLO", errors, { required: true }),
      tools: list(item?.tools, CONTENT_LIMITS.tools, "Assessment tools", errors).map((tool) => text(tool, 100, "Assessment tool", errors)).filter(Boolean),
    })),
    proposed_additions: list(input.proposed_additions, CONTENT_LIMITS.additions, "Proposed additions", errors).map((item) => ({
      topic: text(item?.topic, 300, "Proposed addition", errors, { required: true }),
      justification: text(item?.justification, CONTENT_LIMITS.text, "Justification", errors) ?? "",
      evidence_ids: evidenceIds(item?.evidence_ids, "Proposed addition evidence", errors),
      ...(item?.faculty_edited ? { faculty_edited: true } : {}),
    })),
    [unitKey]: list(input[unitKey], CONTENT_LIMITS.units, "Units", errors).map((item, index) => unit(item, index, errors)),
  };
  if (unitKey === "units") {
    content.objectives = list(input.objectives, CONTENT_LIMITS.objectives, "Objectives", errors).map((item) => text(item, CONTENT_LIMITS.text, "Objective", errors)).filter(Boolean);
    content.contents = text(input.contents, CONTENT_LIMITS.contents, "Course contents", errors) ?? "";
    content.references = list(input.references, CONTENT_LIMITS.references, "References", errors)
      .map((item) => ({
        citation: text(item?.citation, 500, "Reference", errors, { required: true }),
        kind: item?.kind === "reference" ? "reference" : "textbook",
        ...(typeof item?.evidence_id === "string" && EVIDENCE_ID.test(item.evidence_id) ? { evidence_id: item.evidence_id } : {}),
      }))
      .filter((item) => item.citation);
  }
  if (errors.length > 0) {
    throw createHttpError(400, "Please correct the CDF content", { fields: { content: errors.slice(0, 20).join("; ") }, problems: errors.slice(0, 50) });
  }
  return fields.result({ versionId, baseHash, content });
}

export function validateComment(body, { required = true } = {}) {
  const fields = createFieldReader(body);
  return fields.result({ comment: fields.text("comment", { label: "Comment", required, max: COMMENT_MAX }) ?? null });
}

export function validateApproval(body) {
  const fields = createFieldReader(body);
  return fields.result({
    comment: fields.text("comment", { label: "Comment", required: false, max: COMMENT_MAX }) ?? null,
    acknowledgeWarnings: fields.boolean("acknowledgeWarnings"),
  });
}

export function validateRefine(body) {
  const fields = createFieldReader(body);
  return fields.result({
    versionId: fields.uuid("versionId", { label: "Version" }),
    attempts: refineAttempts(body, fields, "attempts", 1),
    requirements: fields.text("requirements", { label: "Requirements", required: false, max: REQUIREMENTS_MAX }) ?? null,
  });
}

export function validateTopicPreview(body) {
  const fields = createFieldReader(body);
  return fields.result({
    mode: fields.oneOf("mode", ["clos", "revision", "new_course"], { label: "Generation mode" }),
    programId: fields.uuid("programId", { label: "Program" }),
    version: fields.text("version", { label: "CDF version", required: false, max: 10 }) ?? null,
    query: fields.text("query", { label: "Topics or requirements", max: 1000 }),
  });
}
