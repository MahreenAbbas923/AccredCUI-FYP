// Commands for the Cypress API and business-rule tests.
import { TEST_PASSWORD } from "./helpers.js";

// The test API started by cypress.api.config.js (same port as API_PORT there).
export const API_URL = "http://127.0.0.1:4200";
const apiUrl = () => API_URL;

/** Sends a request to the test API. Never fails on 4xx/5xx, so the test can check the status itself. */
Cypress.Commands.add("api", (method, path, body, options = {}) =>
  cy.request({ method, url: `${apiUrl()}${path}`, body, failOnStatusCode: false, ...options }),
);

/** Signs in through POST /api/auth/login; the session cookie is kept for the following cy.api calls. */
Cypress.Commands.add("loginAs", (user, role, password = TEST_PASSWORD) => {
  cy.clearAllCookies();
  cy.request({ method: "POST", url: `${apiUrl()}/api/auth/login`, body: { email: user.email, password, role }, log: false })
    .its("status")
    .should("eq", 200);
});

/** Creates test data in accredcui_test, e.g. cy.make("createUser", { prefix, roles }). */
Cypress.Commands.add("make", (name, args) => cy.task("make", { name, args }, { log: false }));

/** Reads the database, e.g. cy.db("courseAllocation", "count", { where: { sectionId } }). */
Cypress.Commands.add("db", (model, method, args) => cy.task("db", { model, method, args }, { log: false }));

/**
 * Yields the active Dean of a faculty, creating one if there is none. Only one active Dean is allowed per faculty,
 * so test files that need a Dean of the same faculty share it.
 */
Cypress.Commands.add("deanOf", (facultyId) =>
  cy.db("roleAssignment", "findFirst", { where: { roleCode: "DEAN", status: "ACTIVE", facultyId }, include: { user: true } }).then((assignment) =>
    assignment ? assignment.user : cy.make("createUser", { prefix: "dean", roles: [{ roleCode: "DEAN", facultyId }] }),
  ),
);
