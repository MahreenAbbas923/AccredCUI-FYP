// Unit tests: Playwright Test (runs in Node.js, no browser) – input validators and report helpers
// (backend/src/validators/*.js, backend/src/utils/pagination.js, backend/src/services/report-metrics.js,
//  backend/src/utils/pdf-writer.js, backend/src/utils/xlsx-writer.js)
// Technique: Unit testing with Boundary Value Analysis and Equivalence Partitioning
import { expect, test } from "@playwright/test";
import { validateSectionCreate, validateSemester } from "../../../backend/src/validators/allocation.validators.js";
import { validatePasswordChange } from "../../../backend/src/validators/auth.validators.js";
import { validateCourseCreate } from "../../../backend/src/validators/course.validators.js";
import { validatePasswordReset } from "../../../backend/src/validators/password-admin.validators.js";
import { readPagination, readSearchTerm } from "../../../backend/src/utils/pagination.js";
import { average, percent } from "../../../backend/src/services/report-metrics.js";
import { buildPdf } from "../../../backend/src/utils/pdf-writer.js";
import { buildWorkbook } from "../../../backend/src/utils/xlsx-writer.js";

const DEPARTMENT_ID = "11111111-1111-4111-8111-111111111111";
const IDS = {
  semesterId: "22222222-2222-4222-8222-222222222222",
  programId: "33333333-3333-4333-8333-333333333333",
  courseId: "44444444-4444-4444-8444-444444444444",
};

/** Runs a validator and returns the field errors it reported (null when the input is valid). */
function fieldErrors(run) {
  try {
    run();
    return null;
  } catch (error) {
    expect(error.statusCode).toBe(400);
    return error.details.fields;
  }
}

const semester = (year) => ({ term: "FALL", year, startDate: `${year}-09-01`, endDate: `${year}-12-31` });

test.describe("Semester year rule: 2000–2100 (Module 4, Semesters)", () => {
  test("ATC-51 accepts the years 2000 and 2100 and rejects 1999 and 2101 (boundaries)", () => {
    expect(fieldErrors(() => validateSemester(semester(2000)))).toBeNull();
    expect(fieldErrors(() => validateSemester(semester(2100)))).toBeNull();
    expect(fieldErrors(() => validateSemester(semester(1999)))).toEqual({ year: "Year must be between 2000 and 2100" });
    expect(fieldErrors(() => validateSemester(semester(2101)))).toEqual({ year: "Year must be between 2000 and 2100" });
  });
});

test.describe("Section codes: 1–10 codes of letters and digits (Module 4, Sections)", () => {
  const sections = (sectionCodes) => validateSectionCreate({ ...IDS, sectionCodes });
  const message = "Enter 1–10 section codes such as 5A, 5B (letters and digits only)";

  test("ATC-52 accepts 1 and 10 codes, rejects 0 and 11 codes and codes such as 5-A; lowercase and repeats are tidied", () => {
    expect(sections(["5A"]).sectionCodes).toEqual(["5A"]);
    expect(sections("5a, 5b, 5a").sectionCodes).toEqual(["5A", "5B"]);
    const ten = Array.from({ length: 10 }, (_, index) => `S${index}`);
    expect(sections(ten).sectionCodes).toHaveLength(10);
    expect(fieldErrors(() => sections([]))).toEqual({ sectionCodes: message });
    expect(fieldErrors(() => sections([...ten, "S10"]))).toEqual({ sectionCodes: message });
    expect(fieldErrors(() => sections(["5-A"]))).toEqual({ sectionCodes: message });
  });
});

