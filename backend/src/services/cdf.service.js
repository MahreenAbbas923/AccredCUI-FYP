// Module 3: AI-assisted CLO/CDF preparation inside the CAC task workflow.
// A CAC member opens an assigned task (Write CLOs, Map CLOs to PLOs, Review CLO wording or Prepare CDF) and generates,
// edits, validates and submits the CLO set or CDF of the task's course. The CAC Head reviews it. The Python AI service does
// retrieval, ranking, generation and validation; this module stores drafts, versions, reviews and audit records.
import { GENERATION_MODES } from "../config/cdf.js";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import {
  createComment,
  createDocument,
  createVersion,
  findComments,
  findDocument,
  findVersion,
  findVersionSummaries,
  lockDocument,
  nextVersionNumber,
  touchDocument,
  updateVersions,
} from "../repositories/cdf.repository.js";
import { createAiClient } from "../utils/ai-client.js";
import { createHttpError } from "../utils/http-error.js";
import { aiProgramCode } from "../validators/cdf.validators.js";
import { getAccessScope } from "./access-scope.service.js";
import { recordAudit } from "./audit.service.js";
import { blankContent, compareContent, contentFromInstitutional, hashContent, markFacultyEdits, splitAiResult, totalHours, validationDraft } from "./cdf-content.js";
import { buildCdfPdf } from "./cdf-export.service.js";
import {
  canPrepareRole,
  canReviewRole,
  canViewRole,
  checkTransition,
  documentActions,
  documentScopeWhere,
  isEditable,
  isOpen,
  kindForTask,
  preparationAccess,
  requirePreparation,
} from "./cdf-workflow.js";

const ai = createAiClient({ config: env.aiService });
const inflight = new Set();
const MODES_FOR_KIND = { CLO_SET: ["clos"], CDF: ["revision", "new_course"] };

// One AI request per user and per document at a time, so double clicks never spend quota twice.
async function once(key, work) {
  if (inflight.has(key)) throw createHttpError(409, "This request is already running. Please wait for it to finish.", { code: "DUPLICATE_REQUEST" });
  inflight.add(key);
  try {
    return await work();
  } finally {
    inflight.delete(key);
  }
}

function requireView(auth) {
  if (!canViewRole(auth)) throw createHttpError(403, "You are not allowed to view CLO/CDF drafts");
}

// ---- tasks -------------------------------------------------------------------------------------------------------------

const TASK_INCLUDE = {
  course: {
    include: {
      programCourses: { include: { program: { select: { id: true, code: true, name: true } } } },
      prerequisites: { include: { prerequisiteCourse: { select: { code: true, title: true } } } },
    },
  },
  assignedTo: { select: { id: true, fullName: true, designation: true } },
};

async function loadTask(auth, taskId) {
  requireView(auth);
  let where;
  if (auth.roleCode === "CAC_MEMBER") {
    where = { id: taskId, assignedToId: auth.user.id };
  } else {
    const scope = await getAccessScope(auth);
    where = { id: taskId, ...(scope.all ? {} : { departmentId: { in: scope.departmentIds } }) };
  }
  const task = await prisma.cacTask.findFirst({ where, include: TASK_INCLUDE });
  if (!task) throw createHttpError(404, "Task not found");
  return task;
}

function taskAccess(auth, task) {
  return preparationAccess({ auth, courseId: task.courseId, kind: kindForTask(task.taskType), tasks: [task] });
}

function taskPrograms(task) {
  return task.course.programCourses.map((item) => item.program).sort((a, b) => a.code.localeCompare(b.code));
}

function requireTaskProgram(task, programId) {
  const program = taskPrograms(task).find((item) => item.id === programId);
  if (!program) throw createHttpError(400, "Please correct the highlighted fields", { fields: { programId: "Pick a program that offers this course" } });
  return program;
}

function courseCredit(course) {
  const total = course.theoryCreditHours + course.labCreditHours;
  return { raw: `${total}(${course.theoryCreditHours},${course.labCreditHours})`, total, theory: course.theoryCreditHours, lab: course.labCreditHours };
}

