// Integration testing (Playwright): new faculty account (Module 1) -> temporary password (Module 2)
// -> course allocation (Module 4) -> My Courses (Module 4/5).
//
// IT-04  The University Admin creates a faculty account -> the teacher signs in with the temporary password and is
//        made to change it -> the Coordinator allocates a section to the new teacher -> the teacher sees the course.
import { expect, test } from "@playwright/test";
import { createCourse, createDepartment, createSection, createUser, currentSemester, prisma, uniqueKey } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

const NEW_PASSWORD = "MyOwnPass@2026";
let org;
let admin;
let coordinator;
let course;
let section;

test.beforeAll(async () => {
  await startApi();
  org = await createDepartment("ita");
  const semester = await currentSemester();
  admin = await createUser({ prefix: "ita.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] });
  coordinator = await createUser({ prefix: "ita.coord", roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }] });
  course = await createCourse({ departmentId: org.department.id, prefix: "ITA", theory: 3, programIds: [org.programA.id] });
  section = await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: course.id });
});

test.afterAll(stopApi);

test.describe("IT-04: new account -> temporary password -> allocation -> My Courses", () => {
  test("ATC-108 a faculty account created by the admin can sign in, must change the temporary password, and then sees the allocated course", async () => {
    // Step 1: the University Admin creates the account and receives a one-time temporary password
    const key = uniqueKey("ita.new");
    const email = `${key}@comsats.edu.pk`;
    const adminApi = await loginAs(admin, "UNIVERSITY_ADMIN");
    const created = await adminApi.post("/api/accounts/faculty", {
      data: {
        fullName: "Integration New Teacher",
        designation: "Lecturer",
        specialization: "Software Engineering",
        joiningDate: "2025-02-01",
        email,
        employeeId: `T-${key}`.slice(0, 30),
        scopeId: org.department.id,
      },
    });
    expect(created.status()).toBe(201);
    const { temporaryPassword } = await created.json();
    const teacher = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(teacher.mustChangePassword).toBe(true);

    // Step 2: the teacher signs in with the temporary password and is blocked until it is changed
    const tempApi = await loginAs({ email }, "FACULTY_MEMBER", temporaryPassword);
    expect((await tempApi.get("/api/my-courses")).status()).toBe(403);
    const changed = await tempApi.post("/api/auth/change-password", { data: { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD } });
    expect(changed.status()).toBe(204);

    // Step 3: the Coordinator allocates the section to the new teacher
    const coordinatorApi = await loginAs(coordinator, "COORDINATOR");
    const allocated = await coordinatorApi.put(`/api/sections/${section.id}/allocation`, { data: { facultyMemberId: teacher.id } });
    expect(allocated.status()).toBe(200);

    // Step 4: the teacher signs in with the new password and sees the course under My Courses
    const teacherApi = await loginAs({ email }, "FACULTY_MEMBER", NEW_PASSWORD);
    const myCourses = await teacherApi.get("/api/my-courses");
    expect(myCourses.status()).toBe(200);
    expect(JSON.stringify(await myCourses.json())).toContain(course.code);
  });
});
