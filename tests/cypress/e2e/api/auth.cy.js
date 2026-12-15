// Functional API tests (Cypress): sign-in, role check, account lockout and protected routes (Module 1)
import { TEST_PASSWORD, errorMessage } from "../../support/helpers.js";

let faculty;
let lockoutUser;

before(() => {
  cy.make("createDepartment", "auth").then(({ department }) => {
    cy.make("createUser", { prefix: "auth.fac", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      faculty = user;
    });
    cy.make("createUser", { prefix: "auth.lock", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      lockoutUser = user;
    });
  });
});

describe("Sign in (POST /api/auth/login)", () => {
  it("ATC-11 signs in with a valid email, password and assigned role and sets the session cookie", () => {
    cy.api("POST", "/api/auth/login", { email: faculty.email, password: TEST_PASSWORD, role: "FACULTY_MEMBER" }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.deep.equal({ mustChangePassword: false });
      expect([].concat(response.headers["set-cookie"]).join(";")).to.contain("accredcui_session=");
    });
  });

  it("ATC-12 rejects a wrong password with 401 and a generic message", () => {
    cy.api("POST", "/api/auth/login", { email: faculty.email, password: "WrongPass@123", role: "FACULTY_MEMBER" }).then((response) => {
      expect(response.status).to.eq(401);
      expect(errorMessage(response)).to.eq("The email, password or role is incorrect");
      expect(response.headers["set-cookie"]).to.be.undefined;
    });
  });

  it("ATC-13 rejects a correct password with a role the user does not hold", () => {
    cy.api("POST", "/api/auth/login", { email: faculty.email, password: TEST_PASSWORD, role: "DEAN" }).then((response) => {
      expect(response.status).to.eq(401);
      expect(errorMessage(response)).to.eq("The email, password or role is incorrect");
    });
  });

  it("ATC-14 locks the account after 5 failed attempts, so even the correct password is refused (boundary: 4 vs 5)", () => {
    const attempt = (password) => cy.api("POST", "/api/auth/login", { email: lockoutUser.email, password, role: "FACULTY_MEMBER" });

    for (let failure = 1; failure <= 4; failure += 1) {
      attempt("WrongPass@123").its("status").should("eq", 401);
    }
    cy.db("user", "findUnique", { where: { id: lockoutUser.id } }).its("lockedUntil").should("be.null"); // 4 failures: not locked yet

    attempt("WrongPass@123").its("status").should("eq", 401); // 5th failure locks the account

    attempt(TEST_PASSWORD).then((locked) => {
      expect(locked.status).to.eq(423);
      expect(errorMessage(locked)).to.match(/^Too many failed attempts\. Try again in 1[45] minutes\.$/);
    });
  });
});

describe("Protected routes", () => {
  it("ATC-15 refuses protected API calls without a session (401)", () => {
    cy.clearAllCookies();
    for (const path of ["/api/dashboard", "/api/courses", "/api/accounts/faculty", "/api/my-courses"]) {
      cy.api("GET", path).then((response) => {
        expect(response.status, path).to.eq(401);
        expect(errorMessage(response)).to.eq("Your session has ended. Please sign in again.");
      });
    }
  });
});
