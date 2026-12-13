import { ASSESSMENT_SLOTS, DOCUMENT_LABELS, DOCUMENT_TYPES, SAMPLE_LEVELS } from "../config/folder.js";
import { prisma } from "../config/prisma.js";
import { FOLDER_PROGRESS_SELECT } from "../repositories/folder.repository.js";
import { toDateOnly } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { recordAudit } from "./audit.service.js";
import { loadFolder } from "./folder-access.service.js";
import { folderProgress, folderState, isFolderOverdue, presentFolderSummary } from "./folder-progress.js";
import { listSemesters, resolveSemester } from "./task-common.js";

export const SECTION_SUMMARY_INCLUDE = {
  semester: { select: { id: true, name: true, folderDeadline: true } },
  programCourse: { select: { program: { select: { id: true, code: true, name: true } }, course: { select: { id: true, code: true, title: true } } } },
  allocation: { select: { facultyMemberId: true, facultyMember: { select: { id: true, fullName: true } } } },
  folder: { select: FOLDER_PROGRESS_SELECT },
};

function presentFile(file) {
  return file
    ? { id: file.id, name: file.originalName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, uploadedAt: file.createdAt, uploadedBy: file.uploadedBy?.fullName ?? null }
    : null;
}

export async function listMyFolders(auth, query) {
  if (!auth.permissions.has("folders.manage_own")) throw createHttpError(403, "You are not allowed to manage course folders");
  const semester = await resolveSemester(query.semesterId);
  const [sections, semesters] = await Promise.all([
    prisma.courseSection.findMany({
      where: { semesterId: semester.id, allocation: { is: { facultyMemberId: auth.user.id } } },
      include: SECTION_SUMMARY_INCLUDE,
      orderBy: [{ programCourse: { course: { code: "asc" } } }, { sectionCode: "asc" }],
    }),
    listSemesters(),
  ]);
  const items = sections.map((section) => presentFolderSummary(section, section.folder));
  return {
    semester: { id: semester.id, name: semester.name, folderDeadline: toDateOnly(semester.folderDeadline) },
    semesters,
    items,
    summary: {
      sections: items.length,
      created: items.filter((item) => item.folderId).length,
      complete: items.filter((item) => item.progress.percent === 100).length,
      submitted: items.filter((item) => item.status === "SUBMITTED").length,
      overdue: items.filter((item) => item.overdue).length,
    },
  };
}

export async function createFolder(auth, sectionId, meta) {
  if (!auth.permissions.has("folders.manage_own")) throw createHttpError(403, "You are not allowed to manage course folders");
  const section = await prisma.courseSection.findFirst({
    where: { id: sectionId, allocation: { is: { facultyMemberId: auth.user.id } } },
    include: { semester: true, folder: true, programCourse: { include: { program: true, course: true } } },
  });
  if (!section) throw createHttpError(404, "This section is not allocated to you");
  if (section.folder) return { id: section.folder.id };

  const folder = await prisma.$transaction(async (tx) => {
    const created = await tx.courseFolder.create({ data: { sectionId, deadline: section.semester.folderDeadline, createdById: auth.user.id } });
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "FOLDER_CREATED",
      entityType: "course_folder",
      entityId: created.id,
      newValues: { course: section.programCourse.course.code, section: `${section.programCourse.program.code}-${section.sectionCode}`, semester: section.semester.name },
      meta,
    });
    return created;
  });
  return { id: folder.id };
}

export async function getFolderDetail(auth, folderId) {
  const { folder, access } = await loadFolder(auth, folderId);
  const { program, course } = folder.section.programCourse;
  const progress = folderProgress(folder);
  const deadline = folder.deadline ?? folder.section.semester.folderDeadline;

  return {
    folder: {
      id: folder.id,
      status: folder.status,
      state: folderState(folder),
      version: folder.version,
      deadline: toDateOnly(deadline),
      overdue: isFolderOverdue(folder, deadline),
      submittedAt: folder.submittedAt,
      createdAt: folder.createdAt,
    },
    section: {
      id: folder.section.id,
      label: `${program.code}-${folder.section.sectionCode}`,
      semester: folder.section.semester.name,
      program: { code: program.code, name: program.name },
      course: { code: course.code, title: course.title, creditHours: course.theoryCreditHours + course.labCreditHours },
      teacher: folder.section.allocation?.facultyMember ?? null,
    },
    progress,
    documents: DOCUMENT_TYPES.map((documentType) => {
      const document = folder.documents.find((item) => item.documentType === documentType);
      return { documentType, label: DOCUMENT_LABELS[documentType], attachedAt: document?.attachedAt ?? null, file: presentFile(document?.file) };
    }),
    assessments: ASSESSMENT_SLOTS.map((slot) => {
      const assessment = folder.assessments.find((item) => item.assessmentType === slot.assessmentType && item.sequenceNumber === slot.sequenceNumber);
      return {
        ...slot,
        heldOn: toDateOnly(assessment?.heldOn),
        totalMarks: assessment?.totalMarks != null ? Number(assessment.totalMarks) : null,
        file: presentFile(assessment?.file),
        samples: SAMPLE_LEVELS.map((performanceLevel) => {
          const sample = assessment?.samples.find((item) => item.performanceLevel === performanceLevel);
          return { performanceLevel, obtainedMarks: sample ? Number(sample.obtainedMarks) : null, file: presentFile(sample?.file) };
        }),
      };
    }),
    reminders: folder.reminders.map((reminder) => ({
      id: reminder.id,
      type: reminder.reminderType,
      message: reminder.message,
      missingItems: reminder.missingItems,
      sentBy: reminder.sentBy?.fullName ?? "AccredCUI",
      sentAt: reminder.sentAt,
    })),
    access,
  };
}

export async function submitFolder(auth, folderId, meta) {
  const { folder, access } = await loadFolder(auth, folderId);
  if (!access.canSubmit) throw createHttpError(403, "Only the course teacher can submit this folder");
  const progress = folderProgress(folder);
  if (progress.percent < 100) {
    throw createHttpError(409, `The folder is ${progress.percent}% complete. Upload the ${progress.missing.length} missing items before submitting.`);
  }
  await prisma.$transaction(async (tx) => {
    await tx.courseFolder.update({ where: { id: folder.id }, data: { status: "SUBMITTED", submittedAt: new Date() } });
    await recordAudit(tx, { actorId: auth.user.id, action: "FOLDER_SUBMITTED", entityType: "course_folder", entityId: folder.id, newValues: { version: folder.version }, meta });
  });
  return getFolderDetail(auth, folderId);
}
