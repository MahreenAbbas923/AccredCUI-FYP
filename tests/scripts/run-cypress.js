// Runs the Cypress UI tests (cypress/e2e/ui) against a private copy of AccredCUI.
//  1. rebuilds the Neon TEST database (safety guard included) and creates the Cypress test data;
//  2. starts the backend on port 4100 and a production build of the frontend on port 3100;
//  3. runs Cypress in Google Chrome ("--open" opens the interactive Cypress app instead);
//  4. stops both servers. The normal app on ports 3000/4000 is never touched.
import { spawn, spawnSync } from "node:child_process";
import { FRONTEND_DIR, TESTS_DIR } from "../setup/load-env.js";
import { prepareDatabase } from "../setup/prepare-database.js";
import { createCypressData } from "../cypress/setup-data.js";

const API_PORT = 4100;
const WEB_PORT = 3100;
const interactive = process.argv.includes("--open");
const children = [];

function start(label, command, options) {
  const child = spawn(command, { shell: true, stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.env.CYPRESS_SERVER_LOGS && process.stdout.write(`[${label}] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[${label}] ${chunk}`));
  children.push(child);
  return child;
}

function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
}

async function waitFor(url, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

let exitCode = 1;
try {
  console.log("[cypress] Preparing the test database…");
  await prepareDatabase();
  await createCypressData();

  console.log(`[cypress] Starting the test API on ${API_PORT} and building the website for ${WEB_PORT}…`);
  start("api", "node --import ./setup/network-tolerance.js ../backend/src/server.js", { cwd: TESTS_DIR, env: { ...process.env, PORT: String(API_PORT) } });
  start("web", `npx next build && npx next start --port ${WEB_PORT}`, {
    cwd: FRONTEND_DIR,
    env: { ...process.env, NODE_ENV: "production", BACKEND_URL: `http://localhost:${API_PORT}` },
  });
  await waitFor(`http://localhost:${API_PORT}/api/health`, 60_000);
  await waitFor(`http://localhost:${WEB_PORT}/login`, 300_000);

  console.log("[cypress] App ready. Running Cypress…");
  const config = ["--config-file", "cypress.ui.config.js"];
  const args = interactive ? ["cypress", "open", "--e2e", "--browser", "chrome", ...config] : ["cypress", "run", "--browser", "chrome", ...config];
  exitCode = spawnSync("npx", args, { cwd: TESTS_DIR, stdio: "inherit", shell: true }).status ?? 1;
} catch (error) {
  console.error(error.message);
} finally {
  stopAll();
}
process.exit(exitCode);
