import { prisma } from "../config/prisma.js";

const PERSON = { select: { id: true, fullName: true, employeeId: true, designation: true } };

export const SECTION_INCLUDE = {
  semester: { select: { id: true, name: true, isCurrent: true, endDate: true } },
  programCourse: {
    select: {
      semesterNumber: true,
      program: { select: { id: true, code: true, name: true, departmentId: true } },
      course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true, departmentId: true } },
    },
  },
  allocation: { include: { facultyMember: PERSON, allocatedBy: { select: { id: true, fullName: true } } } },
  folder: { select: { id: true } },
};

export function findSectionsPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.courseSection.findMany({
      where,
      skip,
      take,
      include: SECTION_INCLUDE,
      orderBy: [{ programId: "asc" }, { programCourse: { course: { code: "asc" } } }, { sectionCode: "asc" }],
    }),
    db.courseSection.count({ where }),
  ]);
}

export function findSections(where, db = prisma) {
  return db.courseSection.findMany({ where, include: SECTION_INCLUDE });
}

export function findSection(where, db = prisma) {
  return db.courseSection.findFirst({ where, include: SECTION_INCLUDE });
}

export function findCountingAllocations(where, db = prisma) {
  return db.courseAllocation.findMany({
    where,
    select: {
      sectionId: true,
      facultyMemberId: true,
      section: { select: { programCourse: { select: { course: { select: { id: true, theoryCreditHours: true, labCreditHours: true } } } } } },
    },
  });
}
