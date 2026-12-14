export const KIND_LABELS = { CDF: "CDF", CLO_SET: "CLO set" };
export const ORIGIN_LABELS = { AI_CLOS: "AI · CLOs", AI_REVISION: "AI · CDF revision", AI_NEW_COURSE: "AI · new course", MANUAL: "Manual" };
export const SOURCE_LABELS = { AI_GENERATED: "AI generated", AI_REFINED: "AI refined", MANUAL: "Manual", NEW_REVISION: "New revision" };
export const STATUS_LABELS = { DRAFT: "Draft", SUBMITTED: "Submitted for review", RETURNED: "Returned for correction", APPROVED: "Approved", SUPERSEDED: "Superseded" };
export const STATUS_TONES = { DRAFT: "gray", SUBMITTED: "blue", RETURNED: "amber", APPROVED: "green", SUPERSEDED: "gray" };
export const ITEM_STATUS_TONES = { retained: "gray", revised: "amber", added: "blue", modified: "amber", removed: "red" };
export const SEVERITY_TONES = { Error: "red", Warning: "amber", Information: "blue" };
export const PROVENANCE = {
  institutional_evidence: { label: "Institutional evidence", tone: "green", help: "Supported by existing institutional CDF content." },
  ai_proposal_partially_supported: { label: "Partially supported AI proposal", tone: "amber", help: "Related institutional evidence exists, but it supports the item only in part." },
  ai_proposal_requires_verification: { label: "New AI proposal – verify", tone: "red", help: "Proposed by the AI without supporting institutional evidence. Faculty must verify it." },
  faculty_authored: { label: "Faculty authored", tone: "blue", help: "Written or changed by faculty." },
};

export const GENERATION_MODES = {
  clos: { label: "Generate or revise CLOs", help: "CLOs with Bloom levels, unit and GA/SO mappings and assessment, based on the course's institutional CDF." },
  revision: { label: "Revise the existing CDF", help: "Modernises the institutional CDF of this course while keeping its existing units and CLOs." },
  new_course: { label: "Generate a CDF (no institutional CDF)", help: "Drafts a complete CDF from institutional evidence of related courses, the prerequisites and your topics." },
};

export const BLOOM_DOMAINS = {
  Cognitive: ["Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating"],
  Psychomotor: ["Perception", "Set", "Guided Response", "Imitation", "Mechanism", "Manipulation", "Precision", "Complex Overt Response", "Articulation", "Adaptation", "Naturalization", "Origination"],
  Affective: ["Receiving", "Responding", "Valuing", "Organization", "Characterization"],
};

export const AI_ERROR_HINTS = {
  QUOTA_EXHAUSTED: "The Gemini free-tier quota is used up. You can still edit and validate drafts manually; try AI generation again after the quota resets.",
  RATE_LIMITED: "Gemini is limiting requests. Wait a minute before trying again.",
  PROVIDER_UNAVAILABLE: "Gemini is temporarily unavailable. Nothing was saved; try again in a few minutes.",
  PROVIDER_TIMEOUT: "Gemini did not answer in time. Nothing was saved; try again later.",
  AI_SERVICE_UNAVAILABLE: "The AccredCUI AI service is not running. Start it (see the README) or create the draft manually.",
  AI_SERVICE_NOT_CONFIGURED: "The AI service is not configured on the server. You can still create drafts manually.",
  DUPLICATE_REQUEST: "This request is already running. Please wait for it to finish.",
  BUSY: "Another AI generation is running. Try again when it finishes.",
  MOCK_UNAVAILABLE: "Mock mode is on and has no saved draft for this request.",
};

export function aiErrorMessage(error) {
  const hint = AI_ERROR_HINTS[error?.code];
  const retry = error?.retryAfterSeconds ? ` Retry in about ${Math.ceil(error.retryAfterSeconds)} seconds.` : "";
  return hint ? `${hint}${retry}` : (error?.message ?? "Something went wrong.");
}

export function unitKey(content) {
  return Array.isArray(content?.units_used_for_mapping) ? "units_used_for_mapping" : "units";
}

export function listText(values) {
  return Array.isArray(values) && values.length ? values.join(", ") : "—";
}

export function parseNumbers(text) {
  return [...new Set(String(text ?? "").split(/[^0-9]+/).filter(Boolean).map(Number).filter((value) => Number.isInteger(value) && value > 0))];
}

export function parseList(text) {
  return String(text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function sourceText(source) {
  if (!source) return "";
  const pages = source.pages?.length ? `p. ${source.pages.join(", ")}` : "page not recorded";
  return `${source.course_code ?? "?"} CDF v${source.cdf_version ?? "?"}, ${pages}`;
}

export function formatScore(value) {
  return typeof value === "number" ? value.toFixed(2) : "—";
}
