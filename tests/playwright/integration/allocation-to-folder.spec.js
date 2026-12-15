// Integration testing (Playwright): data flows across Course Allocation (Module 4), Course Folders (Module 5)
// and the audit trail (Module 1), using the real API for every step.
//
// IT-01  Coordinator allocates a section -> the teacher sees it in My Courses -> the teacher creates
//        the course folder -> the HOD sees that folder in Folder Monitoring.
import { expect, test } from "@playwright/test";
import { createCourse, createDepartment, createUser, currentSemester, prisma } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

let org;
let semester;
let course;
let section;
let admin;
let coordinator;
let teacher;
let hod;
let folderId;

test.beforeAll(async () => {
  await startApi();
  org = await createDepartment("int");
  semester = await currentSemester();
  admin = await createUser({ prefix: "int.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] });
  coordinator = await createUser({
    prefix: "int.coord",
    roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
  });
  teacher = await createUser({ prefix: "int.teacher", fullName: "Test Integration Teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] });
  hod = await createUser({ prefix: "int.hod", roles: [{ roleCode: "HOD", departmentId: org.department.id }] });
  course = await createCourse({ departmentId: org.department.id, prefix: "INT", theory: 3, lab: 1, programIds: [org.programA.id] });
});

test.afterAll(stopApi);

test.describe.serial("IT-01: allocation -> My Courses -> course folder -> folder monitoring", () => {
  test("ATC-35 a course allocated by the Coordinator reaches the teacher, the teacher's folder and the HOD's monitoring view", async () => {
    // Step 1: Coordinator creates section 5A and allocates it to the teacher
    const coordinatorApi = await loginAs(coordinator, "COORDINATOR");
    const sections = await coordinatorApi.post("/api/sections", {
      data: { semesterId: semester.id, programId: org.programA.id, courseId: course.id, sectionCodes: "5A" },
    });
    expect(sections.status()).toBe(201);
    section = await prisma.courseSection.findFirstOrThrow({ where: { courseId: course.id, sectionCode: "5A" } });

    const allocation = await coordinatorApi.put(`/api/sections/${section.id}/allocation`, { data: { facultyMemberId: teacher.id } });
    expect(allocation.status()).toBe(200);

    // Step 2: the teacher sees the section under My Courses with its 4 credit hours
    const teacherApi = await loginAs(teacher, "FACULTY_MEMBER");
    const myCourses = await teacherApi.get("/api/my-courses");
    expect(myCourses.status()).toBe(200);
    const myCoursesBody = await myCourses.json();
    expect(myCoursesBody.items).toEqual([
      expect.objectContaining({ id: section.id, label: `${org.programA.code}-5A`, course: expect.objectContaining({ code: course.code }) }),
    ]);
    expect(myCoursesBody.workload.totalHours).toBe(4);

    // Step 3: the teacher creates the course folder for that section
    const folder = await teacherApi.post("/api/folders", { data: { sectionId: section.id } });
    expect(folder.status()).toBe(201);
    folderId = (await folder.json()).id;

    // Step 4: the HOD of the department sees the teacher's folder at 0% in Folder Monitoring
    const hodApi = await loginAs(hod, "HOD");
    const monitoring = await hodApi.get("/api/folders/monitoring");
    expect(monitoring.status()).toBe(200);
    const row = (await monitoring.json()).items.find((item) => item.sectionId === section.id);
    expect(row).toMatchObject({
      folderId,
      course: expect.objectContaining({ code: course.code }),
      teacher: expect.objectContaining({ id: teacher.id }),
      progress: expect.objectContaining({ percent: 0, required: 43, missingCount: 43 }),
    });
  });

  test("ATC-37 every step is recorded in the audit log with the user who did it", async () => {
    const adminApi = await loginAs(admin, "UNIVERSITY_ADMIN");

    const allocated = await adminApi.get("/api/admin/audit-logs", { params: { action: "COURSE_ALLOCATED", pageSize: 100 } });
    expect(allocated.status()).toBe(200);
    expect((await allocated.json()).items).toContainEqual(
      expect.objectContaining({ action: "COURSE_ALLOCATED", entityId: section.id, actor: expect.objectContaining({ id: coordinator.id }) }),
    );

    const folderCreated = await adminApi.get("/api/admin/audit-logs", { params: { action: "FOLDER_CREATED", pageSize: 100 } });
    expect((await folderCreated.json()).items).toContainEqual(
      expect.objectContaining({ action: "FOLDER_CREATED", entityId: folderId, actor: expect.objectContaining({ id: teacher.id }) }),
    );
  });
});
