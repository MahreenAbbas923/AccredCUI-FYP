import { MAX_SEMESTER_CREDIT_HOURS } from "../config/allocation.js";
import { prisma } from "../config/prisma.js";
import { findAuditLogsPage } from "../repositories/audit-log.repository.js";
import { findPrograms } from "../repositories/organization.repository.js";
import { findAssignment } from "../repositories/role-assignment.repository.js";
import { SECTION_INCLUDE, findSection, findSections, findSectionsPage } from "../repositories/section.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { today, toDateOnly } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { getSectionScope, loadFacultyWorkloads, presentSection, summarizeSections, creditHours } from "./allocation-common.js";
import { recordAudit } from "./audit.service.js";
import { listSemesters, resolveSemester } from "./task-common.js";

const VIEW_PERMISSIONS = ["allocations.manage", "allocations.view", "courses.manage", "courses.view"];

function requirePermission(auth, permissions, message) {
  if (!permissions.some((permission) => auth.permissions.has(permission))) {
    throw createHttpError(403, message);
  }
}

function capabilities(auth) {
  return {
    canManageSections: auth.permissions.has("courses.manage"),
    canAllocate: auth.permissions.has("allocations.manage"),
  };
}

function statusWhere(status) {
  if (status === "ALLOCATED") return { allocation: { isNot: null } };
  if (status === "UNALLOCATED") return { allocation: { is: null } };
  return {};
}

function searchWhere(term) {
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" };
  return {
    OR: [
      { sectionCode: contains },
      { programCourse: { course: { code: contains } } },
      { programCourse: { course: { title: contains } } },
      { allocation: { is: { facultyMember: { fullName: contains } } } },
    ],
  };
}

async function loadScopedSection(auth, sectionId, db = prisma) {
  const { where } = await getSectionScope(auth);
  const section = await findSection({ AND: [{ id: sectionId }, where] }, db);
  if (!section) throw createHttpError(404, "Section not found");
  return section;
}

function ensureSemesterOpen(section) {
  if (section.semester.endDate < today()) {
    throw createHttpError(409, `${section.semester.name} has ended; its allocations can no longer change`);
  }
}

function auditSection(tx, auth, section, action, values, meta) {
  return recordAudit(tx, {
    actorId: auth.user.id,
    action,
    entityType: "course_section",
    entityId: section.id,
    oldValues: values.old,
    newValues: { section: `${section.programCourse.program.code}-${section.sectionCode}`, course: section.programCourse.course.code, ...values.new },
    meta,
  });
}

export async function listAllocations(auth, query) {
  requirePermission(auth, VIEW_PERMISSIONS, "You are not allowed to view course allocations");
  const { scope, where: scopeWhere } = await getSectionScope(auth);
  const semester = await resolveSemester(query.semesterId);
  const pagination = readPagination(query);
  const programFilter = typeof query.programId === "string" && query.programId ? { programId: query.programId } : {};
  const facultyFilter = typeof query.facultyId === "string" && query.facultyId ? { allocation: { is: { facultyMemberId: query.facultyId } } } : {};
  const semesterNumber = Number.parseInt(query.semesterNumber, 10);
  const semesterNumberFilter = Number.isInteger(semesterNumber) && semesterNumber > 0 ? { programCourse: { semesterNumber } } : {};
  const baseWhere = { AND: [scopeWhere, { semesterId: semester.id }, programFilter] };

  const [[sections, total], scopedSections, programs, workloads, semesters] = await Promise.all([
    findSectionsPage({
      where: { AND: [baseWhere, semesterNumberFilter, statusWhere(query.status), facultyFilter, searchWhere(readSearchTerm(query))] },
      skip: pagination.skip,
      take: pagination.take,
    }),
    findSections(baseWhere),
    findPrograms(scope.all ? {} : { departmentId: { in: scope.departmentIds } }),
    loadFacultyWorkloads(scope.all ? null : scope.departmentIds, semester.id),
    listSemesters(),
  ]);

  return {
    ...toPage(sections.map(presentSection), total, pagination),
    summary: summarizeSections(scopedSections),
    semesterNumbers: [...new Set(scopedSections.map((section) => section.programCourse?.semesterNumber).filter(Boolean))].sort((first, second) => first - second),
    semester: { id: semester.id, name: semester.name, isCurrent: Boolean(semester.isCurrent), endDate: toDateOnly(semester.endDate), isClosed: semester.endDate < today() },
    semesters,
    programs: programs.map(({ id, code, name, departmentId }) => ({ id, code, name, departmentId })),
    workloads,
    maxCreditHours: MAX_SEMESTER_CREDIT_HOURS,
    capabilities: capabilities(auth),
  };
}

