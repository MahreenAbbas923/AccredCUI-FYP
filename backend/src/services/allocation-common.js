import { MAX_SEMESTER_CREDIT_HOURS } from "../config/allocation.js";
import { findCountingAllocations } from "../repositories/section.repository.js";
import { findAssignments } from "../repositories/role-assignment.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { toDateOnly } from "../utils/dates.js";
import { getAccessScope } from "./access-scope.service.js";

export function creditHours(course) {
  return course.theoryCreditHours + course.labCreditHours;
}

export async function getSectionScope(auth) {
  const scope = await getAccessScope(auth);
  if (scope.all) return { scope, where: {} };
  if (auth.roleCode === "COORDINATOR") return { scope, where: { programId: { in: scope.programIds } } };
  return { scope, where: { programCourse: { program: { departmentId: { in: scope.departmentIds } } } } };
}

export function presentAllocation(allocation) {
  if (!allocation) return null;
  return {
    id: allocation.id,
    facultyMember: allocation.facultyMember,
    allocatedBy: allocation.allocatedBy,
    allocatedAt: allocation.updatedAt,
  };
}

export function presentSection(section) {
  const { program, course, semesterNumber } = section.programCourse;
  return {
    id: section.id,
    sectionCode: section.sectionCode,
    label: `${program.code}-${section.sectionCode}`,
    semester: { id: section.semester.id, name: section.semester.name, isCurrent: Boolean(section.semester.isCurrent), endDate: toDateOnly(section.semester.endDate) },
    program,
    semesterNumber,
    course: { ...course, creditHours: creditHours(course) },
    hasFolder: Boolean(section.folder),
    allocationStatus: section.allocation ? "ALLOCATED" : "UNALLOCATED",
    allocation: presentAllocation(section.allocation),
  };
}

export async function loadFacultyWorkloads(departmentIds, semesterId, db) {
  const faculty = await findAssignments(
    currentAssignmentWhere({ roleCode: "FACULTY_MEMBER", user: { deletedAt: null, status: "ACTIVE" }, ...(departmentIds ? { departmentId: { in: departmentIds } } : {}) }),
    db,
  );
  const allocations = await findCountingAllocations(
    { section: { semesterId }, facultyMemberId: { in: faculty.map((item) => item.userId) } },
    db,
  );

  return faculty
    .map((assignment) => {
      const own = allocations.filter((allocation) => allocation.facultyMemberId === assignment.userId);
      const hours = own.reduce((total, allocation) => total + creditHours(allocation.section.programCourse.course), 0);
      return {
        userId: assignment.userId,
        fullName: assignment.user.fullName,
        designation: assignment.user.designation,
        departmentId: assignment.departmentId,
        sections: own.length,
        creditHours: hours,
        remainingHours: MAX_SEMESTER_CREDIT_HOURS - hours,
      };
    })
    .sort((first, second) => first.creditHours - second.creditHours || first.fullName.localeCompare(second.fullName));
}

export function summarizeSections(sections) {
  const allocated = sections.filter((section) => section.allocation).length;
  return { total: sections.length, allocated, unallocated: sections.length - allocated };
}
