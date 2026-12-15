// Functional API tests (Cypress): Reports & Analytics (Module 7).
// Who may see reports (reports.view), reporting scope, PDF/Excel export and error handling.
import { errorMessage, fieldError } from "../../support/helpers.js";

let orgA;
let orgB;
let courseA;
let courseA2;
let courseB;
let hodA;
let coordinatorA;
let teacherA;
let cacHeadA;

before(() => {
  cy.make("currentSemester").then((semester) => {
    cy.make("createDepartment", "rpa").then((org) => {
      orgA = org;
    });
    cy.make("createDepartment", "rpb").then((org) => {
      orgB = org;
    });
    cy.then(() => {
      cy.make("createCourse", { departmentId: orgA.department.id, prefix: "RPA", theory: 3, programIds: [orgA.programA.id] }).then((course) => {
        courseA = course;
        cy.make("createSection", { semesterId: semester.id, programId: orgA.programA.id, courseId: course.id });
      });
      cy.make("createCourse", { departmentId: orgA.department.id, prefix: "RPC", theory: 3, programIds: [orgA.programB.id] }).then((course) => {
        courseA2 = course;
        cy.make("createSection", { semesterId: semester.id, programId: orgA.programB.id, courseId: course.id });
      });
      cy.make("createCourse", { departmentId: orgB.department.id, prefix: "RPB", theory: 3, programIds: [orgB.programA.id] }).then((course) => {
        courseB = course;
        cy.make("createSection", { semesterId: semester.id, programId: orgB.programA.id, courseId: course.id });
      });

      cy.make("createUser", { prefix: "rp.hod", roles: [{ roleCode: "HOD", departmentId: orgA.department.id }] }).then((user) => {
        hodA = user;
      });
      cy.make("createUser", {
        prefix: "rp.coord",
        roles: [{ roleCode: "COORDINATOR", departmentId: orgA.department.id, programId: orgA.programA.id }],
      }).then((user) => {
        coordinatorA = user;
      });
      cy.make("createUser", { prefix: "rp.teacher", roles: [{ roleCode: "FACULTY_MEMBER", departmentId: orgA.department.id }] }).then((user) => {
        teacherA = user;
      });
      cy.make("createUser", { prefix: "rp.cac", roles: [{ roleCode: "CAC_HEAD", departmentId: orgA.department.id }] }).then((user) => {
        cacHeadA = user;
      });
    });
  });
});

describe("Reports & Analytics (GET /api/reports)", () => {
  it("ATC-41 shows the report catalogue to the HOD and Coordinator and refuses a Faculty Member, a CAC Head and anonymous users", () => {
    for (const [user, role] of [
      [() => hodA, "HOD"],
      [() => coordinatorA, "COORDINATOR"],
    ]) {
      cy.then(() => cy.loginAs(user(), role));
      cy.api("GET", "/api/reports/catalog").then((response) => {
        expect(response.status, role).to.eq(200);
        expect(response.body.reports.map((report) => report.key)).to.deep.equal(["overview", "folders", "faculty", "allocation", "workload", "cac"]);
      });
    }

    for (const [user, role] of [
      [() => teacherA, "FACULTY_MEMBER"],
      [() => cacHeadA, "CAC_HEAD"],
    ]) {
      cy.then(() => cy.loginAs(user(), role));
      cy.api("GET", "/api/reports/allocation").then((response) => {
        expect(response.status, role).to.eq(403);
        expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
      });
    }

    cy.clearAllCookies();
    cy.api("GET", "/api/reports/catalog").its("status").should("eq", 401);
  });

  it("ATC-42 limits every report to the user's own scope (department for the HOD, program for the Coordinator)", () => {
    cy.loginAs(hodA, "HOD");
    cy.api("GET", "/api/reports/allocation").then((response) => {
      expect(response.status).to.eq(200);
      const courses = response.body.tables[0].rows.map((row) => row.course);
      expect(courses).to.include.members([courseA.code, courseA2.code]);
      expect(courses).not.to.include(courseB.code);
    });

    cy.api("GET", `/api/reports/allocation?programId=${orgB.programA.id}`).then((outside) => {
      expect(outside.status).to.eq(403);
      expect(errorMessage(outside)).to.eq("This program is outside your reporting scope");
    });

    cy.loginAs(coordinatorA, "COORDINATOR");
    cy.api("GET", "/api/reports/allocation").then((response) => {
      expect(response.status).to.eq(200);
      // programB of the same department is not the Coordinator's
      expect(response.body.tables[0].rows.map((row) => row.course)).to.deep.equal([courseA.code]);
    });
  });

  it("ATC-45 exports a report as PDF and as Excel, and records each export in the audit log", () => {
    cy.loginAs(hodA, "HOD");

    cy.api("GET", "/api/reports/allocation/export?format=pdf", undefined, { encoding: "binary" }).then((pdf) => {
      expect(pdf.status).to.eq(200);
      expect(pdf.headers["content-type"]).to.contain("application/pdf");
      expect(pdf.headers["content-disposition"]).to.match(/^attachment; filename="accredcui-allocation-.+\.pdf"$/);
      expect(pdf.body.slice(0, 5)).to.eq("%PDF-");
    });

    cy.api("GET", "/api/reports/allocation/export?format=xlsx", undefined, { encoding: "binary" }).then((xlsx) => {
      expect(xlsx.status).to.eq(200);
      expect(xlsx.headers["content-type"]).to.contain("spreadsheetml.sheet");
      expect(xlsx.body.slice(0, 2)).to.eq("PK"); // .xlsx files are ZIP packages
    });

    cy.api("GET", "/api/reports/allocation/export?format=csv").then((csv) => {
      expect(csv.status).to.eq(400);
      expect(errorMessage(csv)).to.eq("Choose PDF or Excel as the export format");
    });

    cy.db("auditLog", "findMany", { where: { actorId: hodA.id, action: "REPORT_EXPORTED" } }).then((audits) => {
      expect(audits.map((audit) => audit.newValues.format).sort()).to.deep.equal(["pdf", "xlsx"]);
    });
  });

  it("ATC-46 refuses unknown reports, reports of modules not built yet, and invalid filters", () => {
    cy.loginAs(hodA, "HOD");

    cy.api("GET", "/api/reports/does-not-exist").then((unknown) => {
      expect(unknown.status).to.eq(404);
      expect(errorMessage(unknown)).to.eq("Report not found");
    });

    cy.api("GET", "/api/reports/clo-attainment").then((planned) => {
      expect(planned.status).to.eq(409);
      expect(errorMessage(planned)).to.eq("The CLO attainment report becomes available with Module 3 – CLO and CDF management");
    });

    cy.api("GET", "/api/reports/allocation?status=WRONG").then((badStatus) => {
      expect(badStatus.status).to.eq(400);
      expect(fieldError(badStatus, "status")).to.eq("Status is not valid");
    });

    cy.api("GET", "/api/reports/allocation?semesterId=not-a-uuid").then((badSemester) => {
      expect(badSemester.status).to.eq(400);
      expect(fieldError(badSemester, "semesterId")).to.eq("Semester is not valid");
    });
  });
});
