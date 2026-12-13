import { findScopeCourses } from "../repositories/report.repository.js";
import { findAssignments } from "../repositories/role-assignment.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { getAccessScope } from "./access-scope.service.js";
import { getReferenceData } from "./reference-cache.service.js";
import { listSemesters, resolveSemester } from "./task-common.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readId(query, name, label) {
  const value = query[name];
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !UUID.test(value)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { [name]: `${label} is not valid` } });
  }
  return value;
}

export async function getReportScope(auth) {
  if (!auth.permissions.has("reports.view")) throw createHttpError(403, "You are not allowed to view reports");
  const [scope, reference] = await Promise.all([getAccessScope(auth), getReferenceData()]);
  const programs = reference.programList.filter((program) =>
    scope.all ? true : auth.roleCode === "COORDINATOR" ? scope.programIds.includes(program.id) : scope.departmentIds.includes(program.departmentId),
  );
  return {
    all: scope.all,
    programs,
    programIds: programs.map((program) => program.id),
    departmentIds: scope.all ? null : [...new Set(programs.map((program) => program.departmentId))],
  };
}

export async function readReportFilters(loadScope, query, statuses = []) {
  const programId = readId(query, "programId", "Program");
  const semesterId = readId(query, "semesterId", "Semester");
  const courseId = readId(query, "courseId", "Course");
  const facultyId = readId(query, "facultyId", "Faculty member");
  const status = typeof query.status === "string" && query.status ? query.status : null;
  if (status && !statuses.some((option) => option.value === status)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { status: "Status is not valid" } });
  }
  const [scope, semester] = await Promise.all([loadScope(), resolveSemester(semesterId)]);
  if (programId && !scope.programIds.includes(programId)) throw createHttpError(403, "This program is outside your reporting scope");
  return { scope, filters: { semester, programId, courseId, facultyId, status } };
}

export function sectionScopeWhere(scope, filters) {
  return {
    ...(filters.programId ? { programId: filters.programId } : { programId: { in: scope.programIds } }),
    ...(filters.courseId ? { courseId: filters.courseId } : {}),
  };
}

export function listScopeFaculty(scope) {
  return findAssignments(
    currentAssignmentWhere({ roleCode: "FACULTY_MEMBER", user: { deletedAt: null }, ...(scope.departmentIds ? { departmentId: { in: scope.departmentIds } } : {}) }),
  );
}

export async function getReportOptions(auth) {
  const scope = await getReportScope(auth);
  const [semesters, courses, faculty] = await Promise.all([listSemesters(), findScopeCourses(scope.all ? null : scope.programIds), listScopeFaculty(scope)]);
  return {
    semesters,
    programs: scope.programs.map(({ id, code, name }) => ({ id, code, name })),
    courses,
    faculty: [...new Map(faculty.map((item) => [item.userId, { id: item.userId, fullName: item.user.fullName }])).values()],
  };
}
