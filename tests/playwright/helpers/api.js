// Starts the real AccredCUI API (Express) inside the test process and signs users in over HTTP
// with Playwright's API client. Used by the Playwright integration tests.
import { once } from "node:events";
import { request } from "@playwright/test";
import { createApp } from "../../../backend/src/app.js";
import "../../setup/network-tolerance.js";
import { TEST_PASSWORD } from "../../helpers/fixtures.js";

let server;
let baseURL;
const contexts = [];

/** Starts the API on a free port. Call in test.beforeAll. */
export async function startApi() {
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseURL = `http://127.0.0.1:${server.address().port}`;
  return baseURL;
}

/** Stops the API and closes every signed-in client. Call in test.afterAll. */
export async function stopApi() {
  await Promise.all(contexts.splice(0).map((context) => context.dispose()));
  if (server) await new Promise((resolve) => server.close(resolve));
}

/** Signs in through POST /api/auth/login and returns a client that keeps that user's session cookie. */
export async function loginAs(user, role, password = TEST_PASSWORD) {
  const client = await request.newContext({ baseURL });
  contexts.push(client);
  const response = await client.post("/api/auth/login", { data: { email: user.email, password, role } });
  if (response.status() !== 200) {
    throw new Error(`Login as ${user.email} (${role}) failed: ${response.status()} ${await response.text()}`);
  }
  return client;
}
