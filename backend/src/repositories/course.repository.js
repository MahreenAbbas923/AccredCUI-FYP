import { prisma } from "../config/prisma.js";

const COURSE_INCLUDE = {
  department: { select: { id: true, name: true, code: true } },
  programCourses: { include: { program: { select: { id: true, code: true, name: true } } }, orderBy: { program: { code: "asc" } } },
};

export function findCoursesPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.course.findMany({ where, skip, take, include: COURSE_INCLUDE, orderBy: [{ isActive: "desc" }, { code: "asc" }] }),
    db.course.count({ where }),
  ]);
}

export function findCourses(where, db = prisma) {
  return db.course.findMany({ where, orderBy: { code: "asc" }, select: { id: true, code: true, title: true, departmentId: true } });
}

export function findCourse(where, db = prisma) {
  return db.course.findFirst({ where, include: COURSE_INCLUDE });
}

export function createCourse(data, db = prisma) {
  return db.course.create({ data, include: COURSE_INCLUDE });
}

export function updateCourse(id, data, db = prisma) {
  return db.course.update({ where: { id }, data, include: COURSE_INCLUDE });
}
