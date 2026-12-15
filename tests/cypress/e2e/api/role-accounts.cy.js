// Functional API tests (Cypress): managing role holders – Chairman, HOD, Coordinator, CAC members and faculty removal
// (Module 1 User & Role Management; single-holder roles, term limits and access to account types)
import { errorMessage, fieldError, isoDate, uniqueKey } from "../../support/helpers.js";

let org;
let semester;
let admin;
let dean;
let hod;
let coordinator;
let cacHead;
let teachers = [];
let outsider;

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "rol").then((created) => {
    org = created;
    const department = org.department;
    cy.make("createUser", { prefix: "rol.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] }).then((user) => {
      admin = user;
    });
    cy.deanOf(org.faculty.id).then((user) => {
      dean = user;
    });
    cy.make("createUser", { prefix: "rol.hod", roles: [{ roleCode: "HOD", departmentId: department.id }] }).then((user) => {
      hod = user;
    });
    cy.make("createUser", {
      prefix: "rol.coord",
      roles: [{ roleCode: "COORDINATOR", departmentId: department.id, programId: org.programB.id }],
    }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", { prefix: "rol.cachead", roles: [{ roleCode: "CAC_HEAD", departmentId: department.id }] }).then((user) => {
      cacHead = user;
    });
    for (let index = 0; index < 6; index += 1) {
      cy.make("createUser", { prefix: `rol.t${index}`, roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
        teachers[index] = user;
      });
    }
    cy.make("createDepartment", "rolx").then((other) => {
      cy.make("createUser", { prefix: "rol.out", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: other.department.id }] }).then((user) => {
        outsider = user;
      });
    });
  });
});

describe("Chairman accounts (Dean, POST /api/accounts/chairmen)", () => {
  it("ATC-70 the Dean creates a Chairman account with a temporary password; a second Chairman for the same department is refused", () => {
    const form = (name) => {
      const key = uniqueKey("rol.newchair");
      return { fullName: name, designation: "Professor", email: `${key}@comsats.edu.pk`, employeeId: `T-${key}`.slice(0, 30), scopeId: org.department.id };
    };
    cy.make("createDepartment", "rolc").then((target) => {
      cy.loginAs(dean, "DEAN");
      cy.api("POST", "/api/accounts/chairmen", { ...form("Test Chairman One"), scopeId: target.department.id }).then((response) => {
        expect(response.status).to.eq(201);
        expect(response.body.temporaryPassword).to.be.a("string").and.have.length.of.at.least(12);
      });
      cy.api("POST", "/api/accounts/chairmen", { ...form("Test Chairman Two"), scopeId: target.department.id }).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq(`${target.department.name} already has an active Chairman (Test Chairman One)`);
      });
    });
  });
});

describe("HOD role (Chairman, POST /api/accounts/hods)", () => {
  it("ATC-71 refuses a start date in the past and a term longer than 3 years, assigns the HOD, and refuses a second HOD", () => {
    // A department of its own: a Chairman, two teachers and no HOD yet
    cy.make("createDepartment", "rolh").then((target) => {
      cy.make("createUser", { prefix: "rolh.chair", roles: [{ roleCode: "CHAIRMAN", departmentId: target.department.id }] }).then((targetChairman) => {
        cy.make("createUser", { prefix: "rolh.t1", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: target.department.id }] }).then((first) => {
          cy.make("createUser", { prefix: "rolh.t2", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: target.department.id }] }).then((second) => {
            cy.loginAs(targetChairman, "CHAIRMAN");
            const form = (overrides) => ({ userId: first.id, scopeId: target.department.id, startDate: isoDate(0), ...overrides });

            cy.api("POST", "/api/accounts/hods", form({ startDate: isoDate(-1) })).then((response) => {
              expect(response.status).to.eq(400);
              expect(fieldError(response, "startDate")).to.eq("Start date cannot be in the past");
            });
            cy.api("POST", "/api/accounts/hods", form({ endDate: isoDate(3 * 366 + 1) })).then((response) => {
              expect(response.status).to.eq(400);
              expect(fieldError(response, "endDate")).to.eq("Term can be at most 3 years");
            });
            cy.api("POST", "/api/accounts/hods", form({ endDate: isoDate(365) })).its("status").should("eq", 201);
            cy.api("POST", "/api/accounts/hods", form({ userId: second.id, endDate: isoDate(365) })).then((response) => {
              expect(response.status).to.eq(409);
              expect(errorMessage(response)).to.eq(`${target.department.name} already has an active HOD (${first.fullName})`);
            });
          });
        });
      });
    });
  });
});

