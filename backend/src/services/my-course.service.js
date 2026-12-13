import { MAX_SEMESTER_CREDIT_HOURS } from "../config/allocation.js";
import { findSections } from "../repositories/section.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { presentSection } from "./allocation-common.js";
import { listSemesters, resolveSemester } from "./task-common.js";

export async function listMyCourses(auth, query) {
  if (!auth.permissions.has("allocations.view_own")) {
    throw createHttpError(403, "You are not allowed to view allocated courses");
  }
  const semester = await resolveSemester(query.semesterId);
  const [sections, semesters] = await Promise.all([
    findSections({ semesterId: semester.id, allocation: { is: { facultyMemberId: auth.user.id } } }),
    listSemesters(),
  ]);
  const items = sections.map(presentSection).sort((first, second) => first.course.code.localeCompare(second.course.code) || first.label.localeCompare(second.label));
  return {
    semester: { id: semester.id, name: semester.name },
    semesters,
    items,
    workload: {
      totalHours: items.reduce((total, item) => total + item.course.creditHours, 0),
      maxCreditHours: MAX_SEMESTER_CREDIT_HOURS,
    },
  };
}
