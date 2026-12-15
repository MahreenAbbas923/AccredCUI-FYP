// Rebuilds the TEST database and creates the Playwright test data.
// Runs BEFORE the test API starts (see playwright.e2e.config.js), so the API never caches data from a
// half-prepared database.
import "../setup/load-env.js";
import prepareE2eData from "../playwright/e2e/setup-data.js";

await prepareE2eData();
console.log("[e2e] Test database ready");
