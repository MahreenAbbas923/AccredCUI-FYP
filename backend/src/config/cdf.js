export const CDF_KINDS = ["CDF", "CLO_SET"];
export const GENERATION_MODES = { clos: { kind: "CLO_SET", origin: "AI_CLOS" }, revision: { kind: "CDF", origin: "AI_REVISION" }, new_course: { kind: "CDF", origin: "AI_NEW_COURSE" } };
export const OPEN_STATUSES = ["DRAFT", "SUBMITTED", "RETURNED"];
export const EDITABLE_STATUSES = ["DRAFT", "RETURNED"];
export const VERSION_STATUSES = ["DRAFT", "SUBMITTED", "RETURNED", "APPROVED", "SUPERSEDED"];
export const MAX_REFINE_ATTEMPTS = 2;
export const REQUIREMENTS_MAX = 2000;
export const COMMENT_MAX = 2000;

// CAC task types that let a CAC member prepare each kind of document for the task's course.
export const TASK_TYPES_FOR_KIND = { CLO_SET: ["WRITE_CLOS", "MAP_CLOS_TO_PLOS", "REVIEW_CLO_WORDING"], CDF: ["PREPARE_CDF"] };

// Program codes in the institutional CDF dataset that differ from the AccredCUI program codes.
export const AI_PROGRAM_CODES = { BSCYS: "BSCYC" };

// Limits of the editable CDF content.
export const CONTENT_LIMITS = { units: 20, clos: 20, objectives: 15, references: 25, additions: 25, tools: 10, mapping: 15, text: 1500, contents: 6000, title: 200 };
export const BLOOM_DOMAINS = {
  Cognitive: ["Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating"],
  Psychomotor: ["Perception", "Set", "Guided Response", "Imitation", "Mechanism", "Manipulation", "Precision", "Complex Overt Response", "Articulation", "Adaptation", "Naturalization", "Origination"],
  Affective: ["Receiving", "Responding", "Valuing", "Organization", "Characterization"],
};
