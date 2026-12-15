// Unit tests: Playwright Test (runs in Node.js, no browser) – password rule and institutional email rule (backend/src/config/security.js)
// Technique: Unit testing with Boundary Value Analysis and Equivalence Partitioning
import { expect, test } from "@playwright/test";
import { INSTITUTIONAL_EMAIL, PASSWORD_RULE } from "../../../backend/src/config/security.js";

test.describe("Password rule: 12–128 characters with uppercase, lowercase, number and symbol", () => {
  test("ATC-01 accepts a valid password of exactly 12 characters (boundary)", () => {
    expect("Testing@1234").toHaveLength(12);
    expect(PASSWORD_RULE.test("Testing@1234")).toBe(true);
  });

  test("ATC-02 rejects a password of 11 characters (boundary: one below the minimum)", () => {
    expect("Testing@123").toHaveLength(11);
    expect(PASSWORD_RULE.test("Testing@123")).toBe(false);
  });

  test("ATC-03 rejects passwords missing an uppercase letter, a lowercase letter, a number or a symbol", () => {
    expect(PASSWORD_RULE.test("testing@1234")).toBe(false); // no uppercase
    expect(PASSWORD_RULE.test("TESTING@1234")).toBe(false); // no lowercase
    expect(PASSWORD_RULE.test("Testing@abcd")).toBe(false); // no number
    expect(PASSWORD_RULE.test("Testing12345")).toBe(false); // no symbol
  });
});

test.describe("Institutional email rule: lowercase @comsats.edu.pk only", () => {
  test("ATC-04 accepts an institutional @comsats.edu.pk email", () => {
    expect(INSTITUTIONAL_EMAIL.test("ali.khan@comsats.edu.pk")).toBe(true);
  });

  test("ATC-05 rejects non-institutional and wrongly formatted emails", () => {
    expect(INSTITUTIONAL_EMAIL.test("ali.khan@gmail.com")).toBe(false);
    expect(INSTITUTIONAL_EMAIL.test("ali.khan@comsats.edu.pk.evil.com")).toBe(false);
    expect(INSTITUTIONAL_EMAIL.test("Ali.Khan@COMSATS.edu.pk")).toBe(false); // must be stored lowercase
    expect(INSTITUTIONAL_EMAIL.test("ali khan@comsats.edu.pk")).toBe(false);
  });
});
