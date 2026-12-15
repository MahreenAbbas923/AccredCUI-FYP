// Cypress – functional API tests (ATC-11 – ATC-24, ATC-41, 42, 45, 46) and business rules /
// decision-table tests (ATC-25 – ATC-34).
// Before the run, scripts/api-test-server.js is started in its own Node.js process: it rebuilds the
// accredcui_test database and starts the real AccredCUI API on port 4200. The tests call the API with
// cy.request, and use the "make" and "db" tasks to create test data and check what was saved.
import { fork } from "node:child_process";
import { defineConfig } from "cypress";

const API_PORT = 4200; // also in cypress/support/api.js

function startTestServer() {
  const child = fork("scripts/api-test-server.js", [String(API_PORT)], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
  const pending = new Map();
  let nextId = 0;
  const ready = new Promise((resolve, reject) => {
    child.on("message", (message) => {
      if (message.ready) {
        console.log(`[cypress] Test database ready: ${message.database} on ${message.host}; test API on port ${message.port}`);
        resolve();
        return;
      }
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error));
      else request.resolve(message.value);
    });
    child.on("exit", (code) => reject(new Error(`Test API server stopped (exit code ${code})`)));
  });
  const send = (type, payload) =>
    new Promise((resolve, reject) => {
      nextId += 1;
      pending.set(nextId, { resolve, reject });
      child.send({ id: nextId, type, payload });
    });
  return { child, ready, send };
}

export default defineConfig({
  video: false,
  screenshotOnRunFailure: false,
  defaultCommandTimeout: 30_000,
  requestTimeout: 60_000,
  responseTimeout: 60_000,
  taskTimeout: 120_000,
  e2e: {
    specPattern: ["cypress/e2e/api/**/*.cy.js", "cypress/e2e/business-rules/**/*.cy.js"],
    supportFile: "cypress/support/api.js",
    async setupNodeEvents(on, config) {
      const server = startTestServer();
      await server.ready;
      process.on("exit", () => server.child.kill());
      on("after:run", () => server.child.kill());
      on("task", {
        make: (payload) => server.send("make", payload),
        db: (payload) => server.send("db", payload),
      });
      return config;
    },
  },
});
