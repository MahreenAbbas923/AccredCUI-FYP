// Loads tests/.env before any application module is imported, then checks it with the safety guard.
// Values already set in the environment are kept (dotenv does not override them).
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { assertTestDatabase } from "./safety-guard.js";

export const TESTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BACKEND_DIR = path.resolve(TESTS_DIR, "..", "backend");
export const FRONTEND_DIR = path.resolve(TESTS_DIR, "..", "frontend");

dotenv.config({ path: path.join(TESTS_DIR, ".env"), quiet: true });
process.env.NODE_ENV = "test";

assertTestDatabase(process.env.DATABASE_URL);
