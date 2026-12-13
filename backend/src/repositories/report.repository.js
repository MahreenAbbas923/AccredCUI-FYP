import { prisma } from "../config/prisma.js";
import { FOLDER_PROGRESS_SELECT } from "./folder.repository.js";

const REPORT_SECTION_INCLUDE = {
  semester: { select: { id: true, name: true, folderDeadline: true } },
  programCourse: {
    select: {
      program: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true } },
    },
  },
  allocation: { select: { facultyMemberId: true, createdAt: true, facultyMember: { select: { id: true, fullName: true } } } },
  folder: { select: FOLDER_PROGRESS_SELECT },
};

export function findReportSections(where, db = prisma) {
  return db.courseSection.findMany({
    where,
    include: REPORT_SECTION_INCLUDE,
    orderBy: [{ programCourse: { course: { code: "asc" } } }, { sectionCode: "asc" }],
  });
}

export function findReportTasks(where, db = prisma) {
  return db.cacTask.findMany({
    where,
    include: {
      course: { select: { id: true, code: true, title: true } },
      assignedTo: { select: { id: true, fullName: true } },
    },
    orderBy: [{ deadline: "asc" }, { createdAt: "asc" }],
  });
}

export function findTrendSemesters(startDate, take, db = prisma) {
  return db.semester.findMany({ where: { startDate: { lte: startDate } }, orderBy: { startDate: "desc" }, take, select: { id: true, name: true } });
}

export function findScopeCourses(programIds, db = prisma) {
  return db.course.findMany({
    where: { programCourses: { some: programIds ? { programId: { in: programIds } } : {} } },
    select: { id: true, code: true, title: true },
    orderBy: { code: "asc" },
  });
}
