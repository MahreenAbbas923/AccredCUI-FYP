// Functional API tests (Cypress): CAC task management by the CAC Head and late updates by members
// (Module 2 CAC Workflow: assign, edit, reopen, remind, delete, late notes, CAC report)
import { errorMessage, fieldError, isoDate } from "../../support/helpers.js";

let course;
let cacHead;
let member;
let nonMember;

function taskForm(overrides = {}) {
  return { taskType: "PREPARE_CDF", courseId: course.id, assignedToId: member.id, deadline: isoDate(14), priority: "MEDIUM", note: "Prepare the CDF", ...overrides };
}

/** The CAC Head assigns a new task to the member and stays signed in. Yields the created task. */
function createTask(overrides) {
  cy.loginAs(cacHead, "CAC_HEAD");
  return cy.api("POST", "/api/cac/tasks", taskForm(overrides)).then((response) => {
    expect(response.status).to.eq(201);
    return response.body;
  });
}

/** The member updates the task's status. Yields the response. */
function memberUpdate(taskId, body) {
  cy.loginAs(member, "CAC_MEMBER");
  return cy.api("PATCH", `/api/cac/my-tasks/${taskId}/status`, body);
}

before(() => {
  cy.make("createDepartment", "ctm").then((org) => {
    cy.make("createCourse", { departmentId: org.department.id, prefix: "CTM", programIds: [org.programA.id] }).then((value) => {
      course = value;
    });
    cy.make("createUser", { prefix: "ctm.head", roles: [{ roleCode: "CAC_HEAD", departmentId: org.department.id }] }).then((user) => {
      cacHead = user;
    });
    cy.make("createUser", {
      prefix: "ctm.member",
      roles: [
        { roleCode: "FACULTY_MEMBER", departmentId: org.department.id },
        { roleCode: "CAC_MEMBER", departmentId: org.department.id, cacPosition: "MEMBER" },
      ],
    }).then((user) => {
      member = user;
    });
    cy.make("createUser", { prefix: "ctm.fm", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: org.department.id }] }).then((user) => {
      nonMember = user;
    });
  });
});

describe("CAC task management (CAC Head, /api/cac/tasks)", () => {
  it("ATC-97 refuses to assign a task to someone who is not a CAC member; a Faculty Member cannot open CAC tasks", () => {
    cy.loginAs(cacHead, "CAC_HEAD");
    cy.api("POST", "/api/cac/tasks", taskForm({ assignedToId: nonMember.id })).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "assignedToId")).to.eq("Pick an active CAC member of this department");
    });
    cy.loginAs(nonMember, "FACULTY_MEMBER");
    cy.api("GET", "/api/cac/tasks").then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });

  it("ATC-98 the CAC Head edits a task; the member sees the change under My Tasks", () => {
    createTask().then((task) => {
      cy.api("PATCH", `/api/cac/tasks/${task.id}`, { priority: "HIGH", deadline: isoDate(20) }).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body).to.include({ priority: "HIGH", deadline: isoDate(20) });
      });
      cy.loginAs(member, "CAC_MEMBER");
      cy.api("GET", "/api/cac/my-tasks").then((response) => {
        expect(response.status).to.eq(200);
        const mine = response.body.items.find((item) => item.id === task.id);
        expect(mine).to.include({ priority: "HIGH", status: "NOT_STARTED" });
      });
    });
  });

  it("ATC-99 a done task must be reopened before it can be changed; reopening sets it back to In progress at 90%", () => {
    createTask().then((task) => {
      memberUpdate(task.id, { status: "DONE", progress: 100 }).its("status").should("eq", 200);
      cy.loginAs(cacHead, "CAC_HEAD");
      cy.api("PATCH", `/api/cac/tasks/${task.id}`, { priority: "LOW" }).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("Reopen the task before changing it");
      });
      cy.api("POST", `/api/cac/tasks/${task.id}/reopen`, { note: "The CLOs need one more review" }).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body).to.include({ status: "IN_PROGRESS", progress: 90, completedAt: null });
      });
      memberUpdate(task.id, { status: "DONE", progress: 100 }).its("status").should("eq", 200);
    });
  });

  it("ATC-100 sends a reminder, deletes a task that was not started, and refuses to delete a started task", () => {
    createTask().then((notStarted) => {
      cy.api("POST", `/api/cac/tasks/${notStarted.id}/remind`).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body.lastReminderAt).to.be.a("string");
      });
      cy.db("auditLog", "count", { where: { action: "CAC_TASK_REMINDER_SENT", entityId: notStarted.id } }).should("eq", 1);
      cy.api("DELETE", `/api/cac/tasks/${notStarted.id}`).its("status").should("eq", 204);
      cy.db("cacTask", "count", { where: { id: notStarted.id } }).should("eq", 0);
    });

    createTask().then((started) => {
      memberUpdate(started.id, { status: "IN_PROGRESS", progress: 30 }).its("status").should("eq", 200);
      cy.loginAs(cacHead, "CAC_HEAD");
      cy.api("DELETE", `/api/cac/tasks/${started.id}`).then((response) => {
        expect(response.status).to.eq(409);
        expect(errorMessage(response)).to.eq("Only tasks the member has not started can be deleted");
      });
    });
  });
});

describe("Late tasks and the CAC report", () => {
  it("ATC-101 a member updating a task after its deadline must add a note", () => {
    createTask().then((task) => {
      cy.db("cacTask", "update", { where: { id: task.id }, data: { deadline: `${isoDate(-1)}T00:00:00.000Z` } }); // deadline was yesterday
      memberUpdate(task.id, { status: "IN_PROGRESS", progress: 50 }).then((response) => {
        expect(response.status).to.eq(400);
        expect(fieldError(response, "note")).to.eq("A note is required because the task is late");
      });
      memberUpdate(task.id, { status: "IN_PROGRESS", progress: 50, note: "Waiting for the course outline" }).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body).to.include({ progress: 50, memberNote: "Waiting for the course outline" });
      });
    });
  });

  it("ATC-102 the CAC Head opens the CAC progress report; a CAC member cannot", () => {
    cy.loginAs(cacHead, "CAC_HEAD");
    cy.api("GET", "/api/cac/reports").its("status").should("eq", 200);
    cy.loginAs(member, "CAC_MEMBER");
    cy.api("GET", "/api/cac/reports").then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });
});