describe("Coordinator role (HOD, POST /api/accounts/coordinators)", () => {
  it("ATC-72 the HOD assigns a Coordinator to a program; the same program or the same person again is refused", () => {
    cy.loginAs(hod, "HOD");
    const form = (userId, programId) => ({ userId, scopeId: programId, startDate: isoDate(0) });

    cy.api("POST", "/api/accounts/coordinators", form(teachers[1].id, org.programA.id)).its("status").should("eq", 201);
    cy.api("POST", "/api/accounts/coordinators", form(teachers[2].id, org.programA.id)).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq(`${org.programA.name} already has an active Coordinator (${teachers[1].fullName})`);
    });
    cy.api("POST", "/api/accounts/coordinators", form(teachers[1].id, org.programB.id)).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq(`${teachers[1].fullName} is already a Coordinator`);
    });
  });

  it("ATC-73 refuses a person who is not an active faculty member of the department", () => {
    cy.loginAs(hod, "HOD");
    cy.api("POST", "/api/accounts/focal-persons", { userId: outsider.id, scopeId: org.department.id, startDate: isoDate(0) }).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "userId")).to.eq("Pick an active faculty member of this department");
    });
  });
});

describe("CAC members (CAC Head, POST /api/accounts/cac-members)", () => {
  it("ATC-74 the CAC Head adds a Secretary and a Member; a second Secretary is refused", () => {
    cy.loginAs(cacHead, "CAC_HEAD");
    const form = (userId, cacPosition) => ({ userId, scopeId: org.department.id, startDate: isoDate(0), cacPosition });

    cy.api("POST", "/api/accounts/cac-members", form(teachers[3].id, "SECRETARY")).its("status").should("eq", 201);
    cy.api("POST", "/api/accounts/cac-members", form(teachers[4].id, "SECRETARY")).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq(`The CAC already has a Secretary (${teachers[3].fullName})`);
    });
    cy.api("POST", "/api/accounts/cac-members", form(teachers[4].id, "MEMBER")).its("status").should("eq", 201);
    cy.api("GET", "/api/accounts/cac-members").then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.items.length).to.eq(2);
    });
  });
});

describe("Access to account types and removing faculty", () => {
  it("ATC-75 an unknown account type is not found and a Coordinator cannot manage Dean accounts", () => {
    cy.loginAs(coordinator, "COORDINATOR");
    cy.api("GET", "/api/accounts/presidents").then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Unknown account type");
    });
    cy.api("GET", "/api/accounts/deans").then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You are not allowed to manage these accounts");
    });
  });

  it("ATC-76 a teacher with sections this semester cannot be deleted; a teacher without sections is deleted and can no longer sign in", () => {
    const busy = teachers[5];
    const free = teachers[0];
    cy.make("createCourse", { departmentId: org.department.id, prefix: "ROL", programIds: [org.programA.id] }).then((course) => {
      cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id }).then((section) => {
        cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: busy.id, allocatedById: admin.id });
      });
    });

    const facultyAssignment = (user) => cy.db("roleAssignment", "findFirstOrThrow", { where: { userId: user.id, roleCode: "FACULTY_MEMBER" } });
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    facultyAssignment(busy).then((assignment) => {
      cy.api("DELETE", `/api/accounts/faculty/${assignment.id}`, {}).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("This faculty member teaches sections this semester and cannot be deleted");
      });
    });
    facultyAssignment(free).then((assignment) => {
      cy.api("DELETE", `/api/accounts/faculty/${assignment.id}`, {}).its("status").should("eq", 204);
    });
    cy.db("user", "findUnique", { where: { id: free.id } }).its("deletedAt").should("not.be.null");
    cy.api("POST", "/api/auth/login", { email: free.email, password: "Testing@1234", role: "FACULTY_MEMBER" }).its("status").should("eq", 401);
  });
});
