// Unit tests: Playwright Test (runs in Node.js, no browser) – CAC task overdue rule (backend/src/services/task-common.js)
// Rule: a task is overdue when its deadline has passed and it is not DONE.
import { expect, test } from "@playwright/test";
import { isOverdue } from "../../../backend/src/services/task-common.js";

const TODAY = new Date(Date.UTC(2026, 11, 10)); // 2026-12-10
const YESTERDAY = new Date(Date.UTC(2026, 11, 9));
const TOMORROW = new Date(Date.UTC(2026, 11, 11));

test.describe("CAC task overdue rule", () => {
  test("ATC-08 a task past its deadline that is not done is overdue", () => {
    expect(isOverdue({ status: "IN_PROGRESS", deadline: YESTERDAY }, TODAY)).toBe(true);
    expect(isOverdue({ status: "NOT_STARTED", deadline: YESTERDAY }, TODAY)).toBe(true);
  });

  test("ATC-09 a done task, or a task due today or later, is not overdue (boundary)", () => {
    expect(isOverdue({ status: "DONE", deadline: YESTERDAY }, TODAY)).toBe(false);
    expect(isOverdue({ status: "IN_PROGRESS", deadline: TODAY }, TODAY)).toBe(false); // due today: not yet late
    expect(isOverdue({ status: "IN_PROGRESS", deadline: TOMORROW }, TODAY)).toBe(false);
  });
});
