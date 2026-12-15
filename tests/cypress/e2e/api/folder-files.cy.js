// Functional API tests (Cypress): course folder uploads, folder access, HOD monitoring and evidence requests
// (Module 5, Course Folders). Only REJECTED uploads are sent here, so no file ever reaches the file storage.
import { errorMessage, fieldError } from "../../support/helpers.js";

let org;
let semester;
let coordinator;
let hod;
let teacher;
let otherTeacher;
let folderId;
let submittedFolderId;
let openSectionId;

/** Creates a section of a new course allocated to `owner`. Yields the section. */
function allocatedSection(owner, prefix) {
  return cy.make("createCourse", { departmentId: org.department.id, prefix, programIds: [org.programA.id] }).then((course) =>
    cy.make("createSection", { semesterId: semester.id, programId: org.programA.id, courseId: course.id }).then((section) =>
      cy.make("allocateDirectly", { sectionId: section.id, facultyMemberId: owner.id, allocatedById: coordinator.id }).then(() => section),
    ),
  );
}

before(() => {
  cy.make("currentSemester").then((value) => {
    semester = value;
  });
  cy.make("createDepartment", "ffl").then((created) => {
    org = created;
    const department = org.department;
    cy.make("createUser", { prefix: "ffl.coord", roles: [{ roleCode: "COORDINATOR", departmentId: department.id, programId: org.programA.id }] }).then((user) => {
      coordinator = user;
    });
    cy.make("createUser", { prefix: "ffl.hod", roles: [{ roleCode: "HOD", departmentId: department.id }] }).then((user) => {
      hod = user;
    });
    cy.make("createUser", { prefix: "ffl.teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      teacher = user;
    });
    cy.make("createUser", { prefix: "ffl.other", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: department.id }] }).then((user) => {
      otherTeacher = user;
    });
  });
  cy.then(() => {
    allocatedSection(teacher, "FFA").then((section) => {
      cy.loginAs(teacher, "FACULTY_MEMBER");
      cy.api("POST", "/api/folders", { sectionId: section.id }).then((response) => {
        folderId = response.body.id;
      });
    });
    allocatedSection(teacher, "FFB").then((section) => {
      cy.loginAs(teacher, "FACULTY_MEMBER");
      cy.api("POST", "/api/folders", { sectionId: section.id }).then((response) => {
        submittedFolderId = response.body.id;
        cy.db("courseFolder", "update", { where: { id: submittedFolderId }, data: { status: "SUBMITTED", submittedAt: new Date().toISOString() } });
      });
    });
    allocatedSection(otherTeacher, "FFC").then((section) => {
      openSectionId = section.id;
    });
  });
});

const upload = (path, body, fileName = "paper.txt") =>
  cy.api("PUT", path, body, { headers: { "content-type": "application/octet-stream", "x-file-name": fileName } });

describe("Folder uploads (PUT /api/folders/:id/...)", () => {
  it("ATC-91 refuses a file that is not PDF, PNG or JPEG, an empty upload and unknown document, assessment and sample slots", () => {
    cy.loginAs(teacher, "FACULTY_MEMBER");
    upload(`/api/folders/${folderId}/documents/CDF`, "plain text pretending to be a CDF").then((response) => {
      expect(response.status).to.eq(415);
      expect(errorMessage(response)).to.eq("Only PDF, PNG and JPEG files can be uploaded");
    });
    upload(`/api/folders/${folderId}/documents/CDF`, "").then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "file")).to.eq("Choose a file to upload");
    });
    upload(`/api/folders/${folderId}/documents/SYLLABUS`, "x").then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Unknown document type");
    });
    upload(`/api/folders/${folderId}/assessments/QUIZ/5`, "x").then((response) => {
      expect(response.status).to.eq(404); // only Quiz 1–4 exist (boundary)
      expect(errorMessage(response)).to.eq("Unknown assessment");
    });
    upload(`/api/folders/${folderId}/assessments/QUIZ/1/samples/EXCELLENT`, "x").then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Unknown sample level");
    });
  });

  it("ATC-92 refuses a file larger than 10 MB (boundary: 10 MB + 1 byte)", () => {
    cy.loginAs(teacher, "FACULTY_MEMBER");
    upload(`/api/folders/${folderId}/documents/CDF`, "a".repeat(10 * 1024 * 1024 + 1)).then((response) => {
      expect(response.status).to.eq(413);
      expect(errorMessage(response)).to.eq("Files can be at most 10 MB");
    });
  });

  it("ATC-93 a submitted folder can no longer be changed", () => {
    cy.loginAs(teacher, "FACULTY_MEMBER");
    upload(`/api/folders/${submittedFolderId}/documents/CDF`, "x").then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq("This folder has been submitted and can no longer be changed");
    });
  });
});

describe("Folder access (GET/POST /api/folders)", () => {
  it("ATC-94 a teacher sees only their own folders and cannot create a folder for a section allocated to someone else", () => {
    cy.loginAs(teacher, "FACULTY_MEMBER");
    cy.api("GET", "/api/folders/mine").then((response) => {
      expect(response.status).to.eq(200);
      expect(JSON.stringify(response.body)).to.contain(folderId);
    });
    cy.api("POST", "/api/folders", { sectionId: openSectionId }).then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("This section is not allocated to you");
    });

    cy.loginAs(otherTeacher, "FACULTY_MEMBER");
    cy.api("GET", `/api/folders/${folderId}`).then((response) => {
      expect(response.status).to.eq(404);
      expect(errorMessage(response)).to.eq("Course folder not found");
    });
  });
});

describe("Folder monitoring and evidence requests (HOD)", () => {
  it("ATC-95 the HOD sees the folder at 0% with 43 items missing and requests the missing evidence once in 48 hours", () => {
    cy.loginAs(hod, "HOD");
    cy.api("GET", "/api/folders/monitoring").then((response) => {
      expect(response.status).to.eq(200);
      expect(JSON.stringify(response.body)).to.contain(folderId);
    });
    cy.api("GET", `/api/folders/${folderId}`).then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.progress.percent).to.eq(0);
      expect(response.body.progress.missing).to.have.length(43);
    });

    cy.api("POST", `/api/folders/${folderId}/evidence-requests`, { message: "Please upload the CDF and the quiz papers." }).then((response) => {
      expect(response.status).to.eq(201);
      expect(response.body).to.deep.equal({ requested: true, missingItems: 43 });
    });
    cy.api("POST", `/api/folders/${folderId}/evidence-requests`, {}).then((response) => {
      expect(response.status).to.eq(429);
      expect(errorMessage(response)).to.eq("Evidence was already requested for this folder. You can request again in about 48 hours.");
    });
  });

  it("ATC-96 evidence cannot be requested for a submitted folder, nor by a Faculty Member", () => {
    cy.loginAs(hod, "HOD");
    cy.api("POST", `/api/folders/${submittedFolderId}/evidence-requests`, {}).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq("This folder has already been submitted");
    });
    cy.loginAs(otherTeacher, "FACULTY_MEMBER");
    cy.api("POST", `/api/folders/${folderId}/evidence-requests`, {}).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });
});
