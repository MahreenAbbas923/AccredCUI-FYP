// End-to-end tests of CLO/CDF preparation inside CAC tasks, with an in-memory database and a fake AI service.
// No real AI service or Gemini request is involved. Run with: npm test
import assert from "node:assert/strict";
import { after, beforeEach, describe, mock, test } from "node:test";
import { createFakePrisma } from "./helpers/fake-prisma.js";
import { IDS, ORIGINAL, aiResult, auth, fakeAiService, report, seed } from "./helpers/fixtures.js";

const KEY = "k".repeat(32);
let db = createFakePrisma();
const prismaProxy = new Proxy({}, { get: (_target, property) => db[property] });

mock.module(new URL("../src/config/prisma.js", import.meta.url).href, { namedExports: { prisma: prismaProxy, perfLogEnabled: false, requestMetrics: { getStore: () => null } } });
mock.module(new URL("../src/config/env.js", import.meta.url).href, {
  namedExports: { env: { nodeEnv: "test", isProduction: false, aiService: { url: "http://ai.test", key: KEY, timeoutMs: 5000 } } },
});

const service = await import("../src/services/cdf.service.js");
const meta = { ipAddress: "127.0.0.1", userAgent: "test" };
const head = auth("CAC_HEAD", IDS.head);
const member = auth("CAC_MEMBER", IDS.member);
const otherMember = auth("CAC_MEMBER", IDS.otherMember);
const otherHead = auth("CAC_HEAD", IDS.head, { departmentId: IDS.otherDepartment });
const hod = auth("HOD", IDS.coordinator);
const realFetch = globalThis.fetch;
let ai;

function useAi(overrides = {}) {
  ai = fakeAiService({
    "GET /ready": () => [200, { ready: true, provider: { mock: false, configured: true, model: "gemini-test" } }],
    "GET /cdfs": () => [200, { items: [{ document_id: "030135ee5631", course_code: "CSE302", cdf_version: "4.0", programs: ["BSSE"] }] }],
    "POST /generate": () => [200, aiResult()],
    "GET /cdfs/lookup": () => [200, ORIGINAL],
    "POST /validate": () => [200, report({ warnings: 1 })],
    "POST /topics": () => [200, { recommended_additions: [], not_selected: [] }],
    ...overrides,
  });
  globalThis.fetch = ai.fetchImpl;
}

const GENERATE = { mode: "revision", programId: IDS.bsse, version: null, requirements: "automated testing, devops", refineAttempts: 0, useCache: true };
const calls = (key) => ai.calls.filter((item) => item.key === key);
const audits = (action) => db.tables.auditLog.filter((row) => row.action === action);

async function expectHttp(promise, status, pattern) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.statusCode, status, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
}

async function generated() {
  const { documentId } = await service.generateForTask(member, IDS.task, GENERATE, meta);
  return service.getCdfDocument(member, documentId);
}

function fixedContent(detail) {
  const content = structuredClone(detail.current.content);
  content.clos[0].units = [1, 2, 3];
  content.clos[0].statement = "Explain software quality models and test automation.";
  return content;
}

beforeEach(() => {
  db = createFakePrisma(seed());
  useAi();
});

after(() => {
  globalThis.fetch = realFetch;
});

