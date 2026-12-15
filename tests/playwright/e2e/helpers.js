import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const DATA_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "reports", "e2e-data.json");

/** People and course created by e2e/global-setup.js in the TEST database. */
export function e2eData() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

export const TEST_PASSWORD = "Testing@1234";

/** Fills in and submits the real sign-in form. */
export async function signIn(page, { email, password = TEST_PASSWORD, role }) {
  await page.goto("/login");
  await page.getByPlaceholder("name@comsats.edu.pk").fill(email);
  await page.locator('input[type="password"]').fill(password);
  const roleSelect = page.getByRole("combobox");
  await expect(roleSelect.locator(`option[value="${role}"]`)).toHaveCount(1); // roles loaded from the API
  await roleSelect.selectOption(role);
  await page.getByRole("button", { name: "Sign in" }).click();
}
