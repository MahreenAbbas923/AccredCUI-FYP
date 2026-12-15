// Functional API tests (Cypress): viewing and editing department courses (Module 4, Department Courses)
import { errorMessage, fieldError } from "../../support/helpers.js";

let org;
let semester;
let coordinator;
let hod;
let teacher;
let course;

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "crm").then((created) => {
    org = created;
    cy.make("createUser", { prefix: "crm.coord", roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }] }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", { prefix: "crm.hod", roles: [{ roleCode: "HOD", departmentId: org.department.id }] }).then((user) => {
      hod = user;
    });
    cy.make("createUser", { prefix: "crm.fm", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] }).then((user) => {
      teacher = user;
    });
    cy.make("createCourse", { departmentId: org.department.id, prefix: "CRM", theory: 3, programIds: [org.programA.id, org.programB.id] }).then((value) => {
      course = value;
      cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id });
    });
  });
});

const courseForm = (overrides = {}) => ({
  title: "Software Quality Engineering",
  theoryCreditHours: 2,
  labCreditHours: 1,
  programs: [{ programId: org.programA.id, semesterNumber: 6 }],
  ...overrides,
});

describe("Department courses (GET/POST/PATCH /api/courses)", () => {
  it("ATC-88 the Coordinator edits a course's title, credit hours and programs", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    cy.api("PATCH", `/api/courses/${course.id}`, courseForm()).its("status").should("eq", 200);
    cy.db("course", "findUnique", { where: { id: course.id }, include: { programCourses: true } }).then((saved) => {
      expect(saved).to.include({ title: "Software Quality Engineering", theoryCreditHours: 2, labCreditHours: 1, isActive: true });
      expect(saved.programCourses.map((link) => link.programId)).to.deep.equal([org.programA.id]);
    });
  });

  it("ATC-89 refuses removing a program that already has sections, an unknown course and a duplicate course code", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    cy.api("PATCH", `/api/courses/${course.id}`, courseForm({ programs: [{ programId: org.programB.id }] })).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq("A program that already has sections of this course cannot be removed");
    });
    cy.api("PATCH", "/api/courses/00000000-0000-4000-8000-000000000000", courseForm()).then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Course not found");
    });
    cy.api("POST", "/api/courses", { ...courseForm(), code: course.code, departmentId: org.department.id }).then((response) => {
      expect(response.status).to.eq(409);
      expect(fieldError(response, "code")).to.eq("This course code already exists");
    });
  });

  it("ATC-90 the HOD can view the department's courses; a Faculty Member cannot add courses", () => {
    cy.loginAs(hod, "HOD");
    cy.api("GET", "/api/courses").then((response) => {
      expect(response.status).to.eq(200);
      expect(JSON.stringify(response.body)).to.contain(course.code);
    });
    cy.loginAs(teacher, "FACULTY_MEMBER");
    cy.api("POST", "/api/courses", { ...courseForm(), code: "ZZZ999", departmentId: org.department.id }).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });
});
