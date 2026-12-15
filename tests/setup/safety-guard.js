// Safety guard: the automated tests create, change and delete data.
// They may ONLY run against a dedicated test database whose name ends in "_test"
// (the Neon database "accredcui_test"), and never against the database the
// application itself uses (backend/.env). Anything else stops the run immediately.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const BACKEND_ENV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend/.env");

function parse(databaseUrl) {
  try {
    const url = new URL(databaseUrl);
    return { host: url.hostname, port: url.port, database: decodeURIComponent(url.pathname.replace(/^\//, "")) };
  } catch {
    return null;
  }
}

function applicationDatabase() {
  if (!fs.existsSync(BACKEND_ENV)) return null;
  const { DATABASE_URL } = dotenv.parse(fs.readFileSync(BACKEND_ENV));
  return DATABASE_URL ? parse(DATABASE_URL) : null;
}

export function assertTestDatabase(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error("[safety-guard] DATABASE_URL is not set. Create tests/.env from tests/.env.example.");
  }
  const target = parse(databaseUrl);
  if (!target) throw new Error("[safety-guard] DATABASE_URL is not a valid connection string.");

  const problems = [];
  if (!target.database.endsWith("_test")) problems.push(`database "${target.database}" does not end in "_test"`);
  const app = applicationDatabase();
  if (app && app.host === target.host && app.database === target.database) {
    problems.push("it is the same database the application uses (backend/.env)");
  }

  if (problems.length > 0) {
    throw new Error(`[safety-guard] Refusing to run tests: ${problems.join("; ")}. Tests only run on a dedicated *_test database.`);
  }
  return target;
}
