// Functional API tests (Cypress): session, role switching, sign-out, password change, temporary password,
// forgot password and inactive accounts (Module 1 Sign In, Module 2 Password Management)
import { TEST_PASSWORD, errorMessage, fieldError } from "../../support/helpers.js";

const NEW_PASSWORD = "Changed@5678";
let twoRoleUser;
let passwordUser;
let temporaryUser;
let resetUser;
let inactiveUser;

before(() => {
  cy.make("createDepartment", "ses").then(({ department }) => {
    const faculty = { roleCode: "FACULTY_MEMBER", departmentId: department.id };
    cy.make("createUser", {
      prefix: "ses.two",
      roles: [faculty, { roleCode: "CAC_MEMBER", departmentId: department.id, cacPosition: "MEMBER" }],
    }).then((user) => {
      twoRoleUser = user;
    });
    cy.make("createUser", { prefix: "ses.pwd", roles: [faculty] }).then((user) => {
      passwordUser = user;
    });
    cy.make("createUser", { prefix: "ses.temp", roles: [faculty], mustChangePassword: true }).then((user) => {
      temporaryUser = user;
    });
    cy.make("createUser", { prefix: "ses.reset", roles: [faculty] }).then((user) => {
      resetUser = user;
    });
    cy.make("createUser", { prefix: "ses.off", roles: [faculty], status: "INACTIVE" }).then((user) => {
      inactiveUser = user;
    });
  });
});

const login = (user, password, role = "FACULTY_MEMBER") => cy.api("POST", "/api/auth/login", { email: user.email, password, role });

describe("Sign-in roles, session and role switching (Module 1)", () => {
  it("ATC-58 lists the nine roles on the sign-in page without needing a session", () => {
    cy.clearAllCookies();
    cy.api("GET", "/api/auth/roles").then((response) => {
      expect(response.status).to.eq(200);
      const codes = response.body.roles.map((role) => role.code);
      expect(codes).to.have.length(9);
      expect(codes).to.include.members(["UNIVERSITY_ADMIN", "DEAN", "CHAIRMAN", "HOD", "CAC_HEAD", "CAC_MEMBER", "COORDINATOR", "FOCAL_PERSON", "FACULTY_MEMBER"]);
    });
  });

  it("ATC-59 shows the signed-in user and roles, switches to another assigned role and refuses a role not assigned", () => {
    cy.loginAs(twoRoleUser, "FACULTY_MEMBER");
    cy.api("GET", "/api/auth/me").then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.user.email).to.eq(twoRoleUser.email);
      expect(response.body.role.code).to.eq("FACULTY_MEMBER");
      expect(response.body.availableRoles.map((role) => role.code)).to.have.members(["FACULTY_MEMBER", "CAC_MEMBER"]);
      expect(response.body.permissions).to.include("allocations.view_own");
    });

    cy.api("POST", "/api/auth/switch-role", { role: "CAC_MEMBER" }).its("status").should("eq", 204);
    cy.api("GET", "/api/auth/me").then((response) => {
      expect(response.body.role.code).to.eq("CAC_MEMBER");
      expect(response.body.permissions).to.include("cac_tasks.view_own");
    });

    cy.api("POST", "/api/auth/switch-role", { role: "DEAN" }).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("This role is not assigned to your account");
    });
  });

  it("ATC-60 signs out: the session ends and protected data is refused afterwards", () => {
    cy.loginAs(twoRoleUser, "FACULTY_MEMBER");
    cy.api("POST", "/api/auth/logout").its("status").should("eq", 204);
    cy.api("GET", "/api/auth/me").then((response) => {
      expect(response.status).to.eq(401);
      expect(errorMessage(response)).to.eq("Your session has ended. Please sign in again.");
    });
  });

  it("ATC-61 refuses an inactive account even with the correct password", () => {
    login(inactiveUser, TEST_PASSWORD).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("This account is inactive. Contact your administrator.");
    });
  });
});

describe("Password management (Module 2)", () => {
  it("ATC-62 changes the password: wrong current password and reuse are refused; afterwards only the new password works", () => {
    cy.loginAs(passwordUser, "FACULTY_MEMBER");
    cy.api("POST", "/api/auth/change-password", { currentPassword: "WrongPass@123", newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "currentPassword")).to.eq("Current password is incorrect");
    });
    cy.api("POST", "/api/auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD, confirmPassword: TEST_PASSWORD }).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "newPassword")).to.eq("Do not reuse your current password");
    });
    cy.api("POST", "/api/auth/change-password", { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })
      .its("status")
      .should("eq", 204);

    cy.api("GET", "/api/auth/me").its("status").should("eq", 401); // the old session was ended
    login(passwordUser, TEST_PASSWORD).its("status").should("eq", 401);
    login(passwordUser, NEW_PASSWORD).its("status").should("eq", 200);
  });

  it("ATC-63 a user with a temporary password must change it before using the system", () => {
    login(temporaryUser, TEST_PASSWORD).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.deep.equal({ mustChangePassword: true });
    });
    cy.api("GET", "/api/dashboard").then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You must change your temporary password first");
      expect(response.body.error.code).to.eq("PASSWORD_CHANGE_REQUIRED");
    });

    // No current password is asked for a temporary password
    cy.api("POST", "/api/auth/change-password", { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }).its("status").should("eq", 204);
    login(temporaryUser, NEW_PASSWORD).then((response) => {
      expect(response.body).to.deep.equal({ mustChangePassword: false });
    });
    cy.api("GET", "/api/dashboard").its("status").should("eq", 200);
  });

  it("ATC-64 forgot password gives the same answer for known and unknown emails and creates one pending request", () => {
    const message = "If the email belongs to an active account, the University Admin has been notified to reset your password.";
    cy.clearAllCookies();
    for (const email of [resetUser.email, "nobody.here@comsats.edu.pk", resetUser.email]) {
      cy.api("POST", "/api/auth/forgot-password", { email }).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body.message).to.eq(message);
      });
    }
    // Asked twice, but only one pending request is kept
    cy.db("passwordResetRequest", "count", { where: { userId: resetUser.id, status: "PENDING" } }).should("eq", 1);
  });
});
