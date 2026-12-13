import { prisma } from "../config/prisma.js";

export function findFaculties(where = {}, db = prisma) {
  return db.academicFaculty.findMany({ where: { isActive: true, ...where }, orderBy: { name: "asc" } });
}

export function findDepartments(where = {}, db = prisma) {
  return db.department.findMany({
    where: { isActive: true, ...where },
    include: { faculty: { select: { id: true, name: true, code: true } } },
    orderBy: { name: "asc" },
  });
}

export function findPrograms(where = {}, db = prisma) {
  return db.program.findMany({
    where: { isActive: true, ...where },
    include: { department: { select: { id: true, name: true, code: true } } },
    orderBy: { code: "asc" },
  });
}

const CURRENT_SEMESTER_TTL_MS = 30 * 1000;
let currentSemester = null;

export function findCurrentSemester(db = prisma) {
  if (db !== prisma) return db.semester.findFirst({ where: { isCurrent: true } });
  if (!currentSemester || currentSemester.expiresAt < Date.now()) {
    const request = prisma.semester.findFirst({ where: { isCurrent: true } });
    currentSemester = { request, expiresAt: Date.now() + CURRENT_SEMESTER_TTL_MS };
    request.catch(() => {
      if (currentSemester?.request === request) currentSemester = null;
    });
  }
  return currentSemester.request.then((semester) => semester && { ...semester });
}

export function invalidateCurrentSemester() {
  currentSemester = null;
}

export function countFaculties(where = {}, db = prisma) {
  return db.academicFaculty.count({ where: { isActive: true, ...where } });
}

export function countDepartments(where = {}, db = prisma) {
  return db.department.count({ where: { isActive: true, ...where } });
}

export function countPrograms(where = {}, db = prisma) {
  return db.program.count({ where: { isActive: true, ...where } });
}
