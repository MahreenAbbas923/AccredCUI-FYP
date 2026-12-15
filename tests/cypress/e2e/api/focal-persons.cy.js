// Functional API tests (Cypress): focal person assignment and the focal person's view of course folders
// (Module 4 Focal Person, Module 5 Course Folders)
import { errorMessage, fieldError } from "../../support/helpers.js";

let org;
let semester;
let coordinator;
let teacher;
let focalOne;
let focalTwo;
let course;
let section;

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "foc").then((created) => {
    org = created;
    const department = org.department;
    const focalRoles = [
      { roleCode: "FACULTY_MEMBER", departmentId: department.id },
      { roleCode: "FOCAL_PERSON", departmentId: department.id },
    ];
    cy.make("createUser", { prefix: "foc.coord", roles: [{ roleCode: "COORDINATOR", departmentId: department.id, programId: org.programA.id }] }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", { prefix: "foc.teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      teacher = user;
    });
    cy.make("createUser", { prefix: "foc.one", roles: focalRoles }).then((user) => {
      focalOne = user;
    });
    cy.make("createUser", { prefix: "foc.two", roles: focalRoles }).then((user) => {
      focalTwo = user;
    });
    cy.make("createCourse", { departmentId: department.id, prefix: "FOC", programIds: [org.programA.id] }).then((value) => {
      course = value;
      cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id }).then((value2) => {
        section = value2;
        cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: teacher.id, allocatedById: coordinator.id });
      });
    });
  });
});

const assign = (focalPersonId) => cy.api("PUT", "/api/focal-assignments", { courseId: course.id, semesterId: semester.id, focalPersonId });

describe("Focal person assignment (/api/focal-assignments)", () => {
  it("ATC-85 the Coordinator assigns a focal person to a course, changes the person, then removes the assignment", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    assign(focalOne.id).its("status").should("eq", 204);
    cy.api("GET", "/api/focal-assignments").then((response) => {
      expect(response.status).to.eq(200);
      const row = response.body.items.find((item) => item.id === course.id || item.code === course.code);
      expect(row.focalPerson.id).to.eq(focalOne.id);
    });

    assign(focalTwo.id).its("status").should("eq", 204);
    cy.db("focalPersonAssignment", "findFirstOrThrow", { where: { courseId: course.id, semesterId: semester.id } }).its("focalPersonId").should("eq", focalTwo.id);
    cy.db("auditLog", "count", { where: { action: "FOCAL_PERSON_CHANGED", entityId: course.id } }).should("eq", 1);

    cy.api("DELETE", `/api/focal-assignments/${course.id}/${semester.id}`).its("status").should("eq", 204);
    cy.api("DELETE", `/api/focal-assignments/${course.id}/${semester.id}`).then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Focal person assignment not found");
    });
  });

  it("ATC-86 refuses a person without the focal person role, and a focal person who teaches the course", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    assign(teacher.id).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "focalPersonId")).to.eq("Pick an active focal person of the course's department");
    });

    cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id, sectionCode: "5B" }).then((second) => {
      cy.make("allocateDirectly", { sectionId: second.id, facultyMemberId: focalOne.id, allocatedById: coordinator.id });
    });
    assign(focalOne.id).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq(`${focalOne.fullName} teaches ${course.code} this semester and cannot evaluate its folders`);
    });
  });

  it("ATC-87 the focal person sees and opens the course's folders but cannot change them", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    assign(focalTwo.id).its("status").should("eq", 204);

    cy.loginAs(teacher, "FACULTY_MEMBER");
    cy.api("POST", "/api/folders", { sectionId: section.id }).then((created) => {
      expect(created.status).to.eq(201);
      const folderId = created.body.id;

      cy.loginAs(focalTwo, "FOCAL_PERSON");
      cy.api("GET", "/api/folders/assigned").then((response) => {
        expect(response.status).to.eq(200);
        expect(JSON.stringify(response.body)).to.contain(folderId);
      });
      cy.api("GET", `/api/folders/${folderId}`).its("status").should("eq", 200);
      cy.api("PUT", `/api/folders/${folderId}/documents/CDF`, "not a real file", { headers: { "content-type": "application/octet-stream", "x-file-name": "cdf.txt" } }).then((response) => {
        expect(response.status).to.eq(403);
        expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
      });
    });
  });
});
