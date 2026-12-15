// UI tests with Cypress: Reports & Analytics (Module 7) in Google Chrome.
// Test data (from cypress/setup-data.js): one HOD, one teacher, two sections in the HOD's department,
// one allocated to the teacher (course "allocatedCourse") and one still open (course "openCourse").
/** Checks the downloads folder every 500 ms (up to 10 s) until a file with this extension appears. */
function waitForDownload(extension, triesLeft = 20) {
  return cy.task("latestDownload", extension).then((file) => {
    if (file) return file;
    if (triesLeft === 0) throw new Error(`No ${extension} file was downloaded`);
    cy.wait(500);
    return waitForDownload(extension, triesLeft - 1);
  });
}

describe("Reports & Analytics screen", () => {
  let data;

  before(() => {
    cy.readFile("reports/cypress-data.json").then((value) => {
      data = value;
    });
  });

  it("ATC-47 the HOD opens Course allocation, sees the correct summary and table, and filters to open sections", () => {
    cy.signIn({ email: data.hod.email, role: "HOD" });
    cy.contains("a", "Reports & Analytics").click();
    cy.location("pathname").should("eq", "/reports");
    cy.contains("h1", "Reports & Analytics");

    cy.contains("button", "Course allocation").click();
    cy.statCard("Sections", "2");
    cy.statCard("Allocated", "1");
    cy.statCard("Not allocated", "1");
    cy.statCard("Allocation rate", "50%");
    cy.contains("tr", data.allocatedCourse.code).should("contain", data.teacher.fullName).and("contain", "Allocated");
    cy.contains("tr", data.openCourse.code).should("contain", "Not allocated");
    cy.screenshot("ATC-47-course-allocation-report");

    cy.get("select").filter(':has(option:contains("Not allocated"))').select("Not allocated");
    cy.contains("tr", data.openCourse.code).should("be.visible");
    cy.contains("tr", data.allocatedCourse.code).should("not.exist");
    cy.contains("1 rows");
  });

  it("ATC-48 the HOD exports the report as a PDF file and as an Excel file", () => {
    cy.signIn({ email: data.hod.email, role: "HOD" });
    cy.visit("/reports");
    cy.contains("button", "Course allocation").click();
    cy.statCard("Sections", "2"); // report loaded

    cy.intercept("GET", "/api/reports/allocation/export*").as("export");

    cy.contains("button", "Export PDF").click();
    cy.wait("@export").its("response.statusCode").should("eq", 200);
    waitForDownload(".pdf").then((file) => {
      expect(file.name).to.match(/^accredcui-allocation-.+\.pdf$/);
      expect(file.header).to.equal("%PDF-");
    });

    cy.contains("button", "Export Excel").should("not.be.disabled").click();
    cy.wait("@export").its("response.statusCode").should("eq", 200);
    waitForDownload(".xlsx").then((file) => {
      expect(file.name).to.match(/^accredcui-allocation-.+\.xlsx$/);
      expect(file.header.slice(0, 2)).to.equal("PK");
    });
  });

  it("ATC-49 a Faculty Member has no Reports link and is shown a no-access message on /reports", () => {
    cy.signIn({ email: data.teacher.email, role: "FACULTY_MEMBER" });
    cy.contains("a", "Reports & Analytics").should("not.exist");
    cy.visit("/reports");
    cy.contains("Your current role does not have access to this page.").should("be.visible");
    cy.screenshot("ATC-49-faculty-no-access");
  });

  it("ATC-50 the Upcoming tab lists reports of modules not built yet, without any data", () => {
    cy.signIn({ email: data.hod.email, role: "HOD" });
    cy.visit("/reports");
    cy.contains("button", "Upcoming").click();
    for (const title of ["CLO attainment report", "Course evaluation report", "Continuous improvement report", "Curriculum similarity report", "CLO risk prediction report"]) {
      cy.contains("h3", title).should("be.visible");
    }
    cy.contains("span", "Planned");
    cy.contains("No data is shown until then.");
    cy.contains("button", "Export PDF").should("not.exist");
  });
});
