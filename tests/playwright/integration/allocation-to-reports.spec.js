// Integration testing (Playwright): Course Allocation (Module 4) -> Reports & Analytics (Module 7), through the real API.
//
// IT-03  The Coordinator allocates sections -> the HOD's Course Allocation report and Faculty Workload report
//        show exactly those allocations, including the 12 credit hour limit.
import { expect, test } from "@playwright/test";
import { createCourse, createDepartment, createSection, createUser, currentSemester } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

let hod;
let unallocatedCourse;

/** Finds a summary card value by its label. */
function card(report, label) {
  return report.summary.find((item) => item.label === label)?.value;
}

test.beforeAll(async () => {
  await startApi();
  const semester = await currentSemester();
  const org = await createDepartment("it3");
  const coordinator = await createUser({
    prefix: "it3.coord",
    roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
  });
  hod = await createUser({ prefix: "it3.hod", roles: [{ roleCode: "HOD", departmentId: org.department.id }] });
  const teacher = (name) => createUser({ prefix: "it3.t", fullName: name, roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] });
  const atLimit = await teacher("IT3 Teacher Full Load");
  const partLoad = await teacher("IT3 Teacher Part Load");
  await teacher("IT3 Teacher No Courses");

  const section = async (prefix, theory, lab = 0) => {
    const course = await createCourse({ departmentId: org.department.id, prefix, theory, lab, programIds: [org.programA.id] });
    return { course, section: await createSection({ semesterId: semester.id, programId: org.programA.id, courseId: course.id }) };
  };
  const six1 = await section("ITA", 6);
  const six2 = await section("ITB", 6);
  const four = await section("ITC", 3, 1);
  const three = await section("ITD", 3);
  unallocatedCourse = three.course;

  // Step 1 (Module 4): the Coordinator allocates three of the four sections through the API
  const coordinatorApi = await loginAs(coordinator, "COORDINATOR");
  for (const [{ section: target }, teacherId] of [
    [six1, atLimit.id],
    [six2, atLimit.id],
    [four, partLoad.id],
  ]) {
    const response = await coordinatorApi.put(`/api/sections/${target.id}/allocation`, { data: { facultyMemberId: teacherId } });
    expect(response.status()).toBe(200);
  }
});

test.afterAll(stopApi);

test.describe("IT-03: allocation -> Course Allocation report and Faculty Workload report", () => {
  test("ATC-43 the HOD's Course Allocation report counts 4 sections, 3 allocated, 1 not allocated (75%) and lists the open one", async () => {
    const hodApi = await loginAs(hod, "HOD");
    const response = await hodApi.get("/api/reports/allocation");
    expect(response.status()).toBe(200);
    const report = await response.json();
    expect(card(report, "Sections")).toBe(4);
    expect(card(report, "Allocated")).toBe(3);
    expect(card(report, "Not allocated")).toBe(1);
    expect(card(report, "Allocation rate")).toBe(75);

    const teachers = report.tables[0].rows.map((row) => row.teacher).filter(Boolean).sort();
    expect(teachers).toEqual(["IT3 Teacher Full Load", "IT3 Teacher Full Load", "IT3 Teacher Part Load"]);

    const open = await hodApi.get("/api/reports/allocation", { params: { status: "UNALLOCATED" } });
    expect(open.status()).toBe(200);
    const openRows = (await open.json()).tables[0].rows;
    expect(openRows).toHaveLength(1);
    expect(openRows[0]).toMatchObject({ course: unallocatedCourse.code, status: "Not allocated", teacher: null });
  });

  test("ATC-44 the Faculty Workload report shows 12 CH at the limit, 4 CH with 8 remaining, and a teacher with no courses (boundaries)", async () => {
    const hodApi = await loginAs(hod, "HOD");
    const response = await hodApi.get("/api/reports/workload");
    expect(response.status()).toBe(200);
    const report = await response.json();

    const rows = Object.fromEntries(report.tables[0].rows.map((row) => [row.teacher, row]));
    expect(rows["IT3 Teacher Full Load"]).toMatchObject({ sections: 2, creditHours: 12, remainingHours: 0, load: 100, status: "At the 12 CH limit" });
    expect(rows["IT3 Teacher Part Load"]).toMatchObject({ sections: 1, creditHours: 4, remainingHours: 8, load: 33, status: "Below the limit" });
    expect(rows["IT3 Teacher No Courses"]).toMatchObject({ sections: 0, creditHours: 0, remainingHours: 12, load: 0, status: "No courses" });

    expect(card(report, "Faculty members")).toBe(3);
    expect(card(report, "At the 12 CH limit")).toBe(1);
    expect(card(report, "Without courses")).toBe(1);

    const limitOnly = await hodApi.get("/api/reports/workload", { params: { status: "AT_LIMIT" } });
    expect((await limitOnly.json()).tables[0].rows.map((row) => row.teacher)).toEqual(["IT3 Teacher Full Load"]);
  });
});