async function buildCandidates(course, semesterId, currentFacultyId) {
  const [workloads, focal] = await Promise.all([
    loadFacultyWorkloads([course.departmentId], semesterId),
    prisma.focalPersonAssignment.findFirst({ where: { courseId: course.id, semesterId }, select: { focalPersonId: true } }),
  ]);
  const hours = creditHours(course);
  return workloads.map((workload) => {
    const loadWithout = workload.userId === currentFacultyId ? workload.creditHours - hours : workload.creditHours;
    const reasons = [];
    if (loadWithout + hours > MAX_SEMESTER_CREDIT_HOURS) reasons.push(`would reach ${loadWithout + hours} credit hours`);
    if (focal?.focalPersonId === workload.userId) reasons.push("evaluates this course as focal person");
    return { ...workload, projectedHours: loadWithout + hours, eligible: reasons.length === 0, reason: reasons.join("; ") || null };
  });
}

export async function getAllocationCandidates(auth, sectionId) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");
  const section = await loadScopedSection(auth, sectionId);
  return {
    section: presentSection(section),
    candidates: await buildCandidates(section.programCourse.course, section.semester.id, section.allocation?.facultyMemberId ?? null),
    maxCreditHours: MAX_SEMESTER_CREDIT_HOURS,
  };
}

export async function allocateSection(auth, sectionId, { facultyMemberId }, meta) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");

  const section = await prisma.$transaction(async (tx) => {
    const current = await loadScopedSection(auth, sectionId, tx);
    ensureSemesterOpen(current);
    const { course } = current.programCourse;
    const previous = current.allocation;
    if (previous && previous.facultyMemberId === facultyMemberId) {
      throw createHttpError(409, `${current.programCourse.program.code}-${current.sectionCode} is already allocated to ${previous.facultyMember.fullName}`);
    }

    const teacher = await findAssignment(
      currentAssignmentWhere({ roleCode: "FACULTY_MEMBER", userId: facultyMemberId, departmentId: course.departmentId, user: { deletedAt: null, status: "ACTIVE" } }),
      tx,
    );
    if (!teacher) {
      throw createHttpError(400, "Please correct the highlighted fields", { fields: { facultyMemberId: "Pick an active faculty member of the course's department" } });
    }
    if (await tx.focalPersonAssignment.findFirst({ where: { courseId: course.id, semesterId: current.semester.id, focalPersonId: facultyMemberId } })) {
      throw createHttpError(409, `${teacher.user.fullName} is the focal person for ${course.code} this semester and cannot teach it`);
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workload:${facultyMemberId}:${current.semester.id}`}))`;
    const allocations = await tx.courseAllocation.findMany({
      where: { facultyMemberId, section: { semesterId: current.semester.id }, sectionId: { not: current.id } },
      select: { section: { select: { programCourse: { select: { course: { select: { theoryCreditHours: true, labCreditHours: true } } } } } } },
    });
    const projected = allocations.reduce((total, allocation) => total + creditHours(allocation.section.programCourse.course), 0) + creditHours(course);
    if (projected > MAX_SEMESTER_CREDIT_HOURS) {
      throw createHttpError(409, `${teacher.user.fullName} would have ${projected} credit hours this semester; the limit is ${MAX_SEMESTER_CREDIT_HOURS}`);
    }

    const data = { facultyMemberId, allocatedById: auth.user.id };
    if (previous) {
      await tx.courseAllocation.update({ where: { id: previous.id }, data });
    } else {
      await tx.courseAllocation.create({ data: { ...data, sectionId: current.id } });
    }
    await auditSection(
      tx,
      auth,
      current,
      previous ? "ALLOCATION_CHANGED" : "COURSE_ALLOCATED",
      {
        old: previous ? { facultyMember: previous.facultyMember.fullName } : undefined,
        new: { facultyMember: teacher.user.fullName, semesterCreditHours: projected },
      },
      meta,
    );
    return findSection({ id: current.id }, tx);
  });

  return presentSection(section);
}

export async function removeAllocation(auth, sectionId, meta) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");
  const section = await loadScopedSection(auth, sectionId);
  ensureSemesterOpen(section);
  if (!section.allocation) throw createHttpError(404, "This section is not allocated");
  if (section.folder) throw createHttpError(409, "A course folder already exists for this section, so its allocation cannot be removed");

  await prisma.$transaction(async (tx) => {
    await tx.courseAllocation.delete({ where: { id: section.allocation.id } });
    await auditSection(tx, auth, section, "ALLOCATION_REMOVED", { old: { facultyMember: section.allocation.facultyMember.fullName }, new: {} }, meta);
  });
}

