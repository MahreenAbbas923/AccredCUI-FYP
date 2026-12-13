import { getReferenceData } from "./reference-cache.service.js";

export async function getAccessScope(auth) {
  if (auth.roleCode === "UNIVERSITY_ADMIN") {
    return { all: true, facultyIds: [], departmentIds: [], programIds: [] };
  }

  const facultyIds = auth.assignments.map((assignment) => assignment.facultyId).filter(Boolean);
  const programIds = auth.assignments.map((assignment) => assignment.programId).filter(Boolean);
  const departmentIds =
    facultyIds.length > 0
      ? (await getReferenceData()).activeDepartments.filter((department) => facultyIds.includes(department.facultyId)).map((department) => department.id)
      : auth.assignments.map((assignment) => assignment.departmentId).filter(Boolean);

  return { all: false, facultyIds, departmentIds: [...new Set(departmentIds)], programIds };
}

export function scopeAllowsFaculty(scope, facultyId) {
  return scope.all || scope.facultyIds.includes(facultyId);
}

export function scopeAllowsDepartment(scope, departmentId) {
  return scope.all || scope.departmentIds.includes(departmentId);
}

export function assignmentScopeWhere(scope, scopeType) {
  if (scope.all) return {};
  if (scopeType === "FACULTY") return { facultyId: { in: scope.facultyIds } };
  return { departmentId: { in: scope.departmentIds } };
}
