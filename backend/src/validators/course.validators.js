import { createHttpError } from "../utils/http-error.js";
import { createFieldReader } from "./field-reader.js";

function readCreditHours(fields, body, field, label) {
  const value = Number(body?.[field]);
  if (!Number.isInteger(value) || value < 0 || value > 6) {
    fields.fail(field, `${label} must be a whole number from 0 to 6`);
    return undefined;
  }
  return value;
}

function readPrograms(body) {
  const programs = body?.programs ?? (body?.programIds ?? []).map((programId) => ({ programId }));
  const isSemesterNumber = (value) => value === undefined || value === null || value === "" || (Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 8);
  if (!Array.isArray(programs) || !programs.every((program) => typeof program?.programId === "string" && isSemesterNumber(program.semesterNumber))) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { programIds: "Programs are invalid; semester numbers must be 1–8" } });
  }
  const unique = new Map(programs.map((program) => [program.programId, program.semesterNumber ? Number(program.semesterNumber) : null]));
  return [...unique.entries()].map(([programId, semesterNumber]) => ({ programId, semesterNumber }));
}

function readCourseFields(fields, body) {
  const theoryCreditHours = readCreditHours(fields, body, "theoryCreditHours", "Theory credit hours");
  const labCreditHours = readCreditHours(fields, body, "labCreditHours", "Lab credit hours");
  if (theoryCreditHours !== undefined && labCreditHours !== undefined && theoryCreditHours + labCreditHours === 0) {
    fields.fail("theoryCreditHours", "A course needs at least one credit hour");
  }
  return {
    title: fields.text("title", { label: "Course title", max: 200 }),
    theoryCreditHours,
    labCreditHours,
    programs: readPrograms(body),
  };
}

export function validateCourseCreate(body) {
  const fields = createFieldReader(body);
  const code = fields.text("code", { label: "Course code", max: 20 })?.toUpperCase().replace(/\s+/g, "");
  if (code && !/^[A-Z]{2,5}-?\d{3,4}[A-Z]?$/.test(code)) {
    fields.fail("code", "Use a code like CSC101 or SE-301");
  }
  return fields.result({
    code,
    departmentId: fields.uuid("departmentId", { label: "Department" }),
    ...readCourseFields(fields, body),
  });
}

export function validateCourseUpdate(body) {
  const fields = createFieldReader(body);
  return fields.result({ ...readCourseFields(fields, body), isActive: fields.boolean("isActive", { defaultValue: true }) });
}
