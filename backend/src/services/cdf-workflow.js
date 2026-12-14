// Pure rules of the CLO/CDF workflow inside CAC tasks. They reuse the existing CAC permissions:
//   - preparing (generate, edit, validate, refine, submit): the CAC member who owns an open matching task (cac_tasks.update_own)
//   - reviewing (return for correction, approve): the CAC Head (cac_tasks.manage)
//   - viewing: the CAC member for courses of their own tasks, the CAC Head and the University Admin (cac_tasks.view) in scope
// The service enforces them on every request; the frontend only uses them to show or hide buttons.
import { EDITABLE_STATUSES, OPEN_STATUSES, TASK_TYPES_FOR_KIND } from "../config/cdf.js";
import { createHttpError } from "../utils/http-error.js";

export const TRANSITIONS = {
  submit: { from: ["DRAFT", "RETURNED"], to: "SUBMITTED" },
  return: { from: ["SUBMITTED"], to: "RETURNED" },
  approve: { from: ["SUBMITTED"], to: "APPROVED" },
};

export function kindForTask(taskType) {
  return Object.entries(TASK_TYPES_FOR_KIND).find(([, types]) => types.includes(taskType))?.[0] ?? null;
}

export function canPrepareRole(auth) {
  return auth.roleCode === "CAC_MEMBER" && auth.permissions.has("cac_tasks.update_own");
}

export function canReviewRole(auth) {
  return auth.permissions.has("cac_tasks.manage");
}

export function canViewRole(auth) {
  return canPrepareRole(auth) || auth.permissions.has("cac_tasks.manage") || auth.permissions.has("cac_tasks.view");
}

// Documents a user may open. CAC members only see documents of courses they hold tasks for.
export function documentScopeWhere(scope, auth, memberCourseIds = []) {
  if (auth.roleCode === "CAC_MEMBER") return { courseId: { in: memberCourseIds }, departmentId: { in: scope.departmentIds } };
  if (!auth.permissions.has("cac_tasks.manage") && !auth.permissions.has("cac_tasks.view")) return { id: { in: [] } };
  return scope.all ? {} : { departmentId: { in: scope.departmentIds } };
}

// The CAC member may prepare a document of a course only through their own open task of a matching type.
export function preparationAccess({ auth, courseId, kind, tasks = [] }) {
  if (!canPrepareRole(auth)) {
    return { allowed: false, reason: "CLOs and CDFs are prepared by the CAC member assigned to the task" };
  }
  const types = TASK_TYPES_FOR_KIND[kind] ?? [];
  const task = tasks.find((item) => item.assignedToId === auth.user.id && item.courseId === courseId && types.includes(item.taskType) && item.status !== "DONE");
  return task
    ? { allowed: true, task }
    : { allowed: false, reason: `You need an open CAC task (${types.map((type) => type.replaceAll("_", " ").toLowerCase()).join(" or ")}) for this course` };
}

export function requirePreparation(access) {
  if (!access.allowed) throw createHttpError(403, access.reason);
  return access;
}

export function isOpen(version) {
  return OPEN_STATUSES.includes(version?.status);
}

export function isEditable(version) {
  return EDITABLE_STATUSES.includes(version?.status);
}

// Reasons a version cannot be submitted yet. Validation must match the current content and report no errors.
export function submissionBlockers(version) {
  const blockers = [];
  if (!isEditable(version)) blockers.push("Only a draft or a returned version can be submitted");
  if (!version?.validationReport || version.validatedContentHash !== version.contentHash) {
    blockers.push("Validate the current content before submitting");
  } else if ((version.validationReport.counts?.errors ?? 0) > 0) {
    blockers.push(`Resolve the ${version.validationReport.counts.errors} validation error(s) before submitting`);
  }
  return blockers;
}

export function checkTransition(action, version, auth) {
  const rule = TRANSITIONS[action];
  if (!rule) throw createHttpError(400, "Unknown workflow action");
  const allowed = action === "submit" ? canPrepareRole(auth) : canReviewRole(auth);
  if (!allowed) {
    throw createHttpError(403, action === "submit" ? "Only the assigned CAC member can submit this draft" : "Only the CAC Head can return or approve CLOs and CDFs");
  }
  if (!version || !rule.from.includes(version.status)) {
    throw createHttpError(409, `This version is ${version ? version.status.toLowerCase() : "missing"} and cannot be ${action === "return" ? "returned" : `${action}d`}`);
  }
  if (action === "submit") {
    const blockers = submissionBlockers(version);
    if (blockers.length > 0) throw createHttpError(409, blockers[0], { blockers });
  }
  return rule.to;
}

// Flags for the frontend. They mirror the checks above; the backend still enforces each action.
export function documentActions({ auth, access, open, approved }) {
  const prepare = Boolean(access?.allowed);
  return {
    canEdit: prepare && isEditable(open),
    canValidate: prepare && isEditable(open),
    canRefine: prepare && isEditable(open),
    canSubmit: prepare && isEditable(open) && submissionBlockers(open).length === 0,
    submitBlockers: open ? submissionBlockers(open) : [],
    canReview: canReviewRole(auth) && open?.status === "SUBMITTED",
    canComment: (prepare || canReviewRole(auth)) && Boolean(open ?? approved),
    canStartRevision: prepare && !open && Boolean(approved),
    canExport: true,
  };
}
