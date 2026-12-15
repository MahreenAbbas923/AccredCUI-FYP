// Prepares the TEST database before a run:
//   1. safety guard (local *_test database only)
//   2. apply the project's existing Prisma migrations (prisma migrate deploy)
//   3. empty all tables
//   4. run the project's own seed script (roles, permissions, CS department, programs, current semester)
//   5. move the current semester's dates around today so date rules behave the same on any day
import { spawnSync } from "node:child_process";
import path from "node:path";
import { BACKEND_DIR, TESTS_DIR } from "./load-env.js";
import { assertTestDatabase } from "./safety-guard.js";

const PRISMA_CLI = path.join(BACKEND_DIR, "node_modules", "prisma", "build", "index.js");
const SCHEMA = path.join(BACKEND_DIR, "prisma", "schema.prisma");
const SEED_SCRIPT = path.join(BACKEND_DIR, "prisma", "seed.js");

function run(label, args) {
  const result = spawnSync(process.execPath, args, { cwd: TESTS_DIR, env: process.env, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`[prepare-database] ${label} failed:\n${result.stdout}\n${result.stderr}`);
  }
}

/** Repeats a step that failed only because Neon could not be reached (it may be waking up, or the network dropped). */
async function withRetry(label, step, attempts = 4) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await step();
    } catch (error) {
      const unreachable = /P1001|Can't reach database server|ETIMEDOUT|ECONNRESET|ENOTFOUND/.test(String(error?.message ?? error));
      if (!unreachable || attempt === attempts) throw error;
      console.warn(`[prepare-database] ${label}: Neon could not be reached (attempt ${attempt} of ${attempts}); trying again in 10 seconds…`);
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
  }
}

function dateOnly(daysFromToday) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromToday));
}

export async function prepareDatabase() {
  const target = assertTestDatabase(process.env.DATABASE_URL);

  await withRetry("prisma migrate deploy", () => run("prisma migrate deploy", [PRISMA_CLI, "migrate", "deploy", "--schema", SCHEMA]));

  const { prisma } = await import("../../backend/src/config/prisma.js");
  try {
    assertTestDatabase(process.env.DATABASE_URL);
    const tables = await withRetry("list tables", () => prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
    const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(", ");

    // Neon is a cloud database: a short network delay can make one seed transaction time out.
    // The whole step (empty + seed) is then repeated (up to 3 times), so the run still starts from a clean state.
    for (let attempt = 1; ; attempt += 1) {
      try {
        if (list) await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
        run("seed", [SEED_SCRIPT]);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        console.warn(`[prepare-database] Seed did not finish (network delay to Neon, attempt ${attempt} of 3); emptying the tables and trying again in 10 seconds…`);
        await new Promise((resolve) => setTimeout(resolve, 10000));
      }
    }

    await prisma.semester.updateMany({
      where: { isCurrent: true },
      data: { startDate: dateOnly(-90), endDate: dateOnly(60), cdfDeadline: null, folderDeadline: dateOnly(30) },
    });
  } finally {
    await prisma.$disconnect();
  }

  return target;
}