export async function getSectionHistory(auth, sectionId) {
  requirePermission(auth, VIEW_PERMISSIONS, "You are not allowed to view course allocations");
  const section = await loadScopedSection(auth, sectionId);
  const [logs] = await findAuditLogsPage({ where: { entityType: "course_section", entityId: section.id }, skip: 0, take: 50 });
  return {
    section: presentSection(section),
    history: logs.map((log) => ({ id: log.id, action: log.action, actor: log.actor, oldValues: log.oldValues, newValues: log.newValues, createdAt: log.createdAt })),
  };
}

/*
 * Course-based allocation: the Coordinator picks a program course and a faculty member. The section that carries
 * the allocation (and later the faculty member's course folder) is created automatically the first time.
 */
const DEFAULT_SECTION_CODE = "A";

async function programCourseScopeWhere(auth) {
  const { scope } = await getSectionScope(auth);
  if (scope.all) return { scope, where: {} };
  return { scope, where: { program: { departmentId: { in: scope.departmentIds } } } };
}

function courseSearchWhere(term) {
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" };
  return { OR: [{ course: { code: contains } }, { course: { title: contains } }] };
}

function presentCourseRow(programCourse, sections) {
  const own = sections.filter((section) => section.programCourse.program.id === programCourse.programId && section.programCourse.course.id === programCourse.courseId).map(presentSection);
  const allocated = own.filter((section) => section.allocation);
  return {
    id: `${programCourse.programId}:${programCourse.courseId}`,
    programId: programCourse.programId,
    courseId: programCourse.courseId,
    program: programCourse.program,
    semesterNumber: programCourse.semesterNumber,
    course: { ...programCourse.course, creditHours: creditHours(programCourse.course) },
    sections: own,
    allocationStatus: allocated.length > 0 ? "ALLOCATED" : "UNALLOCATED",
  };
}

export async function listAllocationCourses(auth, query) {
  requirePermission(auth, VIEW_PERMISSIONS, "You are not allowed to view course allocations");
  const { scope, where: scopeWhere } = await programCourseScopeWhere(auth);
  const semester = await resolveSemester(query.semesterId);
  const pagination = readPagination(query);
  const semesterNumber = Number.parseInt(query.semesterNumber, 10);
  const allocatedHere = { sections: { some: { semesterId: semester.id, allocation: { isNot: null } } } };
  const where = {
    AND: [
      scopeWhere,
      { course: { isActive: true } },
      typeof query.programId === "string" && query.programId ? { programId: query.programId } : {},
      Number.isInteger(semesterNumber) && semesterNumber > 0 ? { semesterNumber } : {},
      courseSearchWhere(readSearchTerm(query)),
    ],
  };
  const statusFilter = query.status === "ALLOCATED" ? allocatedHere : query.status === "UNALLOCATED" ? { NOT: allocatedHere } : {};
  const include = { program: { select: { id: true, code: true, name: true } }, course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true, departmentId: true } } };

  const [programCourses, total, all, allocated, numbers, programs, workloads, semesters] = await Promise.all([
    prisma.programCourse.findMany({
      where: { AND: [where, statusFilter] },
      include,
      orderBy: [{ program: { code: "asc" } }, { semesterNumber: "asc" }, { course: { code: "asc" } }],
      skip: pagination.skip,
      take: pagination.take,
    }),
    prisma.programCourse.count({ where: { AND: [where, statusFilter] } }),
    prisma.programCourse.count({ where }),
    prisma.programCourse.count({ where: { AND: [where, allocatedHere] } }),
    prisma.programCourse.findMany({ where: { AND: [scopeWhere, { course: { isActive: true } }] }, select: { semesterNumber: true }, distinct: ["semesterNumber"] }),
    findPrograms(scope.all ? {} : { departmentId: { in: scope.departmentIds } }),
    loadFacultyWorkloads(scope.all ? null : scope.departmentIds, semester.id),
    listSemesters(),
  ]);
  const sections = programCourses.length
    ? await findSections({ semesterId: semester.id, OR: programCourses.map(({ programId, courseId }) => ({ programId, courseId })) })
    : [];

  return {
    ...toPage(programCourses.map((programCourse) => presentCourseRow(programCourse, sections)), total, pagination),
    summary: { total: all, allocated, unallocated: all - allocated },
    semester: { id: semester.id, name: semester.name, isCurrent: Boolean(semester.isCurrent), endDate: toDateOnly(semester.endDate), isClosed: semester.endDate < today() },
    semesters,
    semesterNumbers: numbers.map((item) => item.semesterNumber).filter(Boolean).sort((first, second) => first - second),
    programs: programs.map(({ id, code, name, departmentId }) => ({ id, code, name, departmentId })),
    workloads,
    maxCreditHours: MAX_SEMESTER_CREDIT_HOURS,
    capabilities: capabilities(auth),
  };
}

