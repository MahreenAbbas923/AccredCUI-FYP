import { prisma } from "../config/prisma.js";
import { createCourse, findCourse, findCoursesPage, updateCourse } from "../repositories/course.repository.js";
import { findDepartments, findPrograms } from "../repositories/organization.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { getAccessScope } from "./access-scope.service.js";
import { recordAudit } from "./audit.service.js";

function requireCourseAccess(auth, manage) {
  const allowed = manage ? auth.permissions.has("courses.manage") : auth.permissions.has("courses.view") || auth.permissions.has("courses.manage");
  if (!allowed) {
    throw createHttpError(403, manage ? "You are not allowed to manage courses" : "You are not allowed to view courses");
  }
}

function presentCourse(course) {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    theoryCreditHours: course.theoryCreditHours,
    labCreditHours: course.labCreditHours,
    creditHours: course.theoryCreditHours + course.labCreditHours,
    isActive: course.isActive,
    department: course.department,
    programs: course.programCourses.map((programCourse) => ({ ...programCourse.program, semesterNumber: programCourse.semesterNumber })),
  };
}

async function requireDepartmentPrograms(departmentId, programIds) {
  const programs = await findPrograms({ departmentId, id: { in: programIds } });
  if (programs.length !== programIds.length) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { programIds: "Pick programs of the course's department" } });
  }
}

export async function listCourses(auth, query) {
  requireCourseAccess(auth, false);
  const scope = await getAccessScope(auth);
  const pagination = readPagination(query);
  const term = readSearchTerm(query);
  const where = {
    ...(scope.all ? {} : { departmentId: { in: scope.departmentIds } }),
    ...(query.status === "ACTIVE" ? { isActive: true } : query.status === "INACTIVE" ? { isActive: false } : {}),
    ...(typeof query.programId === "string" && query.programId ? { programCourses: { some: { programId: query.programId } } } : {}),
    ...(term ? { OR: [{ code: { contains: term, mode: "insensitive" } }, { title: { contains: term, mode: "insensitive" } }] } : {}),
  };

  const [[courses, total], departments, programs] = await Promise.all([
    findCoursesPage({ where, skip: pagination.skip, take: pagination.take }),
    findDepartments(scope.all ? {} : { id: { in: scope.departmentIds } }),
    findPrograms(scope.all ? {} : { departmentId: { in: scope.departmentIds } }),
  ]);

  return {
    ...toPage(courses.map(presentCourse), total, pagination),
    departments: departments.map(({ id, name, code }) => ({ id, name, code })),
    programs: programs.map(({ id, code, name, departmentId }) => ({ id, code, name, departmentId })),
    canManage: auth.permissions.has("courses.manage"),
  };
}

export async function createDepartmentCourse(auth, input, meta) {
  requireCourseAccess(auth, true);
  const scope = await getAccessScope(auth);
  if (!scope.all && !scope.departmentIds.includes(input.departmentId)) {
    throw createHttpError(403, "The selected department is outside your access");
  }
  if (await prisma.course.findUnique({ where: { code: input.code } })) {
    throw createHttpError(409, "Please correct the highlighted fields", { fields: { code: "This course code already exists" } });
  }
  await requireDepartmentPrograms(input.departmentId, input.programs.map((program) => program.programId));

  const course = await prisma.$transaction(async (tx) => {
    const created = await createCourse(
      {
        code: input.code,
        title: input.title,
        departmentId: input.departmentId,
        theoryCreditHours: input.theoryCreditHours,
        labCreditHours: input.labCreditHours,
        programCourses: { create: input.programs.map(({ programId, semesterNumber }) => ({ programId, semesterNumber })) },
      },
      tx,
    );
    await recordAudit(tx, { actorId: auth.user.id, action: "COURSE_CREATED", entityType: "course", entityId: created.id, newValues: { code: input.code, title: input.title }, meta });
    return created;
  });
  return presentCourse(course);
}

export async function updateDepartmentCourse(auth, courseId, input, meta) {
  requireCourseAccess(auth, true);
  const scope = await getAccessScope(auth);
  const course = await findCourse({ id: courseId, ...(scope.all ? {} : { departmentId: { in: scope.departmentIds } }) });
  if (!course) {
    throw createHttpError(404, "Course not found");
  }
  const programIds = input.programs.map((program) => program.programId);
  await requireDepartmentPrograms(course.departmentId, programIds);

  const currentProgramIds = course.programCourses.map((programCourse) => programCourse.programId);
  const removedProgramIds = currentProgramIds.filter((id) => !programIds.includes(id));
  if (removedProgramIds.length > 0 && (await prisma.courseSection.count({ where: { courseId, programId: { in: removedProgramIds } } })) > 0) {
    throw createHttpError(409, "A program that already has sections of this course cannot be removed");
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.programCourse.deleteMany({ where: { courseId, programId: { in: removedProgramIds } } });
    for (const { programId, semesterNumber } of input.programs) {
      await tx.programCourse.upsert({
        where: { programId_courseId: { programId, courseId } },
        update: { semesterNumber },
        create: { programId, courseId, semesterNumber },
      });
    }
    const result = await updateCourse(
      courseId,
      { title: input.title, theoryCreditHours: input.theoryCreditHours, labCreditHours: input.labCreditHours, isActive: input.isActive },
      tx,
    );
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "COURSE_UPDATED",
      entityType: "course",
      entityId: courseId,
      oldValues: {
        title: course.title,
        theoryCreditHours: course.theoryCreditHours,
        labCreditHours: course.labCreditHours,
        isActive: course.isActive,
        programs: course.programCourses.map(({ programId, semesterNumber }) => ({ programId, semesterNumber })),
      },
      newValues: input,
      meta,
    });
    return result;
  });
  return presentCourse(updated);
}

// A course is deleted only while nothing refers to it; a course with history is deactivated instead (Edit → Inactive).
export async function deleteDepartmentCourse(auth, courseId, meta) {
  requireCourseAccess(auth, true);
  const scope = await getAccessScope(auth);
  const course = await findCourse({ id: courseId, ...(scope.all ? {} : { departmentId: { in: scope.departmentIds } }) });
  if (!course) {
    throw createHttpError(404, "Course not found");
  }

  const [sections, cacTasks, cdfDocuments, focalAssignments, requiredFor] = await Promise.all([
    prisma.courseSection.count({ where: { courseId } }),
    prisma.cacTask.count({ where: { courseId } }),
    prisma.cdfDocument.count({ where: { courseId } }),
    prisma.focalPersonAssignment.count({ where: { courseId } }),
    prisma.coursePrerequisite.count({ where: { prerequisiteCourseId: courseId } }),
  ]);
  const uses = [
    [sections, "section"],
    [cacTasks, "CAC task"],
    [cdfDocuments, "CLO/CDF document"],
    [focalAssignments, "focal person assignment"],
    [requiredFor, "course that lists it as a prerequisite"],
  ]
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}${count === 1 ? "" : "s"}`);
  if (uses.length > 0) {
    throw createHttpError(409, `${course.code} cannot be deleted because it has ${uses.join(", ")}. Edit the course and set it to Inactive instead.`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.coursePrerequisite.deleteMany({ where: { courseId } });
    await tx.programCourse.deleteMany({ where: { courseId } });
    await tx.course.delete({ where: { id: courseId } });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "COURSE_DELETED",
      entityType: "course",
      entityId: courseId,
      oldValues: { code: course.code, title: course.title, programs: course.programCourses.map(({ programId, semesterNumber }) => ({ programId, semesterNumber })) },
      meta,
    });
  });
}
