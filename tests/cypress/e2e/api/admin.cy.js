// Functional API tests (Cypress): University Admin tools – password reset, role permission matrix and audit log
// (Module 1 User & Role Management, Module 2 Password Management)
import { TEST_PASSWORD, errorMessage } from "../../support/helpers.js";

const MANUAL_PASSWORD = "Manual@Reset99";
let admin;
let facultyMember;
let forgetfulUser;
let lockedUser;

before(() => {
  cy.make("createDepartment", "adm").then(({ department }) => {
    const faculty = [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }];
    cy.make("createUser", { prefix: "adm.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] }).then((user) => {
      admin = user;
    });
    cy.make("createUser", { prefix: "adm.fm", roles: faculty }).then((user) => {
      facultyMember = user;
    });
    cy.make("createUser", { prefix: "adm.forgot", roles: faculty }).then((user) => {
      forgetfulUser = user;
    });
    cy.make("createUser", { prefix: "adm.locked", roles: faculty }).then((user) => {
      lockedUser = user;
    });
  });
});

const login = (user, password) => cy.api("POST", "/api/auth/login", { email: user.email, password, role: "FACULTY_MEMBER" });

describe("Password reset by the University Admin (POST /api/admin/passwords/:userId/reset)", () => {
  it("ATC-65 a reset request appears for the admin, who issues a temporary password; the user must then change it", () => {
    cy.clearAllCookies();
    cy.api("POST", "/api/auth/forgot-password", { email: forgetfulUser.email });

    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("GET", "/api/admin/passwords", undefined, { qs: { q: forgetfulUser.email } }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.items).to.have.length(1);
      expect(response.body.items[0].passwordState).to.eq("RESET_REQUESTED");
    });

    cy.api("POST", `/api/admin/passwords/${forgetfulUser.id}/reset`, { method: "TEMPORARY" }).then((response) => {
      expect(response.status).to.eq(200);
      const temporaryPassword = response.body.temporaryPassword;
      expect(temporaryPassword).to.be.a("string").and.have.length.of.at.least(12);

      cy.db("passwordResetRequest", "count", { where: { userId: forgetfulUser.id, status: "PENDING" } }).should("eq", 0);
      login(forgetfulUser, TEST_PASSWORD).its("status").should("eq", 401); // the old password no longer works
      login(forgetfulUser, temporaryPassword).its("body").should("deep.equal", { mustChangePassword: true });
    });
  });

  it("ATC-66 a manual reset also unlocks a locked account; the admin cannot reset their own password here", () => {
    cy.db("user", "update", { where: { id: lockedUser.id }, data: { failedLoginAttempts: 5, lockedUntil: new Date(Date.now() + 15 * 60000).toISOString() } });
    login(lockedUser, TEST_PASSWORD).its("status").should("eq", 423);

    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", `/api/admin/passwords/${lockedUser.id}/reset`, { method: "MANUAL", password: MANUAL_PASSWORD, mustChangePassword: false }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.temporaryPassword).to.be.null;
    });
    login(lockedUser, MANUAL_PASSWORD).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.deep.equal({ mustChangePassword: false });
    });

    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", `/api/admin/passwords/${admin.id}/reset`, { method: "TEMPORARY" }).then((response) => {
      expect(response.status).to.eq(400);
      expect(errorMessage(response)).to.eq("Change your own password from your profile");
    });
  });
});

describe("Role permission matrix (GET/PUT /api/admin/permissions)", () => {
  it("ATC-67 shows the matrix, refuses unknown permissions and removing the admin's own permission, and saves a valid change", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("GET", "/api/admin/permissions").then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.roles).to.have.length(9);
      expect(response.body.grants.UNIVERSITY_ADMIN).to.include("permissions.manage");
      const focalGrants = response.body.grants.FOCAL_PERSON;

      cy.api("PUT", "/api/admin/permissions/FOCAL_PERSON", { permissionCodes: [...focalGrants, "made.up.permission"] }).then((unknown) => {
        expect(unknown.status).to.eq(400);
        expect(errorMessage(unknown)).to.eq("Unknown permissions: made.up.permission");
      });

      const adminWithout = response.body.grants.UNIVERSITY_ADMIN.filter((code) => code !== "permissions.manage");
      cy.api("PUT", "/api/admin/permissions/UNIVERSITY_ADMIN", { permissionCodes: adminWithout }).then((locked) => {
        expect(locked.status).to.eq(400);
        expect(errorMessage(locked)).to.eq("The University Admin must keep the permission to manage permissions");
      });

      cy.api("PUT", "/api/admin/permissions/NOT_A_ROLE", { permissionCodes: [] }).its("status").should("eq", 404);

      // Saving the Focal Person's current permissions is a valid change and leaves the matrix as it was
      cy.api("PUT", "/api/admin/permissions/FOCAL_PERSON", { permissionCodes: focalGrants }).then((saved) => {
        expect(saved.status).to.eq(200);
        expect(saved.body.grants.FOCAL_PERSON).to.have.members(focalGrants);
      });
    });
  });

  it("ATC-68 the audit log lists the admin's actions and can be filtered by action", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("GET", "/api/admin/audit-logs", undefined, { qs: { action: "PASSWORD_RESET", pageSize: 50 } }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.items.length).to.be.greaterThan(0);
      expect(response.body.items.every((log) => log.action === "PASSWORD_RESET")).to.eq(true);
      const forOurUsers = response.body.items.filter((log) => [forgetfulUser.id, lockedUser.id].includes(log.entityId));
      expect(forOurUsers).to.have.length(2);
      expect(forOurUsers.every((log) => log.actor.id === admin.id)).to.eq(true);
    });
    cy.api("GET", "/api/admin/audit-logs", undefined, { qs: { action: "PERMISSIONS_UPDATED" } }).its("body.total").should("be.greaterThan", 0);
  });

  it("ATC-69 refuses the admin tools to a Faculty Member (403)", () => {
    cy.loginAs(facultyMember, "FACULTY_MEMBER");
    for (const path of ["/api/admin/passwords", "/api/admin/permissions", "/api/admin/audit-logs"]) {
      cy.api("GET", path).then((response) => {
        expect(response.status, path).to.eq(403);
        expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
      });
    }
  });
});
