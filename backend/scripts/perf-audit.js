import { prisma } from "../src/config/prisma.js";
import { currentAssignmentWhere, findUserWithCurrentAssignments } from "../src/repositories/user.repository.js";
import { loadAuthContext } from "../src/services/auth.service.js";
import { getDashboard } from "../src/services/dashboard.service.js";
import { getReport } from "../src/services/report.service.js";

const roleCode = process.argv[2] ?? "UNIVERSITY_ADMIN";
const RUNS = 5;

async function time(task) {
  const started = performance.now();
  await task();
  return performance.now() - started;
}

async function median(task, runs = RUNS) {
  const results = [];
  for (let index = 0; index < runs; index += 1) results.push(await time(task));
  return results.sort((first, second) => first - second)[Math.floor(runs / 2)];
}

async function previousAuthContext(userId) {
  const user = await findUserWithCurrentAssignments(userId);
  await prisma.rolePermission.findMany({ where: { roleCode }, select: { permissionCode: true } });
  return user;
}

const rows = [];
const record = async (label, measurement) => {
  try {
    rows.push([label, `${Math.round(await measurement)} ms`]);
  } catch (error) {
    rows.push([label, `failed: ${error.message}`]);
  }
};

await record("First query (connect, Neon wake-up if idle)", time(() => prisma.$queryRaw`SELECT 1`));
await record("Database round trip (median)", median(() => prisma.$queryRaw`SELECT 1`));

const assignment = await prisma.roleAssignment.findFirst({ where: currentAssignmentWhere({ roleCode, user: { status: "ACTIVE", deletedAt: null } }) });
if (!assignment) {
  console.log(`No active ${roleCode} assignment found. Pass a role code, for example: npm run perf:audit -- HOD`);
} else {
  const user = await prisma.user.findUnique({ where: { id: assignment.userId }, select: { id: true, tokenVersion: true } });
  const args = { userId: user.id, roleCode, tokenVersion: user.tokenVersion };
  await loadAuthContext(args);
  await record("Auth per request, previous query pattern", median(() => previousAuthContext(user.id)));
  await record("Auth per request, optimized", median(() => loadAuthContext(args)));
  const auth = await loadAuthContext(args);
  await record("Dashboard data", median(() => getDashboard(auth), 3));
  if (auth.permissions.has("reports.view")) {
    await record("Reports: overview", median(() => getReport(auth, "overview", {}), 3));
    await record("Reports: folder completion", median(() => getReport(auth, "folders", {}), 3));
  }
}

console.log(`\nAccredCUI performance audit (${roleCode}, read-only)\n`);
for (const [label, value] of rows) console.log(`${label.padEnd(48)} ${value}`);
await prisma.$disconnect();
