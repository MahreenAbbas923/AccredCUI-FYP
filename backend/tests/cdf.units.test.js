import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildCdfPdf } from "../src/services/cdf-export.service.js";
import { compareContent, contentFromInstitutional, hashContent, markFacultyEdits, splitAiResult, validationDraft } from "../src/services/cdf-content.js";
import { checkTransition, documentActions, kindForTask, preparationAccess, submissionBlockers } from "../src/services/cdf-workflow.js";
import { createAiClient } from "../src/utils/ai-client.js";
import { aiProgramCode, parseCreditHours, validateContentUpdate, validateGenerateRequest } from "../src/validators/cdf.validators.js";
import { IDS, ORIGINAL, aiResult, auth, report } from "./helpers/fixtures.js";

const scope = { all: false, departmentIds: [IDS.department], programIds: [], facultyIds: [] };
const version = (status, extra = {}) => ({ status, contentHash: "a", validatedContentHash: "a", validationReport: report(), ...extra });

describe("workflow rules", () => {
  test("allowed and refused transitions", () => {
    const head = auth("CAC_HEAD", IDS.head);
    const member = auth("CAC_MEMBER", IDS.member);
    assert.equal(checkTransition("submit", version("DRAFT"), member), "SUBMITTED");
    assert.equal(checkTransition("submit", version("RETURNED"), member), "SUBMITTED");
    assert.equal(checkTransition("approve", version("SUBMITTED"), head), "APPROVED");
    assert.equal(checkTransition("return", version("SUBMITTED"), head), "RETURNED");
    assert.throws(() => checkTransition("approve", version("SUBMITTED"), member), { statusCode: 403 });
    assert.throws(() => checkTransition("submit", version("DRAFT"), head), { statusCode: 403 });
    assert.throws(() => checkTransition("approve", version("DRAFT"), head), { statusCode: 409 });
    assert.throws(() => checkTransition("submit", version("SUBMITTED"), member), { statusCode: 409 });
    assert.throws(() => checkTransition("submit", version("DRAFT", { validatedContentHash: "b" }), member), /Validate/);
    assert.throws(() => checkTransition("submit", version("DRAFT", { validationReport: report({ errors: 2 }) }), member), /2 validation error/);
    assert.throws(() => checkTransition("publish", version("DRAFT"), head), { statusCode: 400 });
  });

  test("submission blockers", () => {
    assert.deepEqual(submissionBlockers(version("DRAFT")), []);
    assert.ok(submissionBlockers(version("DRAFT", { validationReport: null })).length);
  });

  test("only the owner of an open matching task prepares", () => {
    const member = auth("CAC_MEMBER", IDS.member);
    const task = { assignedToId: IDS.member, courseId: IDS.course, taskType: "WRITE_CLOS", status: "IN_PROGRESS" };
    assert.equal(kindForTask("WRITE_CLOS"), "CLO_SET");
    assert.equal(kindForTask("PREPARE_CDF"), "CDF");
    assert.equal(preparationAccess({ auth: member, courseId: IDS.course, kind: "CLO_SET", tasks: [task] }).allowed, true);
    assert.equal(preparationAccess({ auth: member, courseId: IDS.course, kind: "CDF", tasks: [task] }).allowed, false);
    assert.equal(preparationAccess({ auth: member, courseId: IDS.course, kind: "CLO_SET", tasks: [{ ...task, status: "DONE" }] }).allowed, false);
    assert.equal(preparationAccess({ auth: auth("CAC_MEMBER", IDS.otherMember), courseId: IDS.course, kind: "CLO_SET", tasks: [task] }).allowed, false);
    assert.equal(preparationAccess({ auth: auth("CAC_HEAD", IDS.head), courseId: IDS.course, kind: "CLO_SET", tasks: [task] }).allowed, false);
  });

  test("action flags never offer approval of drafts", () => {
    const head = auth("CAC_HEAD", IDS.head);
    assert.equal(documentActions({ auth: head, access: { allowed: false }, open: version("DRAFT"), approved: null }).canReview, false);
    assert.equal(documentActions({ auth: head, access: { allowed: false }, open: version("SUBMITTED"), approved: null }).canReview, true);
    const member = auth("CAC_MEMBER", IDS.member);
    assert.equal(documentActions({ auth: member, access: { allowed: true }, open: version("DRAFT"), approved: null }).canSubmit, true);
    assert.equal(documentActions({ auth: member, access: { allowed: true }, open: null, approved: version("APPROVED") }).canStartRevision, true);
  });
});

