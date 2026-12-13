import { EVIDENCE_REQUEST_INTERVAL_HOURS } from "../config/folder.js";
import { prisma } from "../config/prisma.js";
import { addHours } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { getSectionScope } from "./allocation-common.js";
import { recordAudit } from "./audit.service.js";
import { loadFolder } from "./folder-access.service.js";
import { folderProgress, presentFolderSummary } from "./folder-progress.js";
import { SECTION_SUMMARY_INCLUDE } from "./folder.service.js";
import { listSemesters, resolveSemester } from "./task-common.js";

const STATES = ["NOT_CREATED", "IN_PROGRESS", "COMPLETE", "SUBMITTED", "OVERDUE"];

function summarize(items) {
  const average = items.length ? Math.round(items.reduce((total, item) => total + item.progress.percent, 0) / items.length) : 0;
  return {
    sections: items.length,
    notCreated: items.filter((item) => item.state === "NOT_CREATED").length,
    inProgress: items.filter((item) => item.state === "IN_PROGRESS").length,
    complete: items.filter((item) => item.state === "COMPLETE").length,
    submitted: items.filter((item) => item.status === "SUBMITTED").length,
    overdue: items.filter((item) => item.overdue).length,
    averageCompletion: average,
  };
}

function filterItems(items, { state, term }) {
  return items.filter((item) => {
    if (state === "OVERDUE" ? !item.overdue : STATES.includes(state) && item.state !== state && !(state === "SUBMITTED" && item.status === "SUBMITTED")) return false;
    if (!term) return true;
    const haystack = `${item.course.code} ${item.course.title} ${item.label} ${item.teacher?.fullName ?? ""}`.toLowerCase();
    return haystack.includes(term.toLowerCase());
  });
}

async function listSections(where, semesterId) {
  return prisma.courseSection.findMany({
    where: { AND: [where, { semesterId }, { allocation: { isNot: null } }] },
    include: SECTION_SUMMARY_INCLUDE,
    orderBy: [{ programCourse: { course: { code: "asc" } } }, { sectionCode: "asc" }],
  });
}

export async function listMonitoredFolders(auth, query) {
  if (!auth.permissions.has("folders.monitor")) throw createHttpError(403, "You are not allowed to monitor course folders");
  const [{ where }, semester] = await Promise.all([getSectionScope(auth), resolveSemester(query.semesterId)]);
  const programFilter = typeof query.programId === "string" && query.programId ? { programId: query.programId } : {};
  const [sections, semesters] = await Promise.all([listSections({ AND: [where, programFilter] }, semester.id), listSemesters()]);
  const items = sections.map((section) => presentFolderSummary(section, section.folder));
  const pagination = readPagination(query);
  const filtered = filterItems(items, { state: query.state, term: readSearchTerm(query) });
  const programs = [...new Map(sections.map((section) => [section.programCourse.program.id, section.programCourse.program])).values()];

  return {
    ...toPage(filtered.slice(pagination.skip, pagination.skip + pagination.take), filtered.length, pagination),
    summary: summarize(items),
    semester: { id: semester.id, name: semester.name },
    semesters,
    programs,
    canRequestEvidence: auth.permissions.has("folders.request_evidence"),
  };
}

export async function listAssignedFolders(auth, query) {
  if (!auth.permissions.has("folders.view_assigned")) throw createHttpError(403, "You are not allowed to view assigned folders");
  const semester = await resolveSemester(query.semesterId);
  const [assignments, semesters] = await Promise.all([
    prisma.focalPersonAssignment.findMany({ where: { focalPersonId: auth.user.id, semesterId: semester.id }, select: { courseId: true } }),
    listSemesters(),
  ]);
  const sections = await listSections({ courseId: { in: assignments.map((assignment) => assignment.courseId) } }, semester.id);
  const items = sections.map((section) => presentFolderSummary(section, section.folder));
  return {
    items: filterItems(items, { state: query.state, term: readSearchTerm(query) }),
    summary: { ...summarize(items), courses: assignments.length },
    semester: { id: semester.id, name: semester.name },
    semesters,
  };
}

export async function requestEvidence(auth, folderId, { message }, meta) {
  const { folder, access } = await loadFolder(auth, folderId);
  if (!access.canRequestEvidence) throw createHttpError(403, "Only the HOD or Chairman can request evidence");
  if (!["DRAFT", "RETURNED"].includes(folder.status)) throw createHttpError(409, "This folder has already been submitted");
  const progress = folderProgress(folder);
  if (progress.missing.length === 0) throw createHttpError(409, "Nothing is missing from this folder");

  const recent = await prisma.folderReminder.findFirst({
    where: { folderId: folder.id, reminderType: "EVIDENCE_REQUEST", sentAt: { gt: addHours(new Date(), -EVIDENCE_REQUEST_INTERVAL_HOURS) } },
    orderBy: { sentAt: "desc" },
  });
  if (recent) {
    const hours = Math.ceil((recent.sentAt.getTime() + EVIDENCE_REQUEST_INTERVAL_HOURS * 3600000 - Date.now()) / 3600000);
    throw createHttpError(429, `Evidence was already requested for this folder. You can request again in about ${hours} hours.`);
  }

  await prisma.$transaction(async (tx) => {
    const reminder = await tx.folderReminder.create({
      data: { folderId: folder.id, reminderType: "EVIDENCE_REQUEST", sentById: auth.user.id, message, missingItems: progress.missing },
    });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "FOLDER_EVIDENCE_REQUESTED",
      entityType: "course_folder",
      entityId: folder.id,
      newValues: { reminderId: reminder.id, missingItems: progress.missing.length },
      meta,
    });
  });
  return { requested: true, missingItems: progress.missing.length };
}
