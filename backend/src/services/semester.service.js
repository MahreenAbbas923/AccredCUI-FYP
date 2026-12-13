import { prisma } from "../config/prisma.js";
import { invalidateCurrentSemester } from "../repositories/organization.repository.js";
import { toDateOnly } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { recordAudit } from "./audit.service.js";

const TERM_NAMES = { SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };

function presentSemester(semester, sectionCounts = new Map()) {
  return {
    id: semester.id,
    term: semester.term,
    year: semester.year,
    name: semester.name,
    startDate: toDateOnly(semester.startDate),
    endDate: toDateOnly(semester.endDate),
    cdfDeadline: toDateOnly(semester.cdfDeadline),
    folderDeadline: toDateOnly(semester.folderDeadline),
    isCurrent: Boolean(semester.isCurrent),
    sections: sectionCounts.get(semester.id) ?? 0,
  };
}

function validateDates({ startDate, endDate, cdfDeadline, folderDeadline }) {
  const fields = {};
  if (endDate <= startDate) fields.endDate = "End date must be after the start date";
  if (cdfDeadline && (cdfDeadline < startDate || cdfDeadline > endDate)) fields.cdfDeadline = "CDF deadline must fall within the semester";
  if (folderDeadline && (folderDeadline < startDate || folderDeadline > endDate)) fields.folderDeadline = "Folder deadline must fall within the semester";
  if (Object.keys(fields).length > 0) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields });
  }
}

export async function listAllSemesters() {
  const [semesters, counts] = await Promise.all([
    prisma.semester.findMany({ orderBy: [{ year: "desc" }, { startDate: "desc" }] }),
    prisma.courseSection.groupBy({ by: ["semesterId"], _count: { _all: true } }),
  ]);
  const sectionCounts = new Map(counts.map((group) => [group.semesterId, group._count._all]));
  return { items: semesters.map((semester) => presentSemester(semester, sectionCounts)) };
}

export async function createSemester(auth, input, meta) {
  validateDates(input);
  const name = `${TERM_NAMES[input.term]} ${input.year}`;
  if (await prisma.semester.findFirst({ where: { term: input.term, year: input.year } })) {
    throw createHttpError(409, `${name} already exists`);
  }
  const semester = await prisma.$transaction(async (tx) => {
    const created = await tx.semester.create({ data: { ...input, name } });
    await recordAudit(tx, { actorId: auth.user.id, action: "SEMESTER_CREATED", entityType: "semester", entityId: created.id, newValues: { name }, meta });
    return created;
  });
  invalidateCurrentSemester();
  return presentSemester(semester);
}

export async function updateSemester(auth, semesterId, input, meta) {
  const semester = await prisma.semester.findUnique({ where: { id: semesterId } });
  if (!semester) throw createHttpError(404, "Semester not found");
  const changes = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
  validateDates({ ...semester, ...changes });

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.semester.update({ where: { id: semesterId }, data: changes });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "SEMESTER_UPDATED",
      entityType: "semester",
      entityId: semesterId,
      oldValues: Object.fromEntries(Object.keys(changes).map((key) => [key, semester[key]])),
      newValues: changes,
      meta,
    });
    return result;
  });
  invalidateCurrentSemester();
  return presentSemester(updated);
}

export async function makeCurrentSemester(auth, semesterId, meta) {
  const semester = await prisma.semester.findUnique({ where: { id: semesterId } });
  if (!semester) throw createHttpError(404, "Semester not found");

  await prisma.$transaction(async (tx) => {
    await tx.semester.updateMany({ where: { isCurrent: true }, data: { isCurrent: null } });
    await tx.semester.update({ where: { id: semesterId }, data: { isCurrent: true } });
    await recordAudit(tx, { actorId: auth.user.id, action: "SEMESTER_SET_CURRENT", entityType: "semester", entityId: semesterId, newValues: { name: semester.name }, meta });
  });
  invalidateCurrentSemester();
  return listAllSemesters();
}