function presentTask(task) {
  return {
    id: task.id,
    taskType: task.taskType,
    status: task.status,
    progress: task.progress,
    deadline: task.deadline,
    note: task.note,
    assignedTo: task.assignedTo,
    course: { id: task.course.id, code: task.course.code, title: task.course.title, creditHours: courseCredit(task.course).raw, prerequisites: task.course.prerequisites.map((item) => item.prerequisiteCourse) },
  };
}

function taskNote(tx, task, auth, note) {
  return tx.cacTaskUpdate.create({ data: { taskId: task.id, updatedById: auth.user.id, status: task.status, progress: task.progress, note: note.slice(0, 300) } });
}

async function aiServiceStatus() {
  if (!ai.configured) return { configured: false, ready: false, message: "The AI service is not configured (AI_SERVICE_URL)." };
  try {
    const ready = await ai.ready();
    return { configured: true, ready: Boolean(ready.ready), mock: Boolean(ready.provider?.mock), providerConfigured: Boolean(ready.provider?.configured), model: ready.provider?.model ?? null };
  } catch (error) {
    return { configured: true, ready: false, message: error.details?.code === "AI_SERVICE_UNAVAILABLE" ? "The AI service is not running." : error.message };
  }
}

// Everything the task workspace needs: the task, its programs, institutional CDF versions, AI status and the current document.
export async function getTaskWorkspace(auth, taskId) {
  const task = await loadTask(auth, taskId);
  const kind = kindForTask(task.taskType);
  const access = taskAccess(auth, task);
  const document = (await findDocument({ cacTaskId: task.id })) ?? (await findDocument({ courseId: task.courseId, kind }));
  const [aiStatus, institutional, detail] = await Promise.all([
    aiServiceStatus(),
    ai.configured
      ? ai.listCdfs({ course: task.course.code }).then((result) => ({ items: result.items, error: null }), (error) => ({ items: [], error: error.message }))
      : { items: [], error: "The AI service is not configured." },
    document ? getCdfDocument(auth, document.id).catch((error) => (error.statusCode === 404 ? null : Promise.reject(error))) : null,
  ]);
  return {
    task: presentTask(task),
    kind,
    modes: MODES_FOR_KIND[kind] ?? [],
    programs: taskPrograms(task).map((program) => ({ ...program, aiCode: aiProgramCode(program.code) })),
    institutional,
    ai: aiStatus,
    canPrepare: access.allowed,
    canReview: canReviewRole(auth),
    accessNote: access.allowed ? null : access.reason,
    document: detail,
  };
}

async function existingDocument({ programId, courseId, kind }) {
  return findDocument({ programId, courseId, kind });
}

async function saveNewVersion({ auth, task, existing, documentData, versionData, audit, note, meta }) {
  return prisma.$transaction(async (tx) => {
    let document = existing;
    if (existing) {
      await lockDocument(existing.id, tx);
      const { open } = await versionsOf(existing.id, tx);
      if (open) throw createHttpError(409, "This course already has an open draft. Continue editing it instead.", { documentId: existing.id });
      await tx.cdfDocument.update({ where: { id: existing.id }, data: { cacTaskId: task.id, updatedAt: new Date() } });
    } else {
      document = await createDocument({ ...documentData, cacTaskId: task.id, createdById: auth.user.id }, tx);
    }
    const version = await createVersion({ ...versionData, documentId: document.id, versionNumber: await nextVersionNumber(document.id, tx), createdById: auth.user.id }, tx);
    await taskNote(tx, task, auth, `${note} (version ${version.versionNumber}, draft – requires review)`);
    await recordAudit(tx, { actorId: auth.user.id, action: audit.action, entityType: "cdf_document", entityId: document.id, newValues: { ...audit.values, taskId: task.id, versionNumber: version.versionNumber }, meta });
    return { document, version };
  });
}

