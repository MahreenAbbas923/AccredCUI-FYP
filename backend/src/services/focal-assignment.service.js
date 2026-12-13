import { prisma } from "../config/prisma.js";
import { findAssignment, findAssignments } from "../repositories/role-assignment.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { getAccessScope } from "./access-scope.service.js";
import { recordAudit } from "./audit.service.js";
import { listSemesters, resolveSemester } from "./task-common.js";

function requireAccess(auth, manage) {
  const allowed = manage
    ? auth.permissions.has("roles.focal_person.manage")
    : ["roles.focal_person.manage", "allocations.view"].some((permission) => auth.permissions.has(permission));
  if (!allowed) throw createHttpError(403, manage ? "You are not allowed to assign focal persons" : "You are not allowed to view focal person assignments");
}

function departmentWhere(scope) {
  return scope.all ? {} : { departmentId: { in: scope.departmentIds } };
}

export async function listFocalAssignments(auth, query) {
  requireAccess(auth, false);
  const scope = await getAccessScope(auth);
  const semester = await resolveSemester(query.semesterId);

  const [courses, focalPersons, assignments, semesters] = await Promise.all([
    prisma.course.findMany({
      where: { ...departmentWhere(scope), programCourses: { some: { sections: { some: { semesterId: semester.id } } } } },
      orderBy: { code: "asc" },
      include: {
        programCourses: {
          include: {
            program: { select: { code: true } },
            sections: { where: { semesterId: semester.id }, include: { allocation: { include: { facultyMember: { select: { id: true, fullName: true } } } } } },
          },
        },
      },
    }),
    findAssignments(currentAssignmentWhere({ roleCode: "FOCAL_PERSON", user: { deletedAt: null, status: "ACTIVE" }, ...departmentWhere(scope) })),
    prisma.focalPersonAssignment.findMany({ where: { semesterId: semester.id }, include: { focalPerson: { select: { id: true, fullName: true } } } }),
    listSemesters(),
  ]);
  const focalByCourse = new Map(assignments.map((assignment) => [assignment.courseId, assignment]));

  return {
    semester: { id: semester.id, name: semester.name },
    semesters,
    canManage: auth.permissions.has("roles.focal_person.manage"),
    focalPersons: focalPersons.map((person) => ({
      userId: person.userId,
      fullName: person.user.fullName,
      departmentId: person.departmentId,
      assignedCourses: assignments.filter((assignment) => assignment.focalPersonId === person.userId).length,
    })),
    items: courses.map((course) => {
      const sections = course.programCourses.flatMap((programCourse) => programCourse.sections.map((section) => ({ ...section, programCode: programCourse.program.code })));
      const teachers = sections.filter((section) => section.allocation).map((section) => section.allocation.facultyMember);
      const focal = focalByCourse.get(course.id);
      return {
        courseId: course.id,
        code: course.code,
        title: course.title,
        departmentId: course.departmentId,
        sections: sections.map((section) => `${section.programCode}-${section.sectionCode}`),
        teachers: [...new Map(teachers.map((teacher) => [teacher.id, teacher])).values()],
        focalPerson: focal ? { ...focal.focalPerson, assignedAt: focal.createdAt } : null,
      };
    }),
  };
}

export async function assignFocalPerson(auth, { courseId, semesterId, focalPersonId }, meta) {
  requireAccess(auth, true);
  const scope = await getAccessScope(auth);
  const course = await prisma.course.findFirst({ where: { id: courseId, ...departmentWhere(scope) } });
  if (!course) throw createHttpError(404, "Course not found");
  const semester = await resolveSemester(semesterId);

  const focal = await findAssignment(
    currentAssignmentWhere({ roleCode: "FOCAL_PERSON", userId: focalPersonId, departmentId: course.departmentId, user: { deletedAt: null, status: "ACTIVE" } }),
  );
  if (!focal) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { focalPersonId: "Pick an active focal person of the course's department" } });
  }
  const teaches = await prisma.courseAllocation.count({ where: { facultyMemberId: focalPersonId, section: { courseId, semesterId: semester.id } } });
  if (teaches > 0) {
    throw createHttpError(409, `${focal.user.fullName} teaches ${course.code} this semester and cannot evaluate its folders`);
  }

  await prisma.$transaction(async (tx) => {
    const previous = await tx.focalPersonAssignment.findUnique({ where: { courseId_semesterId: { courseId, semesterId: semester.id } }, include: { focalPerson: true } });
    await tx.focalPersonAssignment.upsert({
      where: { courseId_semesterId: { courseId, semesterId: semester.id } },
      update: { focalPersonId, assignedById: auth.user.id },
      create: { courseId, semesterId: semester.id, focalPersonId, assignedById: auth.user.id },
    });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: previous ? "FOCAL_PERSON_CHANGED" : "FOCAL_PERSON_ASSIGNED",
      entityType: "course",
      entityId: courseId,
      oldValues: previous ? { focalPerson: previous.focalPerson.fullName } : undefined,
      newValues: { course: course.code, semester: semester.name, focalPerson: focal.user.fullName },
      meta,
    });
  });
}

export async function removeFocalAssignment(auth, { courseId, semesterId }, meta) {
  requireAccess(auth, true);
  const scope = await getAccessScope(auth);
  const assignment = await prisma.focalPersonAssignment.findFirst({
    where: { courseId, semesterId, course: departmentWhere(scope) },
    include: { course: true, focalPerson: true },
  });
  if (!assignment) throw createHttpError(404, "Focal person assignment not found");

  await prisma.$transaction(async (tx) => {
    await tx.focalPersonAssignment.delete({ where: { id: assignment.id } });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "FOCAL_PERSON_REMOVED",
      entityType: "course",
      entityId: courseId,
      oldValues: { course: assignment.course.code, focalPerson: assignment.focalPerson.fullName },
      meta,
    });
  });
}
