import { findCurrentSemester } from "../repositories/organization.repository.js";
import { findSections } from "../repositories/section.repository.js";
import { getSectionScope, loadFacultyWorkloads, presentSection, summarizeSections } from "./allocation-common.js";
import { listMyCourses } from "./my-course.service.js";

export async function getAllocationDashboard(auth) {
  const semester = await findCurrentSemester();
  if (!semester) return null;

  if (auth.roleCode === "FACULTY_MEMBER" && auth.permissions.has("allocations.view_own")) {
    const mine = await listMyCourses(auth, {});
    return { type: "own", semester: semester.name, courses: mine.items, workload: mine.workload };
  }

  const canSee = ["allocations.manage", "allocations.view"].some((permission) => auth.permissions.has(permission));
  if (!canSee) return null;

  const { scope, where } = await getSectionScope(auth);
  const [sections, workloads] = await Promise.all([
    findSections({ AND: [where, { semesterId: semester.id }] }),
    loadFacultyWorkloads(scope.all ? null : scope.departmentIds, semester.id),
  ]);

  return {
    type: "overview",
    semester: semester.name,
    summary: summarizeSections(sections),
    unallocated: sections.filter((section) => !section.allocation).slice(0, 6).map(presentSection),
    facultyAtLimit: workloads.filter((workload) => workload.remainingHours <= 0).length,
    facultyWithoutCourses: workloads.filter((workload) => workload.sections === 0).length,
    canAllocate: auth.permissions.has("allocations.manage"),
  };
}
