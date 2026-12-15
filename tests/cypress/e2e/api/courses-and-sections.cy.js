// Functional API tests (Cypress): course catalog and semester sections (Module 4, Course Allocation)
import { errorMessage, fieldError } from "../../support/helpers.js";

let org;
let coordinator;
let semester;

function courseForm(overrides = {}) {
  return {
    code: `TSX${Math.floor(1000 + Math.random() * 8999)}`,
    title: "TEST Software Testing",
    departmentId: org.department.id,
    theoryCreditHours: 3,
    labCreditHours: 1,
    programs: [{ programId: org.programA.id, semesterNumber: 5 }],
    ...overrides,
  };
}

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "crs").then((value) => {
    org = value;
    cy.make("createUser", {
      prefix: "crs.coord",
      roles: [
        { roleCode: "FACULTY_MEMBER", departmentId: org.department.id },
        { roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id },
      ],
    }).then((user) => {
      coordinator = user;
    });
  });
});

describe("Add course (POST /api/courses)", () => {
  it("ATC-20 the Coordinator adds a 3+1 credit hour course mapped to a program and semester", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    cy.api("POST", "/api/courses", courseForm({ code: "tst301" })) // lowercase input is normalised
      .its("status")
      .should("eq", 201);

    cy.db("course", "findUnique", { where: { code: "TST301" }, include: { programCourses: true } }).then((saved) => {
      expect(saved).to.include({ title: "TEST Software Testing", theoryCreditHours: 3, labCreditHours: 1, departmentId: org.department.id });
      expect(saved.programCourses).to.have.length(1);
      expect(saved.programCourses[0]).to.include({ programId: org.programA.id, semesterNumber: 5 });
    });
  });

  it("ATC-21 rejects a course code that does not follow the CSC101 / SE-301 format", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    cy.api("POST", "/api/courses", courseForm({ code: "301TST" })).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "code")).to.eq("Use a code like CSC101 or SE-301");
    });
  });

  it("ATC-22 enforces credit hours: 0+0 rejected, 7 rejected, 6 accepted (boundary values)", () => {
    cy.loginAs(coordinator, "COORDINATOR");

    cy.api("POST", "/api/courses", courseForm({ theoryCreditHours: 0, labCreditHours: 0 })).then((zero) => {
      expect(zero.status).to.eq(400);
      expect(fieldError(zero, "theoryCreditHours")).to.eq("A course needs at least one credit hour");
    });

    cy.api("POST", "/api/courses", courseForm({ theoryCreditHours: 7, labCreditHours: 0 })).then((seven) => {
      expect(seven.status).to.eq(400);
      expect(fieldError(seven, "theoryCreditHours")).to.eq("Theory credit hours must be a whole number from 0 to 6");
    });

    cy.api("POST", "/api/courses", courseForm({ theoryCreditHours: 6, labCreditHours: 0 })).its("status").should("eq", 201);
  });
});

describe("Add sections (POST /api/sections)", () => {
  it("ATC-23 creates sections 5A and 5B, then rejects a duplicate 5A and an invalid code 5-A", () => {
    cy.make("createCourse", { departmentId: org.department.id, prefix: "SEC", programIds: [org.programA.id] }).then((course) => {
      const base = { semesterId: semester.id, programId: org.programA.id, courseId: course.id };
      cy.loginAs(coordinator, "COORDINATOR");

      cy.api("POST", "/api/sections", { ...base, sectionCodes: "5A, 5B" }).then((created) => {
        expect(created.status).to.eq(201);
        expect(created.body).to.deep.equal({ created: 2 });
      });

      cy.api("POST", "/api/sections", { ...base, sectionCodes: "5A" }).then((duplicate) => {
        expect(duplicate.status).to.eq(409);
        expect(errorMessage(duplicate)).to.eq(`Already exists in ${semester.name}: ${org.programA.code}-5A`);
      });

      cy.api("POST", "/api/sections", { ...base, sectionCodes: "5-A" }).then((invalid) => {
        expect(invalid.status).to.eq(400);
        expect(fieldError(invalid, "sectionCodes")).to.eq("Enter 1–10 section codes such as 5A, 5B (letters and digits only)");
      });

      cy.db("courseSection", "count", { where: { courseId: course.id } }).should("eq", 2);
    });
  });
});