async function prepareTaskRequest(auth, taskId, programId) {
  const task = await loadTask(auth, taskId);
  requirePreparation(taskAccess(auth, task));
  const kind = kindForTask(task.taskType);
  const program = requireTaskProgram(task, programId);
  const existing = await existingDocument({ programId: program.id, courseId: task.courseId, kind });
  if (existing && (await versionsOf(existing.id)).open) {
    throw createHttpError(409, "This course already has an open draft. Continue editing it instead.", { documentId: existing.id });
  }
  return { task, kind, program, existing };
}

// Gemini is called only here and in refineCdf, and only when the assigned CAC member clicks Generate or Refine.
export async function generateForTask(auth, taskId, input, meta) {
  const { task, kind, program, existing } = await prepareTaskRequest(auth, taskId, input.programId);
  if (!(MODES_FOR_KIND[kind] ?? []).includes(input.mode)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { mode: kind === "CLO_SET" ? "This task prepares CLOs" : "This task prepares a CDF" } });
  }
  const course = task.course;
  const programCode = aiProgramCode(program.code);

  return once(`generate:${auth.user.id}`, async () => {
    const newCourse = input.mode === "new_course";
    const result = await ai.generate({
      mode: input.mode,
      program: programCode,
      course: newCourse ? null : course.code,
      version: newCourse ? null : input.version,
      title: newCourse ? course.title : null,
      credit_hours: newCourse ? courseCredit(course).raw : null,
      prerequisites: newCourse ? course.prerequisites.map((item) => item.prerequisiteCourse.code) : [],
      requirements: input.requirements,
      refine_attempts: input.refineAttempts,
      use_cache: input.useCache,
    });
    const basedOn = result.generated_cdf?.course_information?.based_on_cdf_version ?? null;
    const original = newCourse ? null : await ai.findCdf({ course: course.code, program: programCode, version: basedOn ?? undefined }).catch(() => null);
    const { content, aiResult, validationReport } = splitAiResult(result, original?.cdf ? contentFromInstitutional(original.cdf, { program: programCode, kind }) : null);
    // The course exists in the catalog even when it has no institutional CDF, so keep its real code.
    content.course_information = { ...content.course_information, code: course.code, code_status: "existing" };
    const contentHash = hashContent(content);
    const { document, version } = await saveNewVersion({
      auth,
      task,
      existing,
      meta,
      note: `AI ${kind === "CLO_SET" ? "CLO" : "CDF"} draft generated`,
      documentData: {
        departmentId: task.departmentId,
        programId: program.id,
        courseId: course.id,
        kind,
        origin: GENERATION_MODES[input.mode].origin,
        title: `${course.code} ${course.title}`,
        basedOnCdfVersion: basedOn,
        institutionalDocumentId: original?.document?.document_id ?? null,
      },
      versionData: {
        status: "DRAFT",
        source: "AI_GENERATED",
        content,
        contentHash,
        aiResult,
        validationReport,
        validatedContentHash: validationReport ? contentHash : null,
        validatedAt: validationReport ? new Date() : null,
        parentVersionId: existing ? ((await versionsOf(existing.id)).approved?.id ?? null) : null,
      },
      audit: {
        action: "CDF_AI_GENERATED",
        values: {
          mode: input.mode,
          program: program.code,
          course: course.code,
          provider: result.provider?.name,
          model: result.provider?.model,
          mock: Boolean(result.mock),
          cached: Boolean(result.cached),
          tokens: result.usage?.total_tokens ?? null,
          refineAttempts: input.refineAttempts,
          validation: validationReport?.status ?? null,
        },
      },
    });
    return { documentId: document.id, versionId: version.id };
  });
}

