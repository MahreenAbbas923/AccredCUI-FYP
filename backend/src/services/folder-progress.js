import { ASSESSMENT_SLOTS, DOCUMENT_LABELS, REQUIRED_DOCUMENT_TYPES, REQUIRED_ITEMS, SAMPLE_LABELS, SAMPLE_LEVELS } from "../config/folder.js";
import { toDateOnly, today } from "../utils/dates.js";

export function folderProgress(folder) {
  if (!folder) {
    return { completed: 0, required: REQUIRED_ITEMS, percent: 0, missing: [] };
  }
  const documents = new Set(folder.documents.map((document) => document.documentType));
  const missing = REQUIRED_DOCUMENT_TYPES.filter((type) => !documents.has(type)).map((type) => DOCUMENT_LABELS[type]);

  for (const slot of ASSESSMENT_SLOTS) {
    const assessment = folder.assessments.find((item) => item.assessmentType === slot.assessmentType && item.sequenceNumber === slot.sequenceNumber);
    if (!assessment?.fileId) missing.push(`${slot.label} paper`);
    const levels = new Set((assessment?.samples ?? []).map((sample) => sample.performanceLevel));
    missing.push(...SAMPLE_LEVELS.filter((level) => !levels.has(level)).map((level) => `${slot.label} ${SAMPLE_LABELS[level]} sample`));
  }

  const completed = REQUIRED_ITEMS - missing.length;
  return { completed, required: REQUIRED_ITEMS, percent: Math.floor((completed / REQUIRED_ITEMS) * 100), missing };
}

export function folderState(folder, deadline) {
  if (!folder) return "NOT_CREATED";
  if (folder.status !== "DRAFT") return folder.status;
  return folderProgress(folder).percent === 100 ? "COMPLETE" : "IN_PROGRESS";
}

export function isFolderOverdue(folder, deadline) {
  const due = folder?.deadline ?? deadline;
  return Boolean(due) && due < today() && (!folder || ["DRAFT", "RETURNED"].includes(folder.status));
}

export function presentFolderSummary(section, folder) {
  const { program, course } = section.programCourse;
  const deadline = folder?.deadline ?? section.semester.folderDeadline ?? null;
  const progress = folderProgress(folder);
  return {
    sectionId: section.id,
    folderId: folder?.id ?? null,
    label: `${program.code}-${section.sectionCode}`,
    semester: { id: section.semester.id, name: section.semester.name },
    program: { id: program.id, code: program.code, name: program.name },
    course: { id: course.id, code: course.code, title: course.title },
    teacher: section.allocation?.facultyMember ?? null,
    state: folderState(folder),
    status: folder?.status ?? null,
    deadline: toDateOnly(deadline),
    overdue: isFolderOverdue(folder, deadline),
    submittedAt: folder?.submittedAt ?? null,
    lastReminderAt: folder?.reminders?.[0]?.sentAt ?? null,
    progress: { completed: progress.completed, required: progress.required, percent: progress.percent, missingCount: progress.missing.length },
  };
}