describe("content helpers", () => {
  test("hash is independent of key order", () => {
    assert.equal(hashContent({ a: 1, b: { c: [1, 2] } }), hashContent({ b: { c: [1, 2] }, a: 1 }));
    assert.notEqual(hashContent({ a: 1 }), hashContent({ a: 2 }));
  });

  test("split AI result, mark faculty edits, compare and build validation drafts", () => {
    const result = aiResult();
    const original = contentFromInstitutional(ORIGINAL.cdf, { program: "BSSE", kind: "CDF" });
    const { content, aiResult: ai, validationReport } = splitAiResult(result, original);
    assert.equal(content.units.length, 3);
    assert.equal(ai.generated, content);
    assert.equal(validationReport.status, "errors_found");
    assert.equal(original.units[0].page, undefined);

    const edited = structuredClone(content);
    edited.units[0].topics = "Software Quality and Metrics";
    edited.clos.push({ clo_id: "CLO-3", clo_type: "theory", statement: "Analyze metrics.", bloom_domain: "Cognitive", bloom_level: "Analyzing", units: [3], mapping: [4], status: "added", evidence_ids: [] });
    const marked = markFacultyEdits(edited, content);
    assert.equal(marked.units[0].faculty_edited, true);
    assert.equal(marked.units[1].faculty_edited, undefined);
    assert.equal(marked.clos[2].faculty_edited, true);
    assert.equal(markFacultyEdits(marked, content).units[1].faculty_edited, undefined);

    const comparison = compareContent(original, marked);
    assert.deepEqual(comparison.summary.units, { modified: 2, added: 1 });
    assert.deepEqual(comparison.summary.clos, { retained: 1, added: 2 });
    assert.equal(comparison.hours.before, 30);

    const draft = validationDraft({ kind: "CDF", origin: "AI_REVISION" }, { content: marked, aiResult: ai });
    assert.equal(draft.mode, "revision");
    assert.equal(draft.origin, "ai");
    assert.equal(draft.generated_cdf.course_information.total_contact_hours, 30);
    assert.equal(draft.proposed_additions.length, 1);
    assert.equal(validationDraft({ kind: "CDF", origin: "MANUAL" }, { content: marked, aiResult: {} }).origin, "manual");
  });

  test("CLO sets keep the units only for mapping", () => {
    const content = contentFromInstitutional(ORIGINAL.cdf, { program: "BSSE", kind: "CLO_SET" });
    assert.ok(content.units_used_for_mapping.length);
    assert.equal(content.units, undefined);
    assert.equal(content.objectives, undefined);
  });
});

describe("validators", () => {
  test("credit hours and program codes", () => {
    assert.deepEqual(parseCreditHours("3(2,1)"), { raw: "3(2,1)", total: 3, theory: 2, lab: 1 });
    assert.equal(parseCreditHours("3(2,2)"), null);
    assert.equal(parseCreditHours("three"), null);
    assert.equal(aiProgramCode("BSCYS"), "BSCYC");
    assert.equal(aiProgramCode("BSSE"), "BSSE");
  });

  test("generation requests", () => {
    const valid = validateGenerateRequest({ mode: "new_course", programId: IDS.bsse, requirements: "containers, devops" });
    assert.equal(valid.refineAttempts, 0, "no automatic refinement by default");
    assert.throws(() => validateGenerateRequest({ mode: "new_course", programId: IDS.bsse, requirements: "" }), (error) => Boolean(error.details.fields.requirements));
    assert.throws(() => validateGenerateRequest({ mode: "revision", programId: IDS.bsse, refineAttempts: 3 }), (error) => Boolean(error.details.fields.refineAttempts));
    assert.throws(() => validateGenerateRequest({ mode: "other", programId: IDS.bsse }), (error) => Boolean(error.details.fields.mode));
    assert.throws(() => validateGenerateRequest({ mode: "revision", programId: IDS.bsse, version: "latest!" }), (error) => Boolean(error.details.fields.version));
  });

  test("content updates are cleaned and renumbered", () => {
    const content = structuredClone(aiResult().generated_cdf);
    content.units[2].unit = 9;
    content.clos[0].clo_id = "CLO-7";
    content.clos[0].bloom_level = "Creating";
    const valid = validateContentUpdate({ versionId: IDS.task, content: { ...content, proposed_additions: [] } });
    assert.deepEqual(valid.content.units.map((unit) => unit.unit), [1, 2, 3]);
    assert.equal(valid.content.clos[0].clo_id, "CLO-1");
    const bad = structuredClone(content);
    bad.clos[0].bloom_level = "Precision";
    bad.units[0].teaching_hours = 500;
    assert.throws(() => validateContentUpdate({ versionId: IDS.task, content: bad }), (error) => error.details.problems.length === 2);
  });
});