// Manual preparation uses no Gemini quota: start blank or from the institutional CDF of the course.
export async function createManualForTask(auth, taskId, input, meta) {
  const { task, kind, program, existing } = await prepareTaskRequest(auth, taskId, input.programId);
  const course = task.course;
  const programCode = aiProgramCode(program.code);
  let content;
  let original = null;
  if (input.startFrom === "institutional") {
    original = await ai.findCdf({ course: course.code, program: programCode, version: input.version ?? undefined });
    content = contentFromInstitutional(original.cdf, { program: programCode, kind });
  } else {
    content = blankContent({
      code: course.code,
      title: course.title,
      program: programCode,
      creditHours: courseCredit(course),
      prerequisites: course.prerequisites.map((item) => ({ ...item.prerequisiteCourse, in_dataset: false })),
      kind,
    });
  }
  const { document, version } = await saveNewVersion({
    auth,
    task,
    existing,
    meta,
    note: `${kind === "CLO_SET" ? "CLO" : "CDF"} draft started manually`,
    documentData: {
      departmentId: task.departmentId,
      programId: program.id,
      courseId: course.id,
      kind,
      origin: "MANUAL",
      title: `${course.code} ${course.title}`,
      basedOnCdfVersion: original?.document?.cdf_version ?? null,
      institutionalDocumentId: original?.document?.document_id ?? null,
    },
    versionData: {
      status: "DRAFT",
      source: "MANUAL",
      content,
      contentHash: hashContent(content),
      aiResult: { mode: original ? "revision" : "new_course", generated: null, ...(original ? { original: content } : {}) },
    },
    audit: { action: "CDF_MANUAL_CREATED", values: { kind, program: program.code, course: course.code, startFrom: input.startFrom } },
  });
  return { documentId: document.id, versionId: version.id };
}

// Topic recommendations from retrieval and the curriculum graph only; no Gemini call.
export async function previewTopicsForTask(auth, taskId, input) {
  const task = await loadTask(auth, taskId);
  requirePreparation(taskAccess(auth, task));
  const program = requireTaskProgram(task, input.programId);
  const newCourse = input.mode === "new_course";
  return ai.topics({
    query: newCourse ? `${task.course.title}. ${input.query}` : input.query,
    course: newCourse ? null : task.course.code,
    program: aiProgramCode(program.code),
    version: newCourse ? null : input.version,
    prerequisites: newCourse ? task.course.prerequisites.map((item) => item.prerequisiteCourse.code) : [],
  });
}

// ---- documents ---------------------------------------------------------------------------------------------------------

async function memberCourseIds(auth) {
  if (auth.roleCode !== "CAC_MEMBER") return [];
  const tasks = await prisma.cacTask.findMany({ where: { assignedToId: auth.user.id }, select: { courseId: true } });
  return [...new Set(tasks.map((task) => task.courseId))];
}

async function memberTasks(auth, courseId) {
  if (auth.roleCode !== "CAC_MEMBER" || !courseId) return [];
  return prisma.cacTask.findMany({ where: { assignedToId: auth.user.id, courseId }, select: { id: true, assignedToId: true, courseId: true, taskType: true, status: true, progress: true } });
}

async function accessFor(auth, document) {
  return preparationAccess({ auth, courseId: document.courseId, kind: document.kind, tasks: await memberTasks(auth, document.courseId) });
}

async function loadScopedDocument(auth, documentId) {
  requireView(auth);
  const scope = await getAccessScope(auth);
  const document = await findDocument({ id: documentId, ...documentScopeWhere(scope, auth, await memberCourseIds(auth)) });
  if (!document) throw createHttpError(404, "CLO/CDF document not found");
  return document;
}

async function versionsOf(documentId, db = prisma) {
  const [open, approved] = await Promise.all([
    findVersion({ documentId, status: { in: ["DRAFT", "SUBMITTED", "RETURNED"] } }, db),
    findVersion({ documentId, status: "APPROVED" }, db),
  ]);
  return { open, approved };
}

