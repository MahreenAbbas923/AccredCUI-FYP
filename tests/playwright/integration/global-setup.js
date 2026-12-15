// Runs once before the integration tests: checks the target and rebuilds the TEST database.
import "../../setup/load-env.js";
import { prepareDatabase } from "../../setup/prepare-database.js";

export default async function globalSetup() {
  const target = await prepareDatabase();
  console.log(`[setup] Test database ready: ${target.database} on ${target.host}`);
}