async function loadScopedProgramCourse(auth, programId, courseId) {
  const { where } = await programCourseScopeWhere(auth);
  const programCourse = await prisma.programCourse.findFirst({
    where: { AND: [where, { programId, courseId }, { course: { isActive: true } }] },
    include: { program: true, course: true },
  });
  if (!programCourse) throw createHttpError(404, "Course not found in your programs");
  return programCourse;
}

export async function getCourseCandidates(auth, { programId, courseId, semesterId, sectionCode }) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");
  const programCourse = await loadScopedProgramCourse(auth, programId, courseId);
  const semester = await resolveSemester(semesterId);
  const section = await prisma.courseSection.findFirst({
    where: { semesterId: semester.id, programId, courseId, sectionCode: sectionCode || DEFAULT_SECTION_CODE },
    include: SECTION_INCLUDE,
  });
  return {
    candidates: await buildCandidates(programCourse.course, semester.id, section?.allocation?.facultyMemberId ?? null),
    maxCreditHours: MAX_SEMESTER_CREDIT_HOURS,
  };
}

export async function allocateCourse(auth, { programId, courseId, semesterId, sectionCode, facultyMemberId }, meta) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");
  const programCourse = await loadScopedProgramCourse(auth, programId, courseId);
  const semester = await resolveSemester(semesterId);
  if (semester.endDate < today()) throw createHttpError(409, `${semester.name} has ended; its allocations can no longer change`);

  const code = sectionCode || DEFAULT_SECTION_CODE;
  let section = await prisma.courseSection.findFirst({ where: { semesterId: semester.id, programId, courseId, sectionCode: code } });
  let created = false;
  if (!section) {
    section = await prisma.courseSection.create({ data: { semesterId: semester.id, programId, courseId, sectionCode: code } });
    created = true;
  }
  try {
    return await allocateSection(auth, section.id, { facultyMemberId }, meta);
  } catch (error) {
    // Do not leave an empty section behind when the allocation itself is refused (e.g. 12 credit-hour limit).
    if (created) await prisma.courseSection.delete({ where: { id: section.id } }).catch(() => {});
    error.message = error.message.replace(`${programCourse.program.code}-${code}`, `${programCourse.course.code} (${programCourse.program.code}, section ${code})`);
    throw error;
  }
}

// Every active course of the Coordinator's programs, for the "Allocate course" picker.
export async function listAllocationCourseOptions(auth, query) {
  requirePermission(auth, ["allocations.manage"], "Only Coordinators allocate courses");
  const { where } = await programCourseScopeWhere(auth);
  const semester = await resolveSemester(query.semesterId);
  const programCourses = await prisma.programCourse.findMany({
    where: { AND: [where, { course: { isActive: true } }] },
    include: {
      program: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true } },
      sections: {
        where: { semesterId: semester.id },
        orderBy: { sectionCode: "asc" },
        include: { allocation: { include: { facultyMember: { select: { id: true, fullName: true } } } } },
      },
    },
    orderBy: [{ program: { code: "asc" } }, { semesterNumber: "asc" }, { course: { code: "asc" } }],
  });
  return {
    semester: { id: semester.id, name: semester.name },
    options: programCourses.map((programCourse) => {
      const allocation = programCourse.sections.find((section) => section.allocation)?.allocation ?? null;
      return {
        id: `${programCourse.programId}:${programCourse.courseId}`,
        programId: programCourse.programId,
        courseId: programCourse.courseId,
        program: programCourse.program,
        semesterNumber: programCourse.semesterNumber,
        course: { ...programCourse.course, creditHours: creditHours(programCourse.course) },
        sectionCount: programCourse.sections.length,
        allocation: allocation ? { facultyMember: allocation.facultyMember } : null,
        sections: programCourse.sections.map((section) => ({
          id: section.id,
          sectionCode: section.sectionCode,
          facultyMember: section.allocation?.facultyMember ?? null,
        })),
      };
    }),
  };
}