function presentVersion(version, { full = false } = {}) {
  if (!version) return null;
  const base = {
    id: version.id,
    versionNumber: version.versionNumber,
    status: version.status,
    source: version.source,
    contentHash: version.contentHash,
    validationFresh: Boolean(version.validatedContentHash) && version.validatedContentHash === version.contentHash,
    validatedAt: version.validatedAt,
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
    submittedAt: version.submittedAt,
    reviewedAt: version.reviewedAt,
    parentVersionId: version.parentVersionId,
    createdBy: version.createdBy,
    submittedBy: version.submittedBy ?? null,
    reviewedBy: version.reviewedBy ?? null,
  };
  if (!full) return base;
  const { generated: _generated, original: _original, ...aiResult } = version.aiResult ?? {};
  return { ...base, content: version.content, aiResult, validationReport: version.validationReport, validation: version.validationReport ? { status: version.validationReport.status, counts: version.validationReport.counts, academicallyApproved: false } : null };
}

function presentDocument(document, versions = []) {
  const open = versions.find((version) => isOpen(version));
  const approved = versions.find((version) => version.status === "APPROVED");
  return {
    id: document.id,
    title: document.title,
    kind: document.kind,
    origin: document.origin,
    program: document.program,
    department: document.department,
    course: document.course ?? null,
    basedOnCdfVersion: document.basedOnCdfVersion,
    cacTask: document.cacTask ?? null,
    createdBy: document.createdBy,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    status: open?.status ?? (approved ? "APPROVED" : (versions[0]?.status ?? "DRAFT")),
    hasApprovedVersion: Boolean(approved),
    latestVersionNumber: versions[0]?.versionNumber ?? null,
  };
}

export async function getCdfDocument(auth, documentId) {
  const document = await loadScopedDocument(auth, documentId);
  const [summaries, comments, { open, approved }, access] = await Promise.all([findVersionSummaries(document.id), findComments(document.id), versionsOf(document.id), accessFor(auth, document)]);
  const current = open ?? approved ?? (summaries[0] ? await findVersion({ id: summaries[0].id }) : null);
  const original = current?.aiResult?.original ?? (open && approved && open.parentVersionId === approved.id ? approved.content : null);
  return {
    document: presentDocument(document, summaries),
    current: presentVersion(current, { full: true }),
    approved: presentVersion(approved),
    versions: summaries.map((version) => presentVersion(version)),
    comments: comments.map((comment) => ({ id: comment.id, action: comment.action, comment: comment.comment, author: comment.author, versionNumber: comment.version.versionNumber, createdAt: comment.createdAt })),
    comparison: current ? compareContent(original, current.content) : null,
    originalLabel: current?.aiResult?.original ? `institutional CDF version ${document.basedOnCdfVersion ?? "?"}` : "previously approved version",
    actions: documentActions({ auth, access, open, approved }),
    accessNote: access.allowed ? null : access.reason,
  };
}

export async function getCdfVersion(auth, documentId, versionId) {
  const document = await loadScopedDocument(auth, documentId);
  const version = await findVersion({ id: versionId, documentId: document.id });
  if (!version) throw createHttpError(404, "Version not found");
  return presentVersion(version, { full: true });
}

async function loadEditable(auth, documentId, versionId) {
  const document = await loadScopedDocument(auth, documentId);
  const access = requirePreparation(await accessFor(auth, document));
  const { open } = await versionsOf(document.id);
  if (!open || (versionId && open.id !== versionId)) throw createHttpError(409, "This version is no longer the open draft. Reload the page.");
  if (!isEditable(open)) throw createHttpError(409, `A ${open.status.toLowerCase()} version cannot be changed`);
  return { document, open, access };
}

const SECTIONS = ["objectives", "contents", "units", "units_used_for_mapping", "clos", "assessment", "references", "proposed_additions"];

