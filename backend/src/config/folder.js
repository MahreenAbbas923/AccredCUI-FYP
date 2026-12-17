export const DOCUMENT_TYPES = ["CDF", "CLO_DOCUMENT", "COURSE_OUTLINE"];
export const DOCUMENT_LABELS = { CDF: "Course Description File (CDF)", CLO_DOCUMENT: "CLO document", COURSE_OUTLINE: "Course outline" };

export const ASSESSMENT_SLOTS = [
  ...[1, 2, 3, 4].map((sequenceNumber) => ({ assessmentType: "QUIZ", sequenceNumber, label: `Quiz ${sequenceNumber}` })),
  ...[1, 2, 3, 4].map((sequenceNumber) => ({ assessmentType: "ASSIGNMENT", sequenceNumber, label: `Assignment ${sequenceNumber}` })),
  { assessmentType: "MIDTERM", sequenceNumber: 1, label: "Midterm examination" },
  { assessmentType: "FINAL", sequenceNumber: 1, label: "Final examination" },
];
export const SAMPLE_LEVELS = ["BEST", "AVERAGE", "WORST"];
export const SAMPLE_LABELS = { BEST: "best", AVERAGE: "average", WORST: "worst" };
// Course documents (CDF, CLO document, outline) are no longer uploaded by the faculty member, so the folder
// is complete once every assessment paper and its best, average and worst samples are uploaded (40 items).
export const REQUIRED_DOCUMENT_TYPES = [];
export const REQUIRED_ITEMS = REQUIRED_DOCUMENT_TYPES.length + ASSESSMENT_SLOTS.length * (1 + SAMPLE_LEVELS.length);

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_FILE_TYPES = { "application/pdf": "PDF", "image/png": "PNG", "image/jpeg": "JPEG" };
export const SIGNED_URL_SECONDS = 300;
export const EDITABLE_FOLDER_STATUSES = ["DRAFT", "RETURNED"];
export const EVIDENCE_REQUEST_INTERVAL_HOURS = 48;
export const FOLDER_REMINDER_WINDOW_DAYS = 3;
export const FOLDER_REMINDER_INTERVAL_HOURS = 48;
export const FOLDER_REMINDER_SCAN_MINUTES = 60;