describe("task workspace", () => {
  test("shows the task, its programs, institutional versions and AI status without calling Gemini", async () => {
    const workspace = await service.getTaskWorkspace(member, IDS.task);
    assert.equal(workspace.kind, "CDF");
    assert.deepEqual(workspace.modes, ["revision", "new_course"]);
    assert.equal(workspace.programs[0].code, "BSSE");
    assert.equal(workspace.institutional.items[0].cdf_version, "4.0");
    assert.equal(workspace.task.course.prerequisites[0].code, "CSC291");
    assert.equal(workspace.canPrepare, true);
    assert.equal(workspace.ai.ready, true);
    assert.equal(workspace.document, null);
    assert.equal(calls("POST /generate").length, 0);
    assert.deepEqual((await service.getTaskWorkspace(member, IDS.cloTask)).modes, ["clos"]);
  });

  test("only the task owner sees and prepares it; the CAC Head sees it read-only", async () => {
    await expectHttp(service.getTaskWorkspace(otherMember, IDS.task), 404);
    const headView = await service.getTaskWorkspace(head, IDS.task);
    assert.equal(headView.canPrepare, false);
    assert.equal(headView.canReview, true);
    await expectHttp(service.generateForTask(head, IDS.task, GENERATE, meta), 403, /CAC member/);
    await expectHttp(service.getTaskWorkspace(otherHead, IDS.task), 404);
    await expectHttp(service.getTaskWorkspace(hod, IDS.task), 403);
    db.tables.cacTask[0].status = "DONE";
    await expectHttp(service.generateForTask(member, IDS.task, GENERATE, meta), 403, /open CAC task/);
  });

  test("the mode must match the task type and the program must offer the course", async () => {
    await expectHttp(service.generateForTask(member, IDS.cloTask, GENERATE, meta), 400);
    await expectHttp(service.generateForTask(member, IDS.task, { ...GENERATE, mode: "clos" }, meta), 400);
    await expectHttp(service.generateForTask(member, IDS.task, { ...GENERATE, programId: IDS.bscs }, meta), 400, /highlighted/);
    assert.equal(calls("POST /generate").length, 0);
  });

  test("topic preview uses retrieval only", async () => {
    await service.previewTopicsForTask(member, IDS.task, { mode: "new_course", programId: IDS.bsse, version: null, query: "containers" });
    const body = calls("POST /topics")[0].body;
    assert.equal(body.course, null);
    assert.deepEqual(body.prerequisites, ["CSC291"]);
    assert.equal(calls("POST /generate").length, 0);
  });
});

describe("generation", () => {
  test("Generate creates a draft linked to the task, with evidence and validation, never approved", async () => {
    const detail = await generated();
    assert.equal(detail.current.status, "DRAFT");
    assert.equal(detail.current.source, "AI_GENERATED");
    assert.equal(detail.document.cacTask.id, IDS.task);
    assert.equal(detail.current.validation.academicallyApproved, false);
    assert.equal(detail.current.aiResult.supporting_evidence[0].id, "E1");
    assert.equal(detail.comparison.summary.units.added, 1);
    assert.equal(detail.actions.canSubmit, false, "validation errors block submission");
    const call = calls("POST /generate")[0];
    assert.equal(call.headers["X-Internal-Key"], KEY);
    assert.deepEqual([call.body.course, call.body.program, call.body.refine_attempts], ["CSE302", "BSSE", 0]);
    assert.equal(db.tables.cacTaskUpdate.length, 1, "the task history records the draft");
    assert.equal(db.tables.cacTask[0].status, "IN_PROGRESS", "task status is left to the member");
    assert.equal(audits("CDF_AI_GENERATED").length, 1);
    assert.ok(!JSON.stringify(db.tables).includes(KEY));
    const workspace = await service.getTaskWorkspace(member, IDS.task);
    assert.equal(workspace.document.document.id, detail.document.id);
  });

  test("new-course mode uses the catalog title, credit hours and prerequisites and keeps the course code", async () => {
    useAi({ "POST /generate": () => [200, { ...aiResult({ mode: "new_course" }), generated_cdf: { ...aiResult().generated_cdf, course_information: { ...aiResult().generated_cdf.course_information, code: "TO BE ASSIGNED" } } }] });
    const { documentId } = await service.generateForTask(member, IDS.task, { ...GENERATE, mode: "new_course", requirements: "containers, devops" }, meta);
    const body = calls("POST /generate")[0].body;
    assert.deepEqual([body.title, body.credit_hours, body.prerequisites, body.course], ["Software Quality Engineering", "3(2,1)", ["CSC291"], null]);
    const detail = await service.getCdfDocument(member, documentId);
    assert.equal(detail.current.content.course_information.code, "CSE302");
    assert.equal(detail.document.origin, "AI_NEW_COURSE");
  });

  test("a second Generate while a draft is open is refused before any AI call; double clicks send one request", async () => {
    let release;
    useAi({ "POST /generate": () => new Promise((resolve) => (release = () => resolve([200, aiResult()]))), "GET /cdfs/lookup": () => [200, ORIGINAL] });
    const first = service.generateForTask(member, IDS.task, GENERATE, meta);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await expectHttp(service.generateForTask(member, IDS.task, GENERATE, meta), 409, /already running/);
    release();
    await first;
    await expectHttp(service.generateForTask(member, IDS.task, GENERATE, meta), 409, /open draft/);
    assert.equal(calls("POST /generate").length, 1);
  });

  test("Gemini quota and outages are reported; nothing is saved and no mock is substituted", async () => {
    useAi({ "POST /generate": () => [429, { error: { code: "QUOTA_EXHAUSTED", message: "The Gemini free-tier quota is exhausted.", retry_after_seconds: 60 } }] });
    await assert.rejects(service.generateForTask(member, IDS.task, GENERATE, meta), (error) => error.statusCode === 429 && error.details.code === "QUOTA_EXHAUSTED" && error.details.retryAfterSeconds === 60);
    useAi({ "POST /generate": () => [503, { error: { code: "PROVIDER_UNAVAILABLE", message: "Gemini is temporarily unavailable (503)." } }] });
    await assert.rejects(service.generateForTask(member, IDS.task, GENERATE, meta), (error) => error.statusCode === 503 && error.expose === true);
    useAi({ "POST /generate": () => new TypeError("fetch failed") });
    await assert.rejects(service.generateForTask(member, IDS.task, GENERATE, meta), (error) => error.statusCode === 503 && /not running/.test(error.message));
    assert.equal(db.tables.cdfDocument.length, 0);
    assert.equal(db.tables.cdfVersion.length, 0);
  });

  test("manual drafts use no Gemini quota and cannot be refined with AI", async () => {
    const { documentId } = await service.createManualForTask(member, IDS.cloTask, { startFrom: "institutional", programId: IDS.bsse, version: null }, meta);
    let detail = await service.getCdfDocument(member, documentId);
    assert.equal(detail.document.kind, "CLO_SET");
    assert.ok(detail.current.content.units_used_for_mapping.length);
    detail = await service.validateCdf(member, documentId, meta);
    assert.equal(calls("POST /validate").at(-1).body.draft.origin, "manual");
    await expectHttp(service.refineCdf(member, documentId, { versionId: detail.current.id, attempts: 1 }, meta), 409, /AI-generated/);
    assert.equal(calls("POST /generate").length + calls("POST /refine").length, 0);
  });
});

