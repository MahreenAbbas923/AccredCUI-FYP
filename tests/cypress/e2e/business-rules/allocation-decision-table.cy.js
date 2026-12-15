// Business rules testing (Cypress, Decision Table): course allocation (Module 4)
//
// | Condition                                             | R1  | R2  | R3  | R4  | R5  | R6  |
// |-------------------------------------------------------|-----|-----|-----|-----|-----|-----|
// | Teacher is an active faculty member of the department | Y   | N   | Y   | Y   | Y   | Y   |
// | Credit hours after allocation <= 12                   | Y=12| -   | N=13| Y   | Y   | Y   |
// | Teacher is not the focal person of the course         | Y   | -   | -   | N   | Y   | Y   |
// | Requested by a Coordinator                            | Y   | Y   | Y   | Y   | N   | Y   |
// | Section not already allocated to this teacher         | Y   | -   | -   | -   | -   | N   |
// | Result                                                | OK  | 400 | 409 | 409 | 403 | 409 |
import { errorMessage, fieldError } from "../../support/helpers.js";

let org;
let otherOrg;
let semester;
let coordinator;
let hod;
let sectionCounter = 0;

/** A new section of a new course with the given credit hours, in the coordinator's program. Yields { course, section }. */
function newSection(theory) {
  sectionCounter += 1;
  const sectionCode = `S${sectionCounter}`;
  return cy.make("createCourse", { departmentId: org.department.id, prefix: "ALC", theory, lab: 0, programIds: [org.programA.id] }).then((course) =>
    cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id, sectionCode }).then((section) => ({ course, section })),
  );
}

/** A faculty member of the department. */
function newTeacher(prefix, extra = {}) {
  return cy.make("createUser", { prefix, roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }], ...extra });
}

/** A faculty member who already teaches 4 + 6 = 10 credit hours this semester. */
function teacherWithTenCreditHours() {
  return newTeacher("alc.t10").then((teacher) => {
    for (const theory of [4, 6]) {
      newSection(theory).then(({ section }) =>
        cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: teacher.id, allocatedById: coordinator.id }),
      );
    }
    return cy.wrap(teacher);
  });
}

function allocate(sectionId, facultyMemberId) {
  return cy.api("PUT", `/api/sections/${sectionId}/allocation`, { facultyMemberId });
}

function allocationCount(sectionId) {
  return cy.db("courseAllocation", "count", { where: { sectionId } });
}

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "alo").then((value) => {
    otherOrg = value;
  });
  cy.make("createDepartment", "alc").then((value) => {
    org = value;
    cy.make("createUser", {
      prefix: "alc.coord",
      roles: [{ roleCode: "COORDINATOR", departmentId: org.department.id, programId: org.programA.id }],
    }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", {
      prefix: "alc.hod",
      roles: [
        { roleCode: "FACULTY_MEMBER", departmentId: org.department.id },
        { roleCode: "HOD", departmentId: org.department.id },
      ],
    }).then((user) => {
      hod = user;
    });
  });
});

beforeEach(() => {
  cy.then(() => cy.loginAs(coordinator, "COORDINATOR"));
});

describe("Decision table: course allocation (PUT /api/sections/:id/allocation)", () => {
  it("ATC-25 R1: allocates when the teacher reaches exactly 12 credit hours (boundary: 10 + 2 = 12)", () => {
    teacherWithTenCreditHours().then((teacher) => {
      newSection(2).then(({ section }) => {
        allocate(section.id, teacher.id).then((response) => {
          expect(response.status).to.eq(200);
          expect(response.body.allocation.facultyMember.id).to.eq(teacher.id);
        });
        cy.db("auditLog", "findFirst", { where: { action: "COURSE_ALLOCATED", entityId: section.id } })
          .its("newValues.semesterCreditHours")
          .should("eq", 12);
      });
    });
  });

  it("ATC-26 R2: rejects a teacher who is inactive or belongs to another department", () => {
    newTeacher("alc.inact", { status: "INACTIVE" }).then((inactive) => {
      cy.make("createUser", { prefix: "alc.out", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: otherOrg.department.id }] }).then((outsider) => {
        newSection(3).then(({ section }) => {
          for (const teacher of [inactive, outsider]) {
            allocate(section.id, teacher.id).then((response) => {
              expect(response.status).to.eq(400);
              expect(fieldError(response, "facultyMemberId")).to.eq("Pick an active faculty member of the course's department");
            });
          }
          allocationCount(section.id).should("eq", 0);
        });
      });
    });
  });

  it("ATC-27 R3: rejects an allocation that would exceed 12 credit hours (boundary: 10 + 3 = 13)", () => {
    teacherWithTenCreditHours().then((teacher) => {
      newSection(3).then(({ section }) => {
        allocate(section.id, teacher.id).then((response) => {
          expect(response.status).to.eq(409);
          expect(errorMessage(response)).to.eq(`${teacher.fullName} would have 13 credit hours this semester; the limit is 12`);
        });
        allocationCount(section.id).should("eq", 0);
      });
    });
  });

  it("ATC-28 R4: rejects allocating a course to its own focal person for this semester", () => {
    cy.make("createUser", {
      prefix: "alc.focal",
      roles: [
        { roleCode: "FACULTY_MEMBER", departmentId: org.department.id },
        { roleCode: "FOCAL_PERSON", departmentId: org.department.id },
      ],
    }).then((focal) => {
      newSection(3).then(({ course, section }) => {
        cy.make("makeFocalPerson", { courseId: course.id, semesterId: semester.id, focalPersonId: focal.id, assignedById: coordinator.id });
        allocate(section.id, focal.id).then((response) => {
          expect(response.status).to.eq(409);
          expect(errorMessage(response)).to.eq(`${focal.fullName} is the focal person for ${course.code} this semester and cannot teach it`);
        });
      });
    });
  });

  it("ATC-29 R5: refuses allocation by an HOD, because only Coordinators allocate courses (403)", () => {
    newTeacher("alc.t").then((teacher) => {
      newSection(3).then(({ section }) => {
        cy.loginAs(hod, "HOD");
        allocate(section.id, teacher.id).then((response) => {
          expect(response.status).to.eq(403);
          expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
        });
        allocationCount(section.id).should("eq", 0);
      });
    });
  });

  it("ATC-30 R6: rejects allocating a section again to the teacher who already has it", () => {
    newTeacher("alc.t").then((teacher) => {
      newSection(3).then(({ section }) => {
        allocate(section.id, teacher.id).its("status").should("eq", 200);
        allocate(section.id, teacher.id).then((again) => {
          expect(again.status).to.eq(409);
          expect(errorMessage(again)).to.eq(`${org.programA.code}-${section.sectionCode} is already allocated to ${teacher.fullName}`);
        });
      });
    });
  });
});