describe("AI client", () => {
  const config = { url: "http://ai.test", key: "k".repeat(32), timeoutMs: 1000 };
  const respond = (status, body) => async () => new Response(JSON.stringify(body), { status });

  test("sends the key header and returns data", async () => {
    let headers;
    const client = createAiClient({ config, fetchImpl: async (_url, options) => ((headers = options.headers), new Response(JSON.stringify({ ok: true }), { status: 200 })) });
    assert.deepEqual(await client.validate({ draft: {} }), { ok: true });
    assert.equal(headers["X-Internal-Key"], config.key);
  });

  test("maps errors without leaking the key", async () => {
    const cases = [
      [respond(429, { error: { code: "RATE_LIMITED", message: "Wait", retry_after_seconds: 30 } }), 429, "RATE_LIMITED"],
      [respond(503, { error: { code: "PROVIDER_UNAVAILABLE", message: "Gemini unavailable" } }), 503, "PROVIDER_UNAVAILABLE"],
      [respond(401, { error: { code: "UNAUTHORIZED", message: "bad key" } }), 502, "AI_SERVICE_AUTH"],
      [respond(500, { error: { code: "INTERNAL_ERROR", message: "trace" } }), 502, "INTERNAL_ERROR"],
      [async () => { throw new TypeError("fetch failed"); }, 503, "AI_SERVICE_UNAVAILABLE"],
      [async () => { throw Object.assign(new Error("aborted"), { name: "AbortError" }); }, 504, "AI_SERVICE_TIMEOUT"],
    ];
    for (const [fetchImpl, status, code] of cases) {
      await assert.rejects(createAiClient({ config, fetchImpl }).generate({}), (error) => {
        assert.equal(error.statusCode, status);
        assert.equal(error.details.code, code);
        assert.ok(!error.message.includes(config.key));
        return true;
      });
    }
    await assert.rejects(createAiClient({ config: null }).generate({}), (error) => error.details.code === "AI_SERVICE_NOT_CONFIGURED");
  });

  test("times out", async () => {
    const client = createAiClient({ config: { ...config, timeoutMs: 50 }, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))) });
    await assert.rejects(client.generate({}), (error) => error.statusCode === 504);
  });
});

describe("PDF export", () => {
  const document = { title: "CSE302 Software Quality Engineering", kind: "CDF", program: { code: "BSSE", name: "BS Software Engineering" }, course: { code: "CSE302" }, department: { name: "Department of Computer Science" } };
  const content = splitAiResult(aiResult()).content;
  const longText = "Apply a very long CLO statement ".repeat(30);
  content.clos[0].statement = longText;

  test("draft and approved documents are labelled", () => {
    const draft = buildCdfPdf({ document, version: { versionNumber: 1, status: "DRAFT", source: "AI_GENERATED", content } }).toString("latin1");
    assert.ok(draft.startsWith("%PDF-1.4"));
    assert.ok(draft.includes("/Count"));
    const approved = buildCdfPdf({ document, version: { versionNumber: 2, status: "APPROVED", content, reviewedBy: { fullName: "Dr. Head" }, reviewedAt: new Date("2026-12-14") } });
    assert.ok(approved.length > 1000);
  });
});
