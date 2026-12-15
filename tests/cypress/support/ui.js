// Shared Cypress commands.
const TEST_PASSWORD = "Testing@1234";

/** Signs in through the real login page and waits for the dashboard. */
Cypress.Commands.add("signIn", ({ email, role, password = TEST_PASSWORD }) => {
  cy.visit("/login");
  cy.get('input[placeholder="name@comsats.edu.pk"]').type(email);
  cy.get('input[type="password"]').type(password, { log: false });
  cy.get(`select option[value="${role}"]`).should("exist"); // roles are loaded from the API
  cy.get("select").select(role);
  cy.contains("button", "Sign in").click();
  cy.location("pathname").should("eq", "/dashboard");
});

/** Asserts the value shown on a summary card, found by its label. */
Cypress.Commands.add("statCard", (label, value) => {
  cy.contains("p", new RegExp(`^${label}$`)).next().should("have.text", value);
});
