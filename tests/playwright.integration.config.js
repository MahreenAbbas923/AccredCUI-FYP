// Playwright – integration tests (ATC-35 – ATC-37, ATC-43, ATC-44).
// Each test file starts the real Express API inside the test process and calls it over HTTP with
// Playwright's API client, signing in as several roles one after another. No browser is used.
import { defineConfig } from "@playwright/test";
import "./setup/load-env.js"; // loads tests/.env and runs the safety guard

export default defineConfig({
  testDir: "./playwright/integration",
  testMatch: "**/*.spec.js",
  globalSetup: "./playwright/integration/global-setup.js", // rebuilds the accredcui_test database
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  reporter: [["list"], ["html", { outputFolder: "reports/playwright-integration", open: "never" }]],
  outputDir: "test-results/integration",
});
