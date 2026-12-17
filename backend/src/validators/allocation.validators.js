import { SEMESTER_TERMS } from "../config/allocation.js";
import { createHttpError } from "../utils/http-error.js";
import { createFieldReader } from "./field-reader.js";

const SECTION_CODE = /^[A-Z0-9]{1,10}$/;

function invalid(fields) {
  return createHttpError(400, "Please correct the highlighted fields", { fields });
}

export function validateSemester(body, { partial = false } = {}) {
  const fields = createFieldReader(body);
  const optional = (field, read) => (!partial || fields.has(field) ? read() : undefined);
  const value = fields.result({
    term: partial ? undefined : fields.oneOf("term", SEMESTER_TERMS, { label: "Term" }),
    year: partial ? undefined : Number(body?.year),
    startDate: optional("startDate", () => fields.date("startDate", { label: "Start date" })),
    endDate: optional("endDate", () => fields.date("endDate", { label: "End date" })),
    cdfDeadline: optional("cdfDeadline", () => fields.date("cdfDeadline", { label: "CDF deadline", required: false }) ?? null),
    folderDeadline: optional("folderDeadline", () => fields.date("folderDeadline", { label: "Folder deadline", required: false }) ?? null),
  });
  if (!partial && (!Number.isInteger(value.year) || value.year < 2000 || value.year > 2100)) {
    throw invalid({ year: "Year must be between 2000 and 2100" });
  }
  return value;
}

export function validateSectionCreate(body) {
  const fields = createFieldReader(body);
  const rawCodes = Array.isArray(body?.sectionCodes) ? body.sectionCodes : String(body?.sectionCodes ?? "").split(",");
  const sectionCodes = [...new Set(rawCodes.map((code) => String(code).trim().toUpperCase()).filter(Boolean))];
  if (sectionCodes.length === 0 || sectionCodes.length > 10 || sectionCodes.some((code) => !SECTION_CODE.test(code))) {
    fields.fail("sectionCodes", "Enter 1–10 section codes such as 5A, 5B (letters and digits only)");
  }
  return fields.result({
    semesterId: fields.uuid("semesterId", { label: "Semester" }),
    programId: fields.uuid("programId", { label: "Program" }),
    courseId: fields.uuid("courseId", { label: "Course" }),
    sectionCodes,
  });
}

export function validateAllocation(body) {
  const fields = createFieldReader(body);
  return fields.result({ facultyMemberId: fields.uuid("facultyMemberId", { label: "Faculty member" }) });
}

export function validateFocalAssignment(body) {
  const fields = createFieldReader(body);
  return fields.result({
    courseId: fields.uuid("courseId", { label: "Course" }),
    semesterId: fields.uuid("semesterId", { label: "Semester" }),
    focalPersonId: fields.uuid("focalPersonId", { label: "Focal person" }),
  });
}

export function validateCourseAllocationTarget(input) {
  const fields = createFieldReader(input);
  return fields.result({
    programId: fields.uuid("programId", { label: "Program" }),
    courseId: fields.uuid("courseId", { label: "Course" }),
    semesterId: fields.uuid("semesterId", { label: "Semester", required: false }) ?? undefined,
    sectionCode: readSectionCode(input?.sectionCode),
  });
}

function readSectionCode(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const code = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(code)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { sectionCode: "Use letters or digits only, e.g. A or 2B" } });
  }
  return code;
}