test.describe("Course code and program semester number (Module 4, Courses)", () => {
  const course = (overrides) => ({ code: "CSC101", title: "Programming", departmentId: DEPARTMENT_ID, theoryCreditHours: 3, labCreditHours: 1, ...overrides });

  test("ATC-53 accepts CSC101, SE-301 and CS1234A; rejects C101 and CSC10; semester number 1 and 8 accepted, 0 and 9 rejected", () => {
    expect(validateCourseCreate(course({ code: "csc 101" })).code).toBe("CSC101");
    expect(fieldErrors(() => validateCourseCreate(course({ code: "SE-301" })))).toBeNull();
    expect(fieldErrors(() => validateCourseCreate(course({ code: "CS1234A" })))).toBeNull();
    expect(fieldErrors(() => validateCourseCreate(course({ code: "C101" })))).toEqual({ code: "Use a code like CSC101 or SE-301" });
    expect(fieldErrors(() => validateCourseCreate(course({ code: "CSC10" })))).toEqual({ code: "Use a code like CSC101 or SE-301" });

    const withSemester = (semesterNumber) => course({ programs: [{ programId: IDS.programId, semesterNumber }] });
    expect(validateCourseCreate(withSemester(1)).programs).toEqual([{ programId: IDS.programId, semesterNumber: 1 }]);
    expect(validateCourseCreate(withSemester(8)).programs).toEqual([{ programId: IDS.programId, semesterNumber: 8 }]);
    expect(fieldErrors(() => validateCourseCreate(withSemester(0)))).toEqual({ programIds: "Programs are invalid; semester numbers must be 1–8" });
    expect(fieldErrors(() => validateCourseCreate(withSemester(9)))).toEqual({ programIds: "Programs are invalid; semester numbers must be 1–8" });
  });
});

test.describe("Password change and password reset forms (Modules 1 and 2)", () => {
  test("ATC-54 rejects a confirmation that does not match; a manual reset needs a valid password, a temporary reset does not", () => {
    expect(fieldErrors(() => validatePasswordChange({ currentPassword: "Old@12345678", newPassword: "Testing@1234", confirmPassword: "Testing@1235" }, { requireCurrentPassword: true }))).toEqual({
      confirmPassword: "Passwords do not match",
    });
    expect(validatePasswordChange({ newPassword: "Testing@1234", confirmPassword: "Testing@1234" }, { requireCurrentPassword: false }).newPassword).toBe("Testing@1234");

    expect(validatePasswordReset({ method: "TEMPORARY" })).toEqual({ method: "TEMPORARY", password: undefined, mustChangePassword: true });
    expect(fieldErrors(() => validatePasswordReset({ method: "MANUAL", password: "short" }))).toHaveProperty("password");
    expect(validatePasswordReset({ method: "MANUAL", password: "Testing@1234", mustChangePassword: false }).mustChangePassword).toBe(false);
  });
});

test.describe("List paging and search (all list screens)", () => {
  test("ATC-55 uses 10 rows by default, at most 50 (51 becomes 50), page 0 becomes 1; a search needs at least 2 characters", () => {
    expect(readPagination({})).toEqual({ page: 1, pageSize: 10, skip: 0, take: 10 });
    expect(readPagination({ page: "3", pageSize: "50" })).toEqual({ page: 3, pageSize: 50, skip: 100, take: 50 });
    expect(readPagination({ pageSize: "51" }).pageSize).toBe(50);
    expect(readPagination({ page: "0" }).page).toBe(1);
    expect(readSearchTerm({ q: "a" })).toBeNull();
    expect(readSearchTerm({ q: " ab " })).toBe("ab");
  });
});

test.describe("Report calculations and export files (Module 7, Reports)", () => {
  test("ATC-56 calculates percentages and averages, with no value when there is nothing to count", () => {
    expect(percent(3, 4)).toBe(75);
    expect(percent(0, 4)).toBe(0);
    expect(percent(4, 4)).toBe(100);
    expect(percent(0, 0)).toBeNull();
    expect(average([50, 100, null])).toBe(75);
    expect(average([])).toBeNull();
  });

  test("ATC-57 builds a valid PDF file and a valid Excel (.xlsx) file from report data", () => {
    const report = {
      title: "Course Allocation Report",
      details: [{ label: "Semester", value: "Fall 2026" }],
      summary: [{ label: "Allocated", value: 75, type: "percent" }],
      tables: [{ title: "Sections", columns: [{ key: "section", header: "Section" }], rows: [{ section: "BSE-5A" }] }],
    };
    // The PDF writer takes each row as a list of cell texts, as the export service prepares it.
    const pdf = Buffer.from(buildPdf({ ...report, summary: [{ label: "Allocated", value: "75%" }], tables: [{ ...report.tables[0], rows: [["BSE-5A"]] }] }));
    const xlsx = Buffer.from(buildWorkbook(report));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.toString("latin1").trimEnd().endsWith("%%EOF")).toBe(true);
    expect(xlsx.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(xlsx.includes(Buffer.from("xl/workbook.xml"))).toBe(true);
  });
});
