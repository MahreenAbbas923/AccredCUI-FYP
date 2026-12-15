// Cypress – UI tests (ATC-47 – ATC-50): the Reports & Analytics screens in Google Chrome.
// Start them with "npm run test:ui-reports": scripts/run-cypress.js prepares the TEST database and starts
// a private copy of the app on ports 4100 (API) and 3100 (website) first.
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "cypress";

const DOWNLOADS = "reports/cypress/downloads";

export default defineConfig({
  downloadsFolder: DOWNLOADS,
  screenshotsFolder: "reports/cypress/screenshots",
  video: false,
  defaultCommandTimeout: 15_000,
  viewportWidth: 1366,
  viewportHeight: 900,
  e2e: {
    baseUrl: "http://localhost:3100",
    specPattern: "cypress/e2e/ui/**/*.cy.js",
    supportFile: "cypress/support/ui.js",
    setupNodeEvents(on) {
      on("task", {
        /** Name and first bytes of the newest downloaded file with this extension (or null). */
        latestDownload(extension) {
          if (!fs.existsSync(DOWNLOADS)) return null;
          const files = fs
            .readdirSync(DOWNLOADS)
            .filter((name) => name.endsWith(extension))
            .map((name) => ({ name, time: fs.statSync(path.join(DOWNLOADS, name)).mtimeMs }))
            .sort((a, b) => b.time - a.time);
          if (!files.length) return null;
          const header = fs.readFileSync(path.join(DOWNLOADS, files[0].name)).subarray(0, 5).toString("latin1");
          return { name: files[0].name, header };
        },
      });
    },
  },
});