// Manual edits: no Gemini call. Course facts (code, title, credit hours, prerequisites) come from the course and stay fixed.
export async function updateCdfContent(auth, documentId, input, meta) {
  const { document, open } = await loadEditable(auth, documentId, input.versionId);
  if (input.baseHash && input.baseHash !== open.contentHash) {
    throw createHttpError(409, "Someone else changed this draft after you opened it. Reload to see the latest version.");
  }
  const previous = open.content;
  let content = { ...input.content, course_information: previous.course_information };
  if (previous.units_used_for_mapping) {
    content.units_used_for_mapping = previous.units_used_for_mapping;
    delete content.units;
  }
  content = markFacultyEdits(content, open.aiResult?.generated ?? null);
  if (!previous.units_used_for_mapping) content.course_information = { ...content.course_information, total_contact_hours: totalHours(content) };
  const contentHash = hashContent(content);
  if (contentHash === open.contentHash) return getCdfDocument(auth, documentId);

  const changed = SECTIONS.filter((section) => JSON.stringify(previous[section] ?? null) !== JSON.stringify(content[section] ?? null));
  await prisma.$transaction(async (tx) => {
    await lockDocument(document.id, tx);
    const result = await updateVersions({ id: open.id, contentHash: open.contentHash, status: { in: ["DRAFT", "RETURNED"] } }, { content, contentHash }, tx);
    if (result.count !== 1) throw createHttpError(409, "This draft changed while you were editing. Reload to see the latest version.");
    await touchDocument(document.id, tx);
    await recordAudit(tx, { actorId: auth.user.id, action: "CDF_DRAFT_EDITED", entityType: "cdf_document", entityId: document.id, newValues: { versionNumber: open.versionNumber, sections: changed }, meta });
  });
  return getCdfDocument(auth, documentId);
}

// Academic validation (39 rules) in the AI service. No Gemini call.
export async function validateCdf(auth, documentId, meta) {
  const { document, open } = await loadEditable(auth, documentId);
  const report = await ai.validate({ draft: validationDraft(document, open), requirements: open.aiResult?.request?.query ?? null });
  const saved = await updateVersions({ id: open.id, contentHash: open.contentHash }, { validationReport: report, validatedContentHash: open.contentHash, validatedAt: new Date() });
  if (saved.count !== 1) throw createHttpError(409, "The draft changed during validation. Validate again.");
  await recordAudit(prisma, { actorId: auth.user.id, action: "CDF_VALIDATED", entityType: "cdf_document", entityId: document.id, newValues: { versionNumber: open.versionNumber, status: report.status, counts: report.counts }, meta });
  return getCdfDocument(auth, documentId);
}

export async function refineCdf(auth, documentId, input, meta) {
  const { document, open, access } = await loadEditable(auth, documentId, input.versionId);
  if (document.origin === "MANUAL") throw createHttpError(409, "Only AI-generated drafts can be refined with AI. Edit and validate this draft manually.");

  return once(`refine:${document.id}`, async () => {
    const draft = { ...validationDraft(document, open), ...(open.validatedContentHash === open.contentHash && open.validationReport ? { academic_validation: open.validationReport } : {}) };
    const result = await ai.refine({ draft, attempts: input.attempts, requirements: input.requirements ?? open.aiResult?.request?.query ?? null });
    const accepted = (result.refinement?.history ?? []).some((entry) => entry.outcome === "accepted");
    if (!accepted) {
      await recordAudit(prisma, { actorId: auth.user.id, action: "CDF_AI_REFINE_NO_CHANGE", entityType: "cdf_document", entityId: document.id, newValues: { versionNumber: open.versionNumber, refinement: result.refinement?.history?.map(({ usage: _usage, ...entry }) => entry) ?? [] }, meta });
      return { ...(await getCdfDocument(auth, documentId)), refinement: result.refinement ?? null, refined: false };
    }
    const { content, aiResult, validationReport } = splitAiResult(result, open.aiResult?.original ?? null);
    content.course_information = { ...content.course_information, code: open.content.course_information?.code, code_status: "existing" };
    const contentHash = hashContent(content);
    await prisma.$transaction(async (tx) => {
      await lockDocument(document.id, tx);
      const superseded = await updateVersions({ id: open.id, contentHash: open.contentHash, status: { in: ["DRAFT", "RETURNED"] } }, { status: "SUPERSEDED" }, tx);
      if (superseded.count !== 1) throw createHttpError(409, "This draft changed during refinement. Reload and try again.");
      const version = await createVersion(
        {
          documentId: document.id,
          versionNumber: await nextVersionNumber(document.id, tx),
          status: "DRAFT",
          source: "AI_REFINED",
          content,
          contentHash,
          aiResult: { ...aiResult, explanation: aiResult.explanation ?? open.aiResult?.explanation },
          validationReport,
          validatedContentHash: validationReport ? contentHash : null,
          validatedAt: validationReport ? new Date() : null,
          parentVersionId: open.id,
          createdById: auth.user.id,
        },
        tx,
      );
      await touchDocument(document.id, tx);
      await taskNote(tx, access.task, auth, `Draft refined with AI (version ${version.versionNumber})`);
      await recordAudit(tx, {
        actorId: auth.user.id,
        action: "CDF_AI_REFINED",
        entityType: "cdf_document",
        entityId: document.id,
        oldValues: { versionNumber: open.versionNumber },
        newValues: { versionNumber: version.versionNumber, attempts: input.attempts, history: result.refinement?.history?.map(({ usage: _usage, ...entry }) => entry), mock: Boolean(result.mock) },
        meta,
      });
    });
    return { ...(await getCdfDocument(auth, documentId)), refinement: result.refinement ?? null, refined: true };
  });
}

