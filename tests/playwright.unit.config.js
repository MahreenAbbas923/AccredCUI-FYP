// Playwright Test – unit tests (ATC-01 – ATC-10).
// They call the backend's functions directly in Node.js: no browser, no server and no database.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./playwright/unit",
  testMatch: "**/*.spec.js",
  reporter: [["list"], ["html", { outputFolder: "reports/playwright-unit", open: "never" }]],
  outputDir: "test-results/unit",
});
