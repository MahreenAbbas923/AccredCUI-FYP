// Functional API tests (Cypress): creating faculty member accounts (Module 1, User & Role Management)
import { errorMessage, fieldError, uniqueKey } from "../../support/helpers.js";

let department;
let admin;
let facultyMember;
const existingEmail = `${uniqueKey("acc.faculty")}@comsats.edu.pk`;

function facultyForm(overrides = {}) {
  const key = uniqueKey("acc.new");
  return {
    fullName: "Test Faculty One",
    designation: "Lecturer",
    specialization: "Software Testing",
    joiningDate: "2024-01-15",
    email: `${key}@comsats.edu.pk`,
    employeeId: `T-${key}`.slice(0, 30),
    scopeId: department.id,
    ...overrides,
  };
}

before(() => {
  cy.make("createDepartment", "acc").then((org) => {
    department = org.department;
    cy.make("createUser", { prefix: "acc.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] }).then((user) => {
      admin = user;
    });
    cy.make("createUser", { prefix: "acc.fm", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      facultyMember = user;
    });
  });
});

describe("Create faculty member account (POST /api/accounts/faculty)", () => {
  it("ATC-16 the University Admin creates a faculty account and receives a one-time temporary password", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", "/api/accounts/faculty", facultyForm({ email: existingEmail, employeeId: "TEST-F001" })).then((response) => {
      expect(response.status).to.eq(201);
      expect(response.body.temporaryPassword).to.be.a("string");
      expect(response.body.temporaryPassword.length).to.be.at.least(12);
    });

    cy.db("user", "findUnique", { where: { email: existingEmail }, include: { roleAssignments: true } }).then((created) => {
      expect(created.mustChangePassword).to.eq(true); // must change it at first sign-in
      expect(created.roleAssignments).to.have.length(1);
      expect(created.roleAssignments[0]).to.include({ roleCode: "FACULTY_MEMBER", departmentId: department.id });
    });
  });

  it("ATC-17 rejects a second account with an email that is already in use", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", "/api/accounts/faculty", facultyForm({ email: existingEmail })).then((response) => {
      expect(response.status).to.eq(409);
      expect(fieldError(response, "email")).to.eq("This email is already in use");
    });
  });

  it("ATC-18 rejects a non-institutional email and an employee ID longer than 30 characters (boundary)", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", "/api/accounts/faculty", facultyForm({ email: "test.faculty2@gmail.com", employeeId: "T".repeat(31) })).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "email")).to.eq("Use an institutional @comsats.edu.pk email");
      expect(fieldError(response, "employeeId")).to.eq("Employee ID must be at most 30 characters");
    });
  });

  it("ATC-19 refuses account creation by a Faculty Member, who has no permission (403)", () => {
    cy.loginAs(facultyMember, "FACULTY_MEMBER");
    cy.api("POST", "/api/accounts/faculty", facultyForm()).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You are not allowed to manage these accounts");
    });
  });
});
