// Functional API tests (Cypress): academic semesters managed by the University Admin (Module 4, Semester set-up)
import { errorMessage, fieldError } from "../../support/helpers.js";

let admin;
let hod;

before(() => {
  cy.make("createDepartment", "sem").then(({ department }) => {
    cy.make("createUser", { prefix: "sem.admin", roles: [{ roleCode: "UNIVERSITY_ADMIN" }] }).then((user) => {
      admin = user;
    });
    cy.make("createUser", { prefix: "sem.hod", roles: [{ roleCode: "HOD", departmentId: department.id }] }).then((user) => {
      hod = user;
    });
  });
});

const fall = (year, overrides = {}) => ({ term: "FALL", year, startDate: `${year}-09-01`, endDate: `${year + 1}-01-31`, ...overrides });

describe("Semesters (GET/POST/PATCH /api/semesters)", () => {
  it("ATC-77 the University Admin creates Fall 2095; the same term and year again is refused", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", "/api/semesters", fall(2095, { folderDeadline: "2096-01-15" })).then((response) => {
      expect(response.status).to.eq(201);
      expect(response.body).to.include({ name: "Fall 2095", term: "FALL", year: 2095, startDate: "2095-09-01", endDate: "2096-01-31", folderDeadline: "2096-01-15", isCurrent: false, sections: 0 });
    });
    cy.api("POST", "/api/semesters", fall(2095)).then((response) => {
      expect(response.status).to.eq(409);
      expect(errorMessage(response)).to.eq("Fall 2095 already exists");
    });
    cy.api("GET", "/api/semesters").its("body.items").then((items) => {
      expect(items.filter((semester) => semester.name === "Fall 2095")).to.have.length(1);
    });
  });

  it("ATC-78 checks the dates: the end must follow the start and the deadlines must fall inside the semester; a valid change is saved", () => {
    cy.loginAs(admin, "UNIVERSITY_ADMIN");
    cy.api("POST", "/api/semesters", fall(2096, { endDate: "2096-09-01" })).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "endDate")).to.eq("End date must be after the start date"); // boundary: end = start
    });
    cy.api("POST", "/api/semesters", fall(2096, { folderDeadline: "2097-02-01", cdfDeadline: "2096-08-31" })).then((response) => {
      expect(response.status).to.eq(400);
      expect(fieldError(response, "folderDeadline")).to.eq("Folder deadline must fall within the semester");
      expect(fieldError(response, "cdfDeadline")).to.eq("CDF deadline must fall within the semester");
    });

    cy.api("POST", "/api/semesters", fall(2096)).then((created) => {
      expect(created.status).to.eq(201);
      cy.api("PATCH", `/api/semesters/${created.body.id}`, { startDate: "2096-09-01", endDate: "2097-01-31", cdfDeadline: "2096-09-01", folderDeadline: "2097-01-31" }).then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body).to.include({ cdfDeadline: "2096-09-01", folderDeadline: "2097-01-31" }); // boundaries: first and last day
      });
    });
  });

  it("ATC-79 refuses semester management to an HOD (403)", () => {
    cy.loginAs(hod, "HOD");
    cy.api("GET", "/api/semesters").its("status").should("eq", 403);
    cy.api("POST", "/api/semesters", fall(2097)).then((response) => {
      expect(response.status).to.eq(403);
      expect(errorMessage(response)).to.eq("You do not have permission to perform this action");
    });
  });
});
