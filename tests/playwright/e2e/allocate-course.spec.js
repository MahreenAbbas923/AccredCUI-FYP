// UI end-to-end test: course allocation across two roles in a real Chrome browser (Modules 4 and 1)
// Coordinator allocates a section on the Course Allocation page -> the teacher sees it on My Courses.
import { expect, test } from "@playwright/test";
import { e2eData, signIn } from "./helpers.js";

test("ATC-40 Coordinator allocates a section in the UI and the teacher sees it under My Courses", async ({ browser }) => {
  const { coordinator, teacher, course, sectionLabel } = e2eData();

  // Coordinator: Course Allocation -> Allocate -> choose the teacher -> Allocate
  const coordinatorContext = await browser.newContext();
  const coordinatorPage = await coordinatorContext.newPage();
  await signIn(coordinatorPage, { email: coordinator.email, role: "COORDINATOR" });
  await expect(coordinatorPage).toHaveURL(/\/dashboard/);

  await coordinatorPage.goto("/allocations");
  const row = coordinatorPage.getByRole("row").filter({ hasText: course.code }).filter({ hasText: sectionLabel });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Allocate" }).click();

  const dialog = coordinatorPage.getByRole("dialog");
  await expect(dialog.getByText("Allocate course")).toBeVisible();
  await dialog.getByRole("radio", { name: new RegExp(teacher.fullName) }).check();
  await dialog.getByRole("button", { name: "Allocate" }).click();

  await expect(dialog).toBeHidden();
  await expect(row).toContainText(teacher.fullName);
  await coordinatorPage.screenshot({ path: "reports/screenshots/ATC-40-coordinator-allocated.png", fullPage: true });
  await coordinatorContext.close();

  // Teacher: signs in separately and opens My Courses
  const teacherContext = await browser.newContext();
  const teacherPage = await teacherContext.newPage();
  await signIn(teacherPage, { email: teacher.email, role: "FACULTY_MEMBER" });
  await expect(teacherPage).toHaveURL(/\/dashboard/);

  await teacherPage.goto("/my-courses");
  const myCourseRow = teacherPage.getByRole("row").filter({ hasText: sectionLabel });
  await expect(myCourseRow.getByText(course.code, { exact: true })).toBeVisible();
  await expect(myCourseRow.getByText(course.title, { exact: true })).toBeVisible();
  await teacherPage.screenshot({ path: "reports/screenshots/ATC-40-teacher-my-courses.png", fullPage: true });
  await teacherContext.close();
});
