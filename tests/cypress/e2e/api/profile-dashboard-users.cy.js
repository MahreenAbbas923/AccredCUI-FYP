// Functional API tests (Cypress): own profile, role dashboards, user directory, health check and the remaining reports
// (Module 1 Profile, Dashboards, Module 7 Reports & Analytics)
import { errorMessage } from "../../support/helpers.js";

let org;
let semester;
let users = {};
let outsider;

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "pdu").then((created) => {
    org = created;
    const department = org.department.id;
    const roles = {
      UNIVERSITY_ADMIN: [{ roleCode: "UNIVERSITY_ADMIN" }],
      HOD: [{ roleCode: "HOD", departmentId: department }],
      COORDINATOR: [{ roleCode: "COORDINATOR", departmentId: department, programId: org.programA.id }],
      CAC_HEAD: [{ roleCode: "CAC_HEAD", departmentId: department }],
      FACULTY_MEMBER: [{ roleCode: "FACULTY_MEMBER", departmentId: department }],
    };
    // Only one active Dean is allowed per faculty, so the faculty's Dean is shared with other test files
    cy.deanOf(org.faculty.id).then((user) => {
      users.DEAN = user;
    });
    for (const [roleCode, assignments] of Object.entries(roles)) {
      cy.make("createUser", { prefix: `pdu.${roleCode.toLowerCase()}`, roles: assignments }).then((user) => {
        users[roleCode] = user;
      });
    }
    cy.make("createDepartment", "pdux").then((other) => {
      cy.make("createUser", { prefix: "pdu.out", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: other.department.id }] }).then((user) => {
        outsider = user;
      });
    });
  });
});

describe("Own profile (GET/PATCH /api/profile)", () => {
  it("ATC-103 a user views their profile and changes their name and specialization; a blank name is refused", () => {
    const teacher = users.FACULTY_MEMBER;
    cy.loginAs(teacher, "FACULTY_MEMBER");
    cy.api("GET", "/api/profile").then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.user.email).to.eq(teacher.email);
      expect(response.body.assignments.map((assignment) => assignment.roleCode ?? assignment.role?.code)).to.include("FACULTY_MEMBER");
    });
    cy.api("PATCH", "/api/profile", { fullName: "Updated Test Teacher", specialization: "Software Testing" }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.include({ fullName: "Updated Test Teacher", specialization: "Software Testing" });
    });
    cy.api("PATCH", "/api/profile", { fullName: "   " }).then((response) => {
      expect(response.status).to.eq(400);
      expect(response.body.error.fields).to.have.property("fullName");
    });
    cy.db("auditLog", "count", { where: { action: "PROFILE_UPDATED", actorId: teacher.id } }).should("eq", 1);
  });
});

describe("Role dashboards (GET /api/dashboard)", () => {
  it("ATC-104 opens the dashboard of each role with the current semester", () => {
    for (const roleCode of ["UNIVERSITY_ADMIN", "DEAN", "HOD", "COORDINATOR", "CAC_HEAD", "FACULTY_MEMBER"]) {
      cy.loginAs(users[roleCode], roleCode);
      cy.api("GET", "/api/dashboard").then((response) => {
        expect(response.status, roleCode).to.eq(200);
        expect(response.body.roleCode).to.eq(roleCode);
        // Some role dashboards give the semester's name, others the semester with its dates
        const shown = response.body.semester;
        expect(typeof shown === "string" ? shown : shown.name, roleCode).to.eq(semester.name);
      });
    }
  });
});

describe("User directory (GET /api/users)", () => {
  it("ATC-105 the HOD finds users of their own department only; a Faculty Member cannot open the directory", () => {
    cy.loginAs(users.HOD, "HOD");
    cy.api("GET", "/api/users", undefined, { qs: { q: users.FACULTY_MEMBER.email } }).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.total).to.eq(1);
    });
    cy.api("GET", "/api/users", undefined, { qs: { q: outsider.email } }).its("body.total").should("eq", 0);

    cy.loginAs(users.UNIVERSITY_ADMIN, "UNIVERSITY_ADMIN");
    cy.api("GET", "/api/users", undefined, { qs: { q: outsider.email } }).its("body.total").should("eq", 1);

    cy.loginAs(users.FACULTY_MEMBER, "FACULTY_MEMBER");
    cy.api("GET", "/api/users").then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });
});

describe("Health check and the remaining reports", () => {
  it("ATC-106 the health check answers without a session", () => {
    cy.clearAllCookies();
    cy.api("GET", "/api/health").then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.status).to.eq("ok");
    });
  });

  it("ATC-107 the HOD opens the Overview, Folder Completion, Faculty Performance and CAC Task reports", () => {
    const titles = {
      overview: "Academic Quality Overview",
      folders: "Course Folder Completion Report",
      faculty: "Faculty Performance Report",
      cac: "CAC Task Progress Report",
    };
    cy.loginAs(users.HOD, "HOD");
    for (const [key, title] of Object.entries(titles)) {
      cy.api("GET", `/api/reports/${key}`).then((response) => {
        expect(response.status, key).to.eq(200);
        expect(response.body).to.include({ key, title });
        expect(response.body.semester.name).to.eq(semester.name);
        expect(response.body.summary).to.be.an("array");
        expect(response.body.tables).to.be.an("array");
      });
    }
  });
});
