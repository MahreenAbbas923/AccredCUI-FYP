// Functional API test (Cypress): course folder submission rule (Module 5, Course Folders)
import { errorMessage } from "../../support/helpers.js";

let teacher;
let section;

before(() => {
  cy.make("currentSemester").then((semester) => {
    cy.make("createDepartment", "fld").then((org) => {
      cy.make("createUser", {
        prefix: "fld.coord",
        roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
      }).then((coordinator) => {
        cy.make("createUser", { prefix: "fld.teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] }).then((user) => {
          teacher = user;
          cy.make("createCourse", { departmentId: org.department.id, prefix: "FLD", programIds: [org.programA.id] }).then((course) => {
            cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id }).then((created) => {
              section = created;
              cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: teacher.id, allocatedById: coordinator.id });
            });
          });
        });
      });
    });
  });
});

describe("Submit course folder (POST /api/folders/:id/submit)", () => {
  it("ATC-24 refuses to submit a folder that is 0% complete and lists the 43 missing items", () => {
    cy.loginAs(teacher, "FACULTY_MEMBER");
    cy.api("POST", "/api/folders", { sectionId: section.id }).then((created) => {
      expect(created.status).to.eq(201);
      const folderId = created.body.id;

      cy.api("POST", `/api/folders/${folderId}/submit`).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("The folder is 0% complete. Upload the 43 missing items before submitting.");
      });

      cy.db("courseFolder", "findUnique", { where: { id: folderId } }).then((folder) => {
        expect(folder.status).to.eq("DRAFT");
        expect(folder.submittedAt).to.be.null;
      });
    });
  });
});
