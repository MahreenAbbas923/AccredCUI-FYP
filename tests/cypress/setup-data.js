// Creates the people, courses and sections the Cypress tests use, in the TEST database only.
// Runs once per Cypress run (from scripts/run-cypress.js), after the database is rebuilt and
// BEFORE the app starts, so the app's cached list of departments and programs includes them.
import fs from "node:fs";
import path from "node:path";
import { TESTS_DIR } from "../setup/load-env.js";

export const CYPRESS_DATA_FILE = path.join(TESTS_DIR, "reports", "cypress-data.json");

export async function createCypressData() {
  const { allocateDirectly, createCourse, createDepartment, createSection, createUser, currentSemester, prisma } = await import("../helpers/fixtures.js");
  try {
    const org = await createDepartment("cy");
    const semester = await currentSemester();
    const hod = await createUser({ prefix: "cy.hod", fullName: "Cypress HOD", roles: [{ roleCode: "HOD", departmentId: org.department.id }] });
    const coordinator = await createUser({
      prefix: "cy.coord",
      fullName: "Cypress Coordinator",
      roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
    });
    const teacher = await createUser({ prefix: "cy.teacher", fullName: "Cypress Teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] });

    const allocatedCourse = await createCourse({ departmentId: org.department.id, prefix: "CYA", theory: 3, lab: 1, programIds: [org.programA.id] });
    const openCourse = await createCourse({ departmentId: org.department.id, prefix: "CYB", theory: 3, programIds: [org.programA.id] });
    const allocatedSection = await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: allocatedCourse.id, sectionCode: "5A" });
    await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: openCourse.id, sectionCode: "5B" });
    await allocateDirectly({ sectionId: allocatedSection.id, facultyMemberId: teacher.id, allocatedById: coordinator.id });

    const data = {
      hod: { email: hod.email, fullName: hod.fullName },
      teacher: { email: teacher.email, fullName: teacher.fullName },
      allocatedCourse: { code: allocatedCourse.code },
      openCourse: { code: openCourse.code },
    };
    fs.mkdirSync(path.dirname(CYPRESS_DATA_FILE), { recursive: true });
    fs.writeFileSync(CYPRESS_DATA_FILE, JSON.stringify(data, null, 2));
    return data;
  } finally {
    await prisma.$disconnect();
  }
}
