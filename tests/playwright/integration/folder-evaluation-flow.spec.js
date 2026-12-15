// Integration testing (Playwright): course allocation and focal person (Module 4) -> course folder (Module 5)
// -> HOD monitoring and evidence request (Module 5) -> focal person's evaluation list.
//
// IT-06  The Coordinator allocates a section and assigns a focal person to the course -> the teacher creates the
//        folder -> the HOD sees it at 0% and requests the missing evidence -> the focal person sees the folder.
import { expect, test } from "@playwright/test";
import { createCourse, createDepartment, createSection, createUser, currentSemester, prisma } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

let semester;
let coordinator;
let hod;
let teacher;
let focal;
let course;
let section;

test.beforeAll(async () => {
  await startApi();
  const org = await createDepartment("itf");
  const department = org.department.id;
  semester = await currentSemester();
  coordinator = await createUser({ prefix: "itf.coord", roles: [{ roleCode: "COORDINATOR", departmentId: department, programId: org.programA.id }] });
  hod = await createUser({ prefix: "itf.hod", roles: [{ roleCode: "HOD", departmentId: department }] });
  teacher = await createUser({ prefix: "itf.teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department }] });
  focal = await createUser({
    prefix: "itf.focal",
    roles: [
      { roleCode: "FACULTY_MEMBER", departmentId: department },
      { roleCode: "FOCAL_PERSON", departmentId: department },
    ],
  });
  course = await createCourse({ departmentId: department, prefix: "ITF", theory: 3, programIds: [org.programA.id] });
  section = await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: course.id });
});

test.afterAll(stopApi);

test.describe("IT-06: allocation and focal person -> folder -> HOD evidence request -> focal person", () => {
  test("ATC-110 a folder created by the teacher reaches the HOD's monitoring and the focal person's evaluation list", async () => {
    // Step 1: the Coordinator allocates the section and assigns the focal person
    const coordinatorApi = await loginAs(coordinator, "COORDINATOR");
    expect((await coordinatorApi.put(`/api/sections/${section.id}/allocation`, { data: { facultyMemberId: teacher.id } })).status()).toBe(200);
    expect((await coordinatorApi.put("/api/focal-assignments", { data: { courseId: course.id, semesterId: semester.id, focalPersonId: focal.id } })).status()).toBe(204);

    // Step 2: the teacher creates the course folder
    const teacherApi = await loginAs(teacher, "FACULTY_MEMBER");
    const created = await teacherApi.post("/api/folders", { data: { sectionId: section.id } });
    expect(created.status()).toBe(201);
    const folderId = (await created.json()).id;

    // Step 3: the HOD sees the folder at 0% and requests the 43 missing items
    const hodApi = await loginAs(hod, "HOD");
    expect(JSON.stringify(await (await hodApi.get("/api/folders/monitoring")).json())).toContain(folderId);
    const requested = await hodApi.post(`/api/folders/${folderId}/evidence-requests`, { data: { message: "Please complete the folder." } });
    expect(requested.status()).toBe(201);
    expect(await requested.json()).toEqual({ requested: true, missingItems: 43 });
    const reminder = await prisma.folderReminder.findFirstOrThrow({ where: { folderId, reminderType: "EVIDENCE_REQUEST" } });
    expect(reminder.sentById).toBe(hod.id);
    expect(reminder.missingItems).toHaveLength(43);

    // Step 4: the focal person sees the folder in the evaluation list and can open it
    const focalApi = await loginAs(focal, "FOCAL_PERSON");
    expect(JSON.stringify(await (await focalApi.get("/api/folders/assigned")).json())).toContain(folderId);
    const opened = await focalApi.get(`/api/folders/${folderId}`);
    expect(opened.status()).toBe(200);
    expect((await opened.json()).section.teacher.id).toBe(teacher.id);
  });
});
