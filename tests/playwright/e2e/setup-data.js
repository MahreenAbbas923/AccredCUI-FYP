// Rebuilds the TEST database and creates the people and course the browser tests use.
// Called by scripts/prepare-e2e.js before the test API starts (see playwright.e2e.config.js).
import fs from "node:fs";
import path from "node:path";
import { TESTS_DIR } from "../../setup/load-env.js";
import { prepareDatabase } from "../../setup/prepare-database.js";

export const E2E_DATA_FILE = path.join(TESTS_DIR, "reports", "e2e-data.json");

export default async function globalSetup() {
  await prepareDatabase();

  const { createCourse, createDepartment, createSection, createUser, currentSemester, prisma } = await import("../../helpers/fixtures.js");
  try {
    const org = await createDepartment("e2e");
    const semester = await currentSemester();
    const coordinator = await createUser({
      prefix: "e2e.coord",
      fullName: "E2E Coordinator",
      roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
    });
    const teacher = await createUser({
      prefix: "e2e.teacher",
      fullName: "E2E Teacher",
      roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }],
    });
    const course = await createCourse({ departmentId: org.department.id, prefix: "EE", theory: 3, lab: 1, programIds: [org.programA.id] });
    await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: course.id, sectionCode: "5A" });

    fs.mkdirSync(path.dirname(E2E_DATA_FILE), { recursive: true });
    fs.writeFileSync(
      E2E_DATA_FILE,
      JSON.stringify(
        {
          coordinator: { email: coordinator.email, fullName: coordinator.fullName },
          teacher: { email: teacher.email, fullName: teacher.fullName },
          course: { code: course.code, title: course.title },
          sectionLabel: `${org.programA.code}-5A`,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}
