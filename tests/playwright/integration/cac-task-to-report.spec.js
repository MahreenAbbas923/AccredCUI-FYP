// Integration testing (Playwright): CAC workflow (Module 2) from task assignment to the CAC report.
//
// IT-02  CAC Head assigns a task -> the CAC Member sees it in My Tasks and updates progress
//        (50% then done) -> the CAC report reflects the completed task for that member.
import { expect, test } from "@playwright/test";
import { createCourse, createDepartment, createUser, isoDate, prisma } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

let course;
let cacHead;
let member;

test.beforeAll(async () => {
  await startApi();
  const org = await createDepartment("itc");
  course = await createCourse({ departmentId: org.department.id, prefix: "ITC", programIds: [org.programA.id] });
  cacHead = await createUser({ prefix: "itc.head", roles: [{ roleCode: "CAC_HEAD", departmentId: org.department.id }] });
  member = await createUser({
    prefix: "itc.member",
    roles: [{ roleCode: "CAC_MEMBER", departmentId: org.department.id, cacPosition: "MEMBER" }],
  });
});

test.afterAll(stopApi);

test.describe("IT-02: CAC task -> member progress -> CAC report", () => {
  test("ATC-36 a task assigned by the CAC Head and completed by the member appears as done in the CAC report", async () => {
    // Step 1: CAC Head assigns the task
    const headApi = await loginAs(cacHead, "CAC_HEAD");
    const created = await headApi.post("/api/cac/tasks", {
      data: { taskType: "PREPARE_CDF", courseId: course.id, assignedToId: member.id, deadline: isoDate(10), priority: "HIGH", note: "Integration test task" },
    });
    expect(created.status()).toBe(201);

    // Step 2: the member sees it in My Tasks
    const memberApi = await loginAs(member, "CAC_MEMBER");
    const myTasks = await memberApi.get("/api/cac/my-tasks");
    expect(myTasks.status()).toBe(200);
    const items = (await myTasks.json()).items;
    expect(items).toHaveLength(1);
    const taskId = items[0].id;

    // Step 3: the member reports 50%, then finishes it
    const progress = (status, value) => memberApi.patch(`/api/cac/my-tasks/${taskId}/status`, { data: { status, progress: value } });
    expect((await progress("IN_PROGRESS", 50)).status()).toBe(200);
    expect((await progress("DONE", 100)).status()).toBe(200);

    // Step 4: the CAC report shows the department's task as done, on time, for this member
    const report = await headApi.get("/api/cac/reports");
    expect(report.status()).toBe(200);
    const body = await report.json();
    expect(body.totals).toMatchObject({ all: 1, done: 1, open: 0, completionRate: 100, onTimeRate: 100 });
    expect(body.byMember).toContainEqual(expect.objectContaining({ userId: member.id, all: 1, done: 1 }));

    // Every change is kept in the task history
    const history = await prisma.cacTaskUpdate.findMany({ where: { taskId }, orderBy: { createdAt: "asc" } });
    expect(history.map(({ status, progress: value }) => `${status}:${value}`)).toEqual(expect.arrayContaining(["IN_PROGRESS:50", "DONE:100"]));
  });
});
