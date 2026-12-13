import { prisma } from "../config/prisma.js";

const FILE_SELECT = { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true, uploadedBy: { select: { id: true, fullName: true } } } };

export const FOLDER_PROGRESS_SELECT = {
  id: true,
  status: true,
  deadline: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
  documents: { select: { documentType: true } },
  assessments: { select: { assessmentType: true, sequenceNumber: true, fileId: true, samples: { select: { performanceLevel: true } } } },
  reminders: { select: { sentAt: true, reminderType: true }, orderBy: { sentAt: "desc" }, take: 1 },
};

export const FOLDER_DETAIL_INCLUDE = {
  section: {
    include: {
      semester: { select: { id: true, name: true, folderDeadline: true, endDate: true } },
      programCourse: {
        select: {
          program: { select: { id: true, code: true, name: true, departmentId: true } },
          course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true, departmentId: true } },
        },
      },
      allocation: { select: { facultyMemberId: true, facultyMember: { select: { id: true, fullName: true, email: true } } } },
    },
  },
  documents: { include: { file: FILE_SELECT } },
  assessments: { include: { file: FILE_SELECT, samples: { include: { file: FILE_SELECT } } } },
  reminders: { orderBy: { sentAt: "desc" }, take: 20, include: { sentBy: { select: { id: true, fullName: true } } } },
};

export function findFolderDetail(id, db = prisma) {
  return db.courseFolder.findUnique({ where: { id }, include: FOLDER_DETAIL_INCLUDE });
}

export function findFileReferences(fileId, db = prisma) {
  return db.storedFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      storageKey: true,
      originalName: true,
      mimeType: true,
      folderDocuments: { select: { folderId: true } },
      assessments: { select: { folderId: true } },
      studentSamples: { select: { assessment: { select: { folderId: true } } } },
    },
  });
}