describe("editing, validation and review", () => {
  test("full lifecycle: edit, validate, submit, return, correct, approve by the CAC Head", async () => {
    let detail = await generated();
    const id = detail.document.id;
    detail = await service.updateCdfContent(member, id, { versionId: detail.current.id, baseHash: detail.current.contentHash, content: fixedContent(detail) }, meta);
    assert.equal(detail.current.validationFresh, false, "edits make validation stale");
    assert.equal(detail.current.content.clos[0].faculty_edited, true);
    assert.equal(detail.current.content.course_information.code, "CSE302");
    await expectHttp(service.submitCdf(member, id, {}, meta), 409, /Validate/);
    await expectHttp(service.updateCdfContent(head, id, { versionId: detail.current.id, content: fixedContent(detail) }, meta), 403);

    detail = await service.validateCdf(member, id, meta);
    assert.equal(calls("POST /validate").at(-1).body.requirements, "automated testing, devops");
    assert.equal(detail.actions.canSubmit, true);
    detail = await service.submitCdf(member, id, { comment: "Ready" }, meta);
    assert.equal(detail.current.status, "SUBMITTED");
    await expectHttp(service.updateCdfContent(member, id, { versionId: detail.current.id, content: fixedContent(detail) }, meta), 409, /submitted/);
    await expectHttp(service.approveCdf(member, id, {}, meta), 403, /CAC Head/);

    const headDetail = await service.getCdfDocument(head, id);
    assert.equal(headDetail.actions.canReview, true);
    detail = await service.returnCdf(head, id, { comment: "Map CLO-2 to GA 3" }, meta);
    assert.equal(detail.current.status, "RETURNED");

    const content = structuredClone(detail.current.content);
    content.clos[1].mapping = [2, 3];
    detail = await service.updateCdfContent(member, id, { versionId: detail.current.id, baseHash: detail.current.contentHash, content }, meta);
    await service.validateCdf(member, id, meta);
    await service.submitCdf(member, id, {}, meta);
    await expectHttp(service.approveCdf(head, id, { acknowledgeWarnings: false }, meta), 409, /warning/);
    detail = await service.approveCdf(head, id, { acknowledgeWarnings: true, comment: "Approved" }, meta);
    assert.equal(detail.document.status, "APPROVED");
    for (const action of ["CDF_AI_GENERATED", "CDF_DRAFT_EDITED", "CDF_VALIDATED", "CDF_SUBMITTED", "CDF_RETURNED", "CDF_APPROVED"]) assert.ok(audits(action).length > 0, action);
    assert.ok(db.tables.cacTaskUpdate.some((update) => /approved by the CAC Head/.test(update.note)));
    assert.equal(calls("POST /generate").length, 1, "editing and validation never call Gemini");
  });

  test("stale edits are refused", async () => {
    const detail = await generated();
    await expectHttp(service.updateCdfContent(member, detail.document.id, { versionId: detail.current.id, baseHash: "0".repeat(64), content: fixedContent(detail) }, meta), 409, /changed/);
  });

  test("refinement adds a version only when it improves the draft", async () => {
    let detail = await generated();
    const id = detail.document.id;
    useAi({ "POST /refine": () => [200, { ...aiResult({ errors: 1 }), refinement: { history: [{ attempt: 1, outcome: "kept previous draft (no improvement)" }] } }] });
    detail = await service.refineCdf(member, id, { versionId: detail.current.id, attempts: 1 }, meta);
    assert.equal(detail.refined, false);
    assert.equal(db.tables.cdfVersion.length, 1);
    const improved = aiResult({ errors: 0, warnings: 1 });
    improved.generated_cdf.clos[0].units = [1, 2, 3];
    useAi({ "POST /refine": () => [200, { ...improved, refinement: { history: [{ attempt: 1, outcome: "accepted", usage: {} }] } }] });
    detail = await service.refineCdf(member, id, { versionId: detail.current.id, attempts: 1 }, meta);
    assert.equal(detail.refined, true);
    assert.equal(detail.current.source, "AI_REFINED");
    assert.deepEqual(db.tables.cdfVersion.map((version) => version.status).sort(), ["DRAFT", "SUPERSEDED"]);
  });

  test("a new revision keeps the approved version until the next approval", async () => {
    let detail = await generated();
    const id = detail.document.id;
    await service.updateCdfContent(member, id, { versionId: detail.current.id, content: fixedContent(detail) }, meta);
    await service.validateCdf(member, id, meta);
    await service.submitCdf(member, id, {}, meta);
    await service.approveCdf(head, id, { acknowledgeWarnings: true }, meta);
    detail = await service.startCdfRevision(member, id, meta);
    assert.equal(detail.current.source, "NEW_REVISION");
    assert.equal(detail.approved.status, "APPROVED");
    const content = structuredClone(detail.current.content);
    content.objectives.push("To discuss DevOps");
    await service.updateCdfContent(member, id, { versionId: detail.current.id, content }, meta);
    await service.validateCdf(member, id, meta);
    await service.submitCdf(member, id, {}, meta);
    await service.approveCdf(head, id, { acknowledgeWarnings: true }, meta);
    assert.deepEqual(db.tables.cdfVersion.map((version) => version.status).sort(), ["APPROVED", "SUPERSEDED"]);
    assert.equal(db.tables.cdfVersion.find((version) => version.status === "SUPERSEDED").content.objectives.length, 1);
  });

  test("documents are hidden from other members and other departments; export is labelled", async () => {
    const detail = await generated();
    await expectHttp(service.getCdfDocument(auth("CAC_MEMBER", "00000000-0000-4000-8000-000000000099"), detail.document.id), 404);
    await expectHttp(service.getCdfDocument(otherHead, detail.document.id), 404);
    const file = await service.exportCdf(head, detail.document.id, {}, meta);
    assert.match(file.fileName, /DRAFT\.pdf$/);
    assert.equal(file.content.subarray(0, 5).toString(), "%PDF-");
  });
});
