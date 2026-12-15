// Business rules testing (Cypress, Decision Table): CAC task status/progress and task deadline (Module 2)
//
// | Status       | Progress            | Result |
// |--------------|---------------------|--------|
// | NOT_STARTED  | 0                   | OK     |
// | NOT_STARTED  | 20                  | 400    |
// | IN_PROGRESS  | 10 or 90            | OK     |
// | IN_PROGRESS  | 100                 | 400    |
// | any          | 15 (not step of 10) | 400    |
// | DONE         | 90                  | 400    |
// | DONE         | 100                 | OK     |
//
// Deadline rule: after today, and not later than the CDF deadline (or the semester end when none is set).
import { fieldError, isoDate } from "../../support/helpers.js";

let course;
let cacHead;
let member;
let semester;

function taskForm(overrides = {}) {
  return { taskType: "WRITE_CLOS", courseId: course.id, assignedToId: member.id, deadline: isoDate(14), priority: "MEDIUM", note: null, ...overrides };
}

/** The CAC Head assigns a new task to the member. Yields the saved task. */
function createTask() {
  cy.loginAs(cacHead, "CAC_HEAD");
  cy.api("POST", "/api/cac/tasks", taskForm()).its("status").should("eq", 201);
  return cy.db("cacTask", "findFirstOrThrow", { where: { assignedToId: member.id }, orderBy: { createdAt: "desc" } });
}

/** The member updates the task's status and progress. */
function updateStatus(taskId, status, progress) {
  cy.loginAs(member, "CAC_MEMBER");
  return cy.api("PATCH", `/api/cac/my-tasks/${taskId}/status`, { status, progress });
}

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "cac").then((org) => {
    cy.make("createCourse", { departmentId: org.department.id, prefix: "CAC", programIds: [org.programA.id] }).then((value) => {
      course = value;
    });
    cy.make("createUser", { prefix: "cac.head", roles: [{ roleCode: "CAC_HEAD", departmentId: org.department.id }] }).then((user) => {
      cacHead = user;
    });
    cy.make("createUser", {
      prefix: "cac.member",
      roles: [
        { roleCode: "FACULTY_MEMBER", departmentId: org.department.id },
        { roleCode: "CAC_MEMBER", departmentId: org.department.id, cacPosition: "MEMBER" },
      ],
    }).then((user) => {
      member = user;
    });
  });
});

describe("Decision table: CAC task status and progress (PATCH /api/cac/my-tasks/:id/status)", () => {
  it("ATC-31 NOT_STARTED accepts 0% and rejects 20%", () => {
    createTask().then((task) => {
      updateStatus(task.id, "NOT_STARTED", 0).its("status").should("eq", 200);

      updateStatus(task.id, "NOT_STARTED", 20).then((rejected) => {
        expect(rejected.status).to.eq(400);
        expect(fieldError(rejected, "progress")).to.eq("A task that has not started must be at 0%");
      });
    });
  });

  it("ATC-32 IN_PROGRESS accepts 10% and 90%, rejects 100% and rejects 15% (boundary values and step of 10)", () => {
    createTask().then((task) => {
      updateStatus(task.id, "IN_PROGRESS", 10).its("status").should("eq", 200);
      updateStatus(task.id, "IN_PROGRESS", 90).its("status").should("eq", 200);

      updateStatus(task.id, "IN_PROGRESS", 100).then((hundred) => {
        expect(hundred.status).to.eq(400);
        expect(fieldError(hundred, "progress")).to.eq("A task in progress must be between 10% and 90%");
      });

      updateStatus(task.id, "IN_PROGRESS", 15).then((fifteen) => {
        expect(fifteen.status).to.eq(400);
        expect(fieldError(fifteen, "progress")).to.eq("Progress must be 0–100 in steps of 10%");
      });

      cy.db("cacTask", "findUnique", { where: { id: task.id } }).should((saved) => {
        expect(saved).to.include({ status: "IN_PROGRESS", progress: 90 });
      });
    });
  });

  it("ATC-33 DONE rejects 90% and accepts 100%; a done task can no longer be changed by the member", () => {
    createTask().then((task) => {
      updateStatus(task.id, "DONE", 90).then((ninety) => {
        expect(ninety.status).to.eq(400);
        expect(fieldError(ninety, "progress")).to.eq("A finished task must be at 100%");
      });

      updateStatus(task.id, "DONE", 100).its("status").should("eq", 200);
      cy.db("cacTask", "findUnique", { where: { id: task.id } }).should((saved) => {
        expect(saved.status).to.eq("DONE");
        expect(saved.completedAt).not.to.be.null;
      });

      updateStatus(task.id, "IN_PROGRESS", 50).then((afterDone) => {
        expect(afterDone.status).to.eq(409);
        expect(afterDone.body.error.message).to.eq("This task is done. Only the CAC Head can reopen it.");
      });
    });
  });
});

describe("Business rule: CAC task deadline (POST /api/cac/tasks)", () => {
  it("ATC-34 rejects a past deadline, today, and a day after the semester end; accepts the semester end date (boundaries)", () => {
    const semesterEnd = String(semester.endDate).slice(0, 10);
    const dayAfterEnd = new Date(Date.parse(semester.endDate) + 86_400_000).toISOString().slice(0, 10);
    cy.loginAs(cacHead, "CAC_HEAD");

    cy.api("POST", "/api/cac/tasks", taskForm({ deadline: isoDate(-1) })).then((past) => {
      expect(past.status).to.eq(400);
      expect(fieldError(past, "deadline")).to.eq("The deadline must be a future date");
    });

    cy.api("POST", "/api/cac/tasks", taskForm({ deadline: isoDate(0) })).then((today) => {
      expect(today.status).to.eq(400);
      expect(fieldError(today, "deadline")).to.eq("The deadline must be a future date");
    });

    cy.api("POST", "/api/cac/tasks", taskForm({ deadline: dayAfterEnd })).then((tooLate) => {
      expect(tooLate.status).to.eq(400);
      expect(fieldError(tooLate, "deadline")).to.eq(`The deadline cannot be later than the end of the semester (${semesterEnd})`);
    });

    cy.api("POST", "/api/cac/tasks", taskForm({ deadline: semesterEnd })).its("status").should("eq", 201);
  });
});
