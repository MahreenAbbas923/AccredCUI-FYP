// Integration testing (Playwright): role permission matrix (Module 1, University Admin) -> access control of
// another module (Module 7, Reports & Analytics).
//
// IT-05  The admin removes "View reports" from the Coordinator role -> a Coordinator who is already signed in is
//        refused at once -> the admin gives the permission back -> the Coordinator can open reports again.
import { expect, test } from "@playwright/test";
import { createDepartment, createUser } from "../../helpers/fixtures.js";
import { loginAs, startApi, stopApi } from "../helpers/api.js";

let admin;
let coordinator;

test.beforeAll(async () => {
  await startApi();
  const org = await createDepartment("itp");
  admin = await createUser({ prefix: "itp.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] });
  coordinator = await createUser({ prefix: "itp.coord", roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }] });
});

test.afterAll(stopApi);

test.describe("IT-05: permission matrix -> access to reports", () => {
  test("ATC-109 a permission removed by the admin takes effect immediately and comes back when restored", async () => {
    const adminApi = await loginAs(admin, "UNIVERSITY_ADMIN");
    const coordinatorApi = await loginAs(coordinator, "COORDINATOR");
    expect((await coordinatorApi.get("/api/reports/catalog")).status()).toBe(200);

    const matrix = await (await adminApi.get("/api/admin/permissions")).json();
    const original = matrix.grants.COORDINATOR;
    expect(original).toContain("reports.view");

    try {
      // Step 1: the admin removes "reports.view" from the Coordinator role
      const removed = await adminApi.put("/api/admin/permissions/COORDINATOR", { data: { permissionCodes: original.filter((code) => code !== "reports.view") } });
      expect(removed.status()).toBe(200);

      // Step 2: the Coordinator, still signed in, is refused at once
      const refused = await coordinatorApi.get("/api/reports/catalog");
      expect(refused.status()).toBe(403);
      expect((await refused.json()).error.message).toBe("You do not have permission to perform this action");
    } finally {
      // Step 3: the admin gives the permission back (always, so other tests keep the seeded permissions)
      const restored = await adminApi.put("/api/admin/permissions/COORDINATOR", { data: { permissionCodes: original } });
      expect(restored.status()).toBe(200);
    }
    expect((await coordinatorApi.get("/api/reports/catalog")).status()).toBe(200);
  });
});