// ---- review workflow (CAC member submits, CAC Head returns or approves) ------------------------------------------------

const ACTION_NAMES = { submit: ["SUBMITTED", "CDF_SUBMITTED", "submitted for CAC Head review"], return: ["RETURNED", "CDF_RETURNED", "returned for correction by the CAC Head"], approve: ["APPROVED", "CDF_APPROVED", "approved by the CAC Head"] };

async function transition(auth, documentId, action, { comment, acknowledgeWarnings } = {}, meta) {
  const document = await loadScopedDocument(auth, documentId);
  if (action === "submit") requirePreparation(await accessFor(auth, document));
  const { open } = await versionsOf(document.id);
  const nextStatus = checkTransition(action, open, auth);
  if (action === "approve") {
    const warnings = open.validationReport?.counts?.warning_issues ?? 0;
    if (open.validatedContentHash !== open.contentHash) throw createHttpError(409, "The validation report does not match this version. Ask the CAC member to validate again.");
    if (warnings > 0 && !acknowledgeWarnings) {
      throw createHttpError(409, `Confirm that you reviewed the ${warnings} validation warning(s) and faculty confirmations before approving.`, { code: "WARNINGS_NOT_ACKNOWLEDGED" });
    }
  }
  const [commentAction, auditAction, noteText] = ACTION_NAMES[action];
  const task = document.cacTaskId ? await prisma.cacTask.findFirst({ where: { id: document.cacTaskId } }) : null;

  await prisma.$transaction(async (tx) => {
    await lockDocument(document.id, tx);
    if (action === "approve") await updateVersions({ documentId: document.id, status: "APPROVED" }, { status: "SUPERSEDED" }, tx);
    const data = action === "submit" ? { status: nextStatus, submittedById: auth.user.id, submittedAt: new Date(), reviewedById: null, reviewedAt: null } : { status: nextStatus, reviewedById: auth.user.id, reviewedAt: new Date() };
    const result = await updateVersions({ id: open.id, status: open.status, contentHash: open.contentHash }, data, tx);
    if (result.count !== 1) throw createHttpError(409, "This version changed in the meantime. Reload the page.");
    await createComment({ versionId: open.id, authorId: auth.user.id, action: commentAction, comment: comment ?? null }, tx);
    await touchDocument(document.id, tx);
    if (task) await taskNote(tx, task, auth, `${document.kind === "CLO_SET" ? "CLOs" : "CDF"} version ${open.versionNumber} ${noteText}${comment ? `: ${comment}` : ""}`);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: auditAction,
      entityType: "cdf_document",
      entityId: document.id,
      oldValues: { status: open.status },
      newValues: {
        status: nextStatus,
        versionNumber: open.versionNumber,
        validation: open.validationReport?.counts ?? null,
        ...(action === "approve" ? { warningsAcknowledged: Boolean(acknowledgeWarnings) } : {}),
      },
      meta,
    });
  });
  return getCdfDocument(auth, documentId);
}

