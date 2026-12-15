// Test API server for the Cypress API and business-rule tests (started by cypress.api.config.js).
// Runs in its own Node.js process, like a real server:
//  1. rebuilds the accredcui_test database (safety guard included);
//  2. starts the real AccredCUI API (Express) on the given port;
//  3. answers requests from Cypress (over the process channel) to create test data ("make")
//     or to read what the API saved ("db"). Because the data is created in the same process as the API,
//     the API sees new departments and programs immediately.
import "../setup/load-env.js";
import "../setup/network-tolerance.js";
import { once } from "node:events";
import { prepareDatabase } from "../setup/prepare-database.js";

const PORT = Number(process.argv[2] ?? 4200);

const target = await prepareDatabase();
const { createApp } = await import("../../backend/src/app.js");
const fixtures = await import("../helpers/fixtures.js");
const { prisma } = fixtures;

// The set-up above closed its database connection; open the API's connection now, retrying while Neon wakes up
// or the network recovers, so the first test does not fail with "Can't reach database server".
for (let attempt = 1; ; attempt += 1) {
  try {
    await prisma.$queryRaw`SELECT 1`;
    break;
  } catch (error) {
    if (attempt === 6) throw error;
    console.warn(`[test-api] Neon could not be reached (attempt ${attempt} of 6); trying again in 5 seconds…`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
const BUILDERS = {
  allocateDirectly: fixtures.allocateDirectly,
  createCourse: fixtures.createCourse,
  createDepartment: fixtures.createDepartment,
  createSection: fixtures.createSection,
  createUser: fixtures.createUser,
  currentSemester: fixtures.currentSemester,
  makeFocalPerson: fixtures.makeFocalPerson,
};

async function handle({ type, payload }) {
  if (type === "make") {
    if (!BUILDERS[payload.name]) throw new Error(`Unknown test data builder: ${payload.name}`);
    return BUILDERS[payload.name](payload.args);
  }
  if (type === "db") return prisma[payload.model][payload.method](payload.args);
  throw new Error(`Unknown request: ${type}`);
}

process.on("message", async ({ id, type, payload }) => {
  try {
    const value = await handle({ type, payload });
    process.send({ id, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
  } catch (error) {
    process.send({ id, error: `${error.name}: ${String(error.message).trim()}`.slice(0, 2000) });
  }
});
process.on("disconnect", () => process.exit(0)); // Cypress finished

const server = (await import("node:http")).createServer(createApp());
server.listen(PORT, "127.0.0.1");
await once(server, "listening");
process.send({ ready: true, database: target.database, host: target.host, port: PORT });
