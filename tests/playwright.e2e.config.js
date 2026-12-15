// Playwright – UI end-to-end tests (ATC-38 – ATC-40) in Google Chrome.
// Playwright starts its OWN copy of the app on ports 4100 (API) and 3100 (website), connected to the
// accredcui_test database, so the normal app on ports 3000/4000 is never touched.
import { defineConfig } from "@playwright/test";
import { FRONTEND_DIR, TESTS_DIR } from "./setup/load-env.js"; // also runs the safety guard

const API_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "./playwright/e2e",
  testMatch: "**/*.spec.js",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "reports/playwright-e2e", open: "never" }]],
  outputDir: "test-results/e2e",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: "chrome", // uses the Google Chrome already installed on this computer
    screenshot: "on",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      // First rebuild the test database and create the test data, then start the API on it.
      command: "node scripts/prepare-e2e.js && node --import ./setup/network-tolerance.js ../backend/src/server.js",
      cwd: TESTS_DIR,
      env: { ...process.env, PORT: String(API_PORT) },
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
    {
      // A production build of the same frontend code. (Next.js allows only one "next dev" per folder,
      // and the normal app may already be running one on port 3000.) BACKEND_URL points it at the test API.
      command: `npx next build && npx next start --port ${WEB_PORT}`,
      cwd: FRONTEND_DIR,
      env: { ...process.env, NODE_ENV: "production", BACKEND_URL: `http://localhost:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
