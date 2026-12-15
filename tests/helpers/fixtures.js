// Test data builders. They write directly to the TEST database (accredcui_test, never accredcui_db) to set up
// the situation a test needs; the behaviour itself is then exercised through the real API.
import { prisma } from "../../backend/src/config/prisma.js";
import { hashPassword } from "../../backend/src/utils/password.js";
import { invalidateReferenceCache } from "../../backend/src/services/reference-cache.service.js";

export { prisma };

/** Password used by every account the tests create (meets the 12+ character rule). */
export const TEST_PASSWORD = "Testing@1234";

let passwordHashPromise;
function testPasswordHash() {
  passwordHashPromise ??= hashPassword(TEST_PASSWORD);
  return passwordHashPromise;
}

let counter = 0;
/** Unique, lowercase key such as "al3k9x1" so test files never collide. */
export function uniqueKey(prefix) {
  counter += 1;
  return `${prefix}${counter}${Math.random().toString(36).slice(2, 6)}`.toLowerCase();
}

export function dateOnly(daysFromToday = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromToday));
}

export function isoDate(daysFromToday = 0) {
  return dateOnly(daysFromToday).toISOString().slice(0, 10);
}

export function currentSemester() {
  return prisma.semester.findFirstOrThrow({ where: { isCurrent: true } });
}

/**
 * Creates an isolated department with its own programs, inside the seeded faculty (FIST).
 * Each test file uses its own department, so single-holder rules (one HOD, one Coordinator…) never clash.
 */
export async function createDepartment(prefix) {
  const faculty = await prisma.academicFaculty.findFirstOrThrow({ where: { code: "FIST" } });
  const code = uniqueKey(prefix).toUpperCase().slice(0, 12);
  const department = await prisma.department.create({ data: { facultyId: faculty.id, code: `D${code}`, name: `Test Department ${code}` } });
  const programA = await prisma.program.create({ data: { departmentId: department.id, code: `PA${code}`, name: `Test Program A ${code}` } });
  const programB = await prisma.program.create({ data: { departmentId: department.id, code: `PB${code}`, name: `Test Program B ${code}` } });
  // The app caches departments and programs; refresh it so an API running in this process sees the new ones.
  invalidateReferenceCache();
  return { faculty, department, programA, programB };
}

/**
 * Creates an active account with the given roles.
 * roles: [{ roleCode, departmentId?, programId?, facultyId?, cacPosition? }]
 */
export async function createUser({ prefix = "user", fullName, roles, status = "ACTIVE", mustChangePassword = false }) {
  const key = uniqueKey(prefix);
  const user = await prisma.user.create({
    data: {
      email: `${key}@comsats.edu.pk`,
      employeeId: `T-${key}`.toUpperCase().slice(0, 30),
      fullName: fullName ?? `Test ${prefix} ${key}`,
      designation: "Lecturer",
      passwordHash: await testPasswordHash(),
      mustChangePassword,
      status,
    },
  });
  for (const role of roles) {
    await prisma.roleAssignment.create({
      data: {
        userId: user.id,
        roleCode: role.roleCode,
        facultyId: role.facultyId ?? null,
        departmentId: role.departmentId ?? null,
        programId: role.programId ?? null,
        cacPosition: role.cacPosition ?? null,
        startDate: dateOnly(-30),
      },
    });
  }
  return user;
}

/** Creates a course mapped to the given programs. */
export async function createCourse({ departmentId, prefix = "TC", theory = 3, lab = 0, programIds = [], semesterNumber = 5 }) {
  const digits = String(1000 + Math.floor(Math.random() * 8999));
  const code = `${prefix.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "TC"}${digits}`;
  return prisma.course.create({
    data: {
      departmentId,
      code,
      title: `Test course ${code}`,
      theoryCreditHours: theory,
      labCreditHours: lab,
      programCourses: { create: programIds.map((programId) => ({ programId, semesterNumber })) },
    },
  });
}

export async function createSection({ semesterId, programId, courseId, sectionCode = "5A" }) {
  return prisma.courseSection.create({ data: { semesterId, programId, courseId, sectionCode } });
}

export async function allocateDirectly({ sectionId, facultyMemberId, allocatedById }) {
  return prisma.courseAllocation.create({ data: { sectionId, facultyMemberId, allocatedById } });
}

export async function makeFocalPerson({ courseId, semesterId, focalPersonId, assignedById }) {
  return prisma.focalPersonAssignment.create({ data: { courseId, semesterId, focalPersonId, assignedById } });
}
