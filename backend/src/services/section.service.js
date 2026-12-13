import { prisma } from "../config/prisma.js";
import { today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { getSectionScope } from "./allocation-common.js";
import { recordAudit } from "./audit.service.js";

function requireSectionManager(auth) {
  if (!auth.permissions.has("courses.manage")) {
    throw createHttpError(403, "You are not allowed to manage sections");
  }
}

async function requireScopedProgram(auth, programId) {
  const { scope } = await getSectionScope(auth);
  const allowed = scope.all || (auth.roleCode === "COORDINATOR" ? scope.programIds.includes(programId) : true);
  const program = allowed
    ? await prisma.program.findFirst({ where: { id: programId, isActive: true, ...(scope.all ? {} : { departmentId: { in: scope.departmentIds } }) } })
    : null;
  if (!program) {
    throw createHttpError(403, "The selected program is outside your access");
  }
  return program;
}

export async function createSections(auth, { semesterId, programId, courseId, sectionCodes }, meta) {
  requireSectionManager(auth);
  const program = await requireScopedProgram(auth, programId);
  const semester = await prisma.semester.findUnique({ where: { id: semesterId } });
  if (!semester) throw createHttpError(404, "Semester not found");
  if (semester.endDate < today()) throw createHttpError(409, `${semester.name} has ended`);

  const programCourse = await prisma.programCourse.findUnique({ where: { programId_courseId: { programId, courseId } }, include: { course: true } });
  if (!programCourse || !programCourse.course.isActive) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { courseId: `Pick an active course mapped to ${program.code}` } });
  }

  const existing = await prisma.courseSection.findMany({ where: { semesterId, programId, courseId, sectionCode: { in: sectionCodes } }, select: { sectionCode: true } });
  if (existing.length > 0) {
    throw createHttpError(409, `Already exists in ${semester.name}: ${existing.map((section) => `${program.code}-${section.sectionCode}`).join(", ")}`);
  }

  const created = await prisma.$transaction(async (tx) => {
    const sections = [];
    for (const sectionCode of sectionCodes) {
      const section = await tx.courseSection.create({ data: { semesterId, programId, courseId, sectionCode } });
      sections.push(section);
    }
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "SECTIONS_CREATED",
      entityType: "course",
      entityId: courseId,
      newValues: { semester: semester.name, course: programCourse.course.code, sections: sectionCodes.map((code) => `${program.code}-${code}`) },
      meta,
    });
    return sections;
  });

  return { created: created.length };
}

export async function deleteSection(auth, sectionId, meta) {
  requireSectionManager(auth);
  const { where } = await getSectionScope(auth);
  const section = await prisma.courseSection.findFirst({ where: { AND: [{ id: sectionId }, where] }, include: { allocation: true, folder: true, programCourse: { include: { program: true, course: true } } } });
  if (!section) throw createHttpError(404, "Section not found");
  if (section.allocation || section.folder) {
    throw createHttpError(409, "Remove the section's allocation before deleting it");
  }

  await prisma.$transaction(async (tx) => {
    await tx.courseSection.delete({ where: { id: sectionId } });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "SECTION_DELETED",
      entityType: "course",
      entityId: section.courseId,
      oldValues: { section: `${section.programCourse.program.code}-${section.sectionCode}`, course: section.programCourse.course.code },
      meta,
    });
  });
}
