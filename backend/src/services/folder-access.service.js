import { EDITABLE_FOLDER_STATUSES } from "../config/folder.js";
import { prisma } from "../config/prisma.js";
import { findFolderDetail } from "../repositories/folder.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { getSectionScope } from "./allocation-common.js";

export async function canMonitorSection(auth, sectionId) {
  if (!auth.permissions.has("folders.monitor")) return false;
  const { where } = await getSectionScope(auth);
  return (await prisma.courseSection.count({ where: { AND: [{ id: sectionId }, where] } })) > 0;
}

export async function isAssignedFocalPerson(auth, folder) {
  if (!auth.permissions.has("folders.view_assigned")) return false;
  const { course } = folder.section.programCourse;
  return (await prisma.focalPersonAssignment.count({ where: { focalPersonId: auth.user.id, courseId: course.id, semesterId: folder.section.semester.id } })) > 0;
}

export function isFolderOwner(auth, folder) {
  return auth.permissions.has("folders.manage_own") && folder.section.allocation?.facultyMemberId === auth.user.id;
}

export async function resolveFolderAccess(auth, folder) {
  const owner = isFolderOwner(auth, folder);
  const monitor = !owner && (await canMonitorSection(auth, folder.sectionId));
  const focal = !owner && !monitor && (await isAssignedFocalPerson(auth, folder));
  return {
    canView: owner || monitor || focal,
    canEdit: owner && EDITABLE_FOLDER_STATUSES.includes(folder.status),
    canSubmit: owner && EDITABLE_FOLDER_STATUSES.includes(folder.status),
    canRequestEvidence: monitor && auth.permissions.has("folders.request_evidence"),
    role: owner ? "OWNER" : monitor ? "MONITOR" : focal ? "FOCAL_PERSON" : null,
  };
}

export async function loadFolder(auth, folderId, { edit = false } = {}) {
  const folder = await findFolderDetail(folderId);
  if (!folder) throw createHttpError(404, "Course folder not found");
  const access = await resolveFolderAccess(auth, folder);
  if (!access.canView) throw createHttpError(404, "Course folder not found");
  if (edit && !access.canEdit) {
    throw createHttpError(isFolderOwner(auth, folder) ? 409 : 403, isFolderOwner(auth, folder) ? "This folder has been submitted and can no longer be changed" : "Only the course teacher can change this folder");
  }
  return { folder, access };
}
