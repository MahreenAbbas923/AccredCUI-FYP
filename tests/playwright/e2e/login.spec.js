// UI end-to-end tests: sign-in screen in a real Chrome browser (Module 1)
import { expect, test } from "@playwright/test";
import { e2eData, signIn } from "./helpers.js";

test("ATC-38 signs in through the login page and opens the role's dashboard", async ({ page }) => {
  const { coordinator } = e2eData();

  await signIn(page, { email: coordinator.email, role: "COORDINATOR" });

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText(coordinator.fullName).first()).toBeVisible();
  await expect(page.getByText("Coordinator").first()).toBeVisible();
});

test("ATC-39 shows an error on the login page for a wrong password and stays signed out", async ({ page }) => {
  const { coordinator } = e2eData();

  await signIn(page, { email: coordinator.email, password: "WrongPass@123", role: "COORDINATOR" });

  await expect(page.getByText("The email, password or role is incorrect")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