export const submitCdf = (auth, documentId, input, meta) => transition(auth, documentId, "submit", input, meta);
export const returnCdf = (auth, documentId, input, meta) => transition(auth, documentId, "return", input, meta);
export const approveCdf = (auth, documentId, input, meta) => transition(auth, documentId, "approve", input, meta);

export async function commentOnCdf(auth, documentId, { comment }, meta) {
  const document = await loadScopedDocument(auth, documentId);
  const access = await accessFor(auth, document);
  if (!access.allowed && !canReviewRole(auth)) throw createHttpError(403, "Only the assigned CAC member and the CAC Head can comment");
  const { open, approved } = await versionsOf(document.id);
  const target = open ?? approved;
  if (!target) throw createHttpError(409, "There is no version to comment on");
  await createComment({ versionId: target.id, authorId: auth.user.id, action: "COMMENTED", comment });
  await recordAudit(prisma, { actorId: auth.user.id, action: "CDF_COMMENTED", entityType: "cdf_document", entityId: document.id, newValues: { versionNumber: target.versionNumber }, meta });
  return getCdfDocument(auth, documentId);
}

// A new revision starts from the approved version, which stays unchanged until a new one is approved.
export async function startCdfRevision(auth, documentId, meta) {
  const document = await loadScopedDocument(auth, documentId);
  const access = requirePreparation(await accessFor(auth, document));
  const { open, approved } = await versionsOf(document.id);
  if (open) throw createHttpError(409, "This document already has an open draft");
  if (!approved) throw createHttpError(409, "Only an approved document can be revised");
  const { refinement: _refinement, ...approvedAi } = approved.aiResult ?? {};
  const reset = (items = []) => items.map(({ faculty_edited: _flag, ...item }) => ({ ...item, status: "retained" }));
  const content = { ...approved.content, clos: reset(approved.content.clos), proposed_additions: [] };
  if (content.units) content.units = reset(content.units).map((unit) => ({ ...unit, change_note: null }));
  await prisma.$transaction(async (tx) => {
    await lockDocument(document.id, tx);
    const version = await createVersion(
      { documentId: document.id, versionNumber: await nextVersionNumber(document.id, tx), status: "DRAFT", source: "NEW_REVISION", content, contentHash: hashContent(content), aiResult: { ...approvedAi, original: approved.content, generated: content }, parentVersionId: approved.id, createdById: auth.user.id },
      tx,
    );
    await tx.cdfDocument.update({ where: { id: document.id }, data: { cacTaskId: access.task.id, updatedAt: new Date() } });
    await taskNote(tx, access.task, auth, `New revision (version ${version.versionNumber}) started from approved version ${approved.versionNumber}`);
    await recordAudit(tx, { actorId: auth.user.id, action: "CDF_REVISION_STARTED", entityType: "cdf_document", entityId: document.id, newValues: { fromVersion: approved.versionNumber, versionNumber: version.versionNumber }, meta });
  });
  return getCdfDocument(auth, documentId);
}

// ---- export ------------------------------------------------------------------------------------------------------------

export async function exportCdf(auth, documentId, query, meta) {
  const document = await loadScopedDocument(auth, documentId);
  const { open, approved } = await versionsOf(document.id);
  const version = typeof query.versionId === "string" && query.versionId ? await findVersion({ id: query.versionId, documentId: document.id }) : (approved ?? open);
  if (!version) throw createHttpError(404, "There is no version to export");
  const content = buildCdfPdf({ document, version });
  await recordAudit(prisma, { actorId: auth.user.id, action: "CDF_EXPORTED", entityType: "cdf_document", entityId: document.id, newValues: { versionNumber: version.versionNumber, status: version.status, format: "pdf" }, meta });
  const safeTitle = document.title.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60) || "CDF";
  return { content, contentType: "application/pdf", fileName: `${safeTitle}_v${version.versionNumber}_${version.status === "APPROVED" ? "approved" : "DRAFT"}.pdf` };
}

