// Functional API tests (Cypress): allocation candidates, removing an allocation, allocation history, deleting sections
// and ended semesters (Module 4, Course Allocation)
import { errorMessage } from "../../support/helpers.js";

let org;
let semester;
let pastSemester;
let coordinator;
let freeTeacher;
let fullTeacher;
let course;

/** Creates a new section of the 3 credit hour course in the current semester. Yields the section. */
function newSection(sectionCode) {
  return cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id, sectionCode });
}

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.db("semester", "create", { data: { term: "SPRING", year: 2001, name: "Spring 2001", startDate: "2001-01-15T00:00:00.000Z", endDate: "2001-05-31T00:00:00.000Z" } }).then((value) => {
    pastSemester = value;
  });
  cy.make("createDepartment", "alm").then((created) => {
    org = created;
    cy.make("createUser", {
      prefix: "alm.coord",
      roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
    }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", { prefix: "alm.free", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] }).then((user) => {
      freeTeacher = user;
    });
    cy.make("createUser", { prefix: "alm.full", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] }).then((user) => {
      fullTeacher = user;
    });
    cy.make("createCourse", { departmentId: org.department.id, prefix: "ALM", theory: 3, programIds: [org.programA.id] }).then((value) => {
      course = value;
    });
  });
  // fullTeacher already teaches 6 + 6 = 12 credit hours this semester
  cy.then(() => {
    for (const code of ["ALMA", "ALMB"]) {
      cy.make("createCourse", { departmentId: org.department.id, prefix: code, theory: 6, programIds: [org.programA.id] }).then((big) => {
        cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: big.id }).then((section) => {
          cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: fullTeacher.id, allocatedById: coordinator.id });
        });
      });
    }
  });
});

beforeEach(() => {
  cy.loginAs(coordinator, "COORDINATOR");
});

describe("Allocation management (/api/sections/:id/...)", () => {
  it("ATC-80 lists candidate teachers with their projected load: 0 + 3 = 3 is eligible, 12 + 3 = 15 is not", () => {
    newSection("6A").then((section) => {
      cy.api("GET", `/api/sections/${section.id}/candidates`).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body.maxCreditHours).to.eq(12);
        const byUser = Object.fromEntries(response.body.candidates.map((candidate) => [candidate.userId, candidate]));
        expect(byUser[freeTeacher.id]).to.include({ projectedHours: 3, eligible: true, reason: null });
        expect(byUser[fullTeacher.id]).to.include({ projectedHours: 15, eligible: false, reason: "would reach 15 credit hours" });
      });
    });
  });

  it("ATC-81 removes an allocation, records it in the section history, and refuses removing it twice", () => {
    newSection("6B").then((section) => {
      cy.api("PUT", `/api/sections/${section.id}/allocation`, { facultyMemberId: freeTeacher.id }).its("status").should("eq", 200);
      cy.api("DELETE", `/api/sections/${section.id}/allocation`).its("status").should("eq", 204);
      cy.db("courseAllocation", "count", { where: { sectionId: section.id } }).should("eq", 0);

      cy.api("GET", `/api/sections/${section.id}/history`).then((response) => {
        expect(response.status).to.eq(200);
        const actions = response.body.history.map((entry) => entry.action);
        expect(actions).to.include("ALLOCATION_REMOVED");
        expect(actions.length).to.be.at.least(2);
      });
      cy.api("DELETE", `/api/sections/${section.id}/allocation`).then((response) => {
        expect(response.status).to.eq(404);
        expect(errorMessage(response)).to.eq("This section is not allocated");
      });
    });
  });

  it("ATC-82 keeps an allocation once the teacher has created the course folder", () => {
    newSection("6C").then((section) => {
      cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: freeTeacher.id, allocatedById: coordinator.id });
      cy.loginAs(freeTeacher, "FACULTY_MEMBER");
      cy.api("POST", "/api/folders", { sectionId: section.id }).its("status").should("eq", 201);

      cy.loginAs(coordinator, "COORDINATOR");
      cy.api("DELETE", `/api/sections/${section.id}/allocation`).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("A course folder already exists for this section, so its allocation cannot be removed");
      });
    });
  });

  it("ATC-83 deletes an open section but refuses to delete an allocated one", () => {
    newSection("6D").then((open) => {
      cy.api("DELETE", `/api/sections/${open.id}`).its("status").should("eq", 204);
      cy.db("courseSection", "count", { where: { id: open.id } }).should("eq", 0);
    });
    newSection("6E").then((allocated) => {
      cy.make("allocateDirectly", { sectionId: allocated.id, facultyMemberId: freeTeacher.id, allocatedById: coordinator.id });
      cy.api("DELETE", `/api/sections/${allocated.id}`).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("Remove the section's allocation before deleting it");
      });
    });
  });

  it("ATC-84 refuses new sections and allocations in a semester that has ended", () => {
    cy.api("POST", "/api/sections", { semesterId: pastSemester.id, programId: org.programA.id, courseId: course.id, sectionCodes: ["1A"] }).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq("Spring 2001 has ended");
    });
    cy.make("createSection", { semesterId: pastSemester.id, programId: org.programA.id, courseId: course.id, sectionCode: "1A" }).then((oldSection) => {
      cy.api("PUT", `/api/sections/${oldSection.id}/allocation`, { facultyMemberId: freeTeacher.id }).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("Spring 2001 has ended; its allocations can no longer change");
      });
    });
  });
});
