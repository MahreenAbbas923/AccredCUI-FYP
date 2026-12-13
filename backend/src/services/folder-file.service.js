import { randomUUID, createHash } from "node:crypto";
import { ALLOWED_FILE_TYPES, ASSESSMENT_SLOTS, DOCUMENT_TYPES, MAX_FILE_BYTES, SAMPLE_LEVELS, SIGNED_URL_SECONDS } from "../config/folder.js";
import { prisma } from "../config/prisma.js";
import { findFileReferences } from "../repositories/folder.repository.js";
import { detectFileType, safeFileName } from "../utils/file-type.js";
import { createHttpError } from "../utils/http-error.js";
import { recordAudit } from "./audit.service.js";
import { loadFolder } from "./folder-access.service.js";
import { createSignedUrl, deleteObject, putObject } from "./storage.service.js";

function requireSlot(assessmentType, sequenceNumber) {
  const slot = ASSESSMENT_SLOTS.find((item) => item.assessmentType === assessmentType && item.sequenceNumber === sequenceNumber);
  if (!slot) throw createHttpError(404, "Unknown assessment");
  return slot;
}

function requireDocumentType(documentType) {
  if (!DOCUMENT_TYPES.includes(documentType)) throw createHttpError(404, "Unknown document type");
}

function requireLevel(level) {
  if (!SAMPLE_LEVELS.includes(level)) throw createHttpError(404, "Unknown sample level");
}

function inspectUpload(upload) {
  if (!upload?.buffer || upload.buffer.length === 0) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { file: "Choose a file to upload" } });
  }
  if (upload.buffer.length > MAX_FILE_BYTES) {
    throw createHttpError(413, `Files can be at most ${MAX_FILE_BYTES / (1024 * 1024)} MB`);
  }
  const mimeType = detectFileType(upload.buffer);
  if (!mimeType || !ALLOWED_FILE_TYPES[mimeType]) {
    throw createHttpError(415, "Only PDF, PNG and JPEG files can be uploaded");
  }
  return { mimeType, checksum: createHash("sha256").update(upload.buffer).digest("hex") };
}

async function storeUpload(auth, folderId, upload) {
  const { mimeType, checksum } = inspectUpload(upload);
  const originalName = (upload.fileName || "file").slice(0, 255);
  const storageKey = `folders/${folderId}/${randomUUID()}-${safeFileName(originalName)}`;
  await putObject({ key: storageKey, body: upload.buffer, contentType: mimeType, checksum });
  return { originalName, storageKey, mimeType, sizeBytes: upload.buffer.length, checksumSha256: checksum, uploadedById: auth.user.id };
}

async function withStoredFile(auth, folderId, upload, work) {
  const fileData = await storeUpload(auth, folderId, upload);
  let replacedFileId;
  try {
    replacedFileId = await prisma.$transaction(async (tx) => {
      const file = await tx.storedFile.create({ data: fileData });
      return work(tx, file);
    });
  } catch (error) {
    await deleteObject(fileData.storageKey);
    throw error;
  }
  if (replacedFileId) await removeStoredFiles([replacedFileId]);
}

async function removeStoredFiles(fileIds) {
  try {
    const files = await prisma.storedFile.findMany({ where: { id: { in: fileIds.filter(Boolean) } }, select: { id: true, storageKey: true } });
    for (const file of files) {
      await prisma.storedFile.delete({ where: { id: file.id } });
      await deleteObject(file.storageKey);
    }
  } catch (error) {
    console.error(`Could not clean up replaced files: ${error.message}`);
  }
}

function auditFolder(tx, auth, folderId, action, values, meta) {
  return recordAudit(tx, { actorId: auth.user.id, action, entityType: "course_folder", entityId: folderId, newValues: values, meta });
}

function readMarks(value, field, label) {
  const marks = Number(value);
  if (value === undefined || value === null || value === "" || !Number.isFinite(marks) || marks < 0 || marks > 9999.99 || Math.round(marks * 100) !== marks * 100) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { [field]: `${label} must be a number with at most two decimals` } });
  }
  return marks;
}

function readDate(value, field, label) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? "")) || Number.isNaN(date.getTime())) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { [field]: `${label} must be a valid date` } });
  }
  return date;
}

export async function saveDocument(auth, folderId, documentType, upload, meta) {
  requireDocumentType(documentType);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  await withStoredFile(auth, folder.id, upload, async (tx, file) => {
    const existing = await tx.folderDocument.findUnique({ where: { folderId_documentType: { folderId: folder.id, documentType } } });
    await tx.folderDocument.upsert({
      where: { folderId_documentType: { folderId: folder.id, documentType } },
      update: { fileId: file.id, attachedAt: new Date() },
      create: { folderId: folder.id, documentType, fileId: file.id },
    });
    await auditFolder(tx, auth, folder.id, existing ? "FOLDER_DOCUMENT_REPLACED" : "FOLDER_DOCUMENT_UPLOADED", { documentType, file: file.originalName }, meta);
    return existing?.fileId;
  });
}

export async function deleteDocument(auth, folderId, documentType, meta) {
  requireDocumentType(documentType);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  const document = await prisma.folderDocument.findUnique({ where: { folderId_documentType: { folderId: folder.id, documentType } } });
  if (!document) throw createHttpError(404, "Document not found");
  await prisma.$transaction(async (tx) => {
    await tx.folderDocument.delete({ where: { id: document.id } });
    await auditFolder(tx, auth, folder.id, "FOLDER_DOCUMENT_DELETED", { documentType }, meta);
  });
  await removeStoredFiles([document.fileId]);
}

export async function saveAssessment(auth, folderId, assessmentType, sequenceNumber, upload, fields, meta) {
  const slot = requireSlot(assessmentType, sequenceNumber);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  const heldOn = readDate(fields.heldOn, "heldOn", "Date held");
  const totalMarks = readMarks(fields.totalMarks, "totalMarks", "Total marks");
  if (totalMarks <= 0) throw createHttpError(400, "Please correct the highlighted fields", { fields: { totalMarks: "Total marks must be more than 0" } });
  const key = { folderId_assessmentType_sequenceNumber: { folderId: folder.id, assessmentType, sequenceNumber } };
  const highestSample = await prisma.studentSample.aggregate({
    where: { assessment: { folderId: folder.id, assessmentType, sequenceNumber } },
    _max: { obtainedMarks: true },
  });
  if (highestSample._max.obtainedMarks !== null && Number(highestSample._max.obtainedMarks) > totalMarks) {
    throw createHttpError(400, "Please correct the highlighted fields", {
      fields: { totalMarks: `A saved sample has ${Number(highestSample._max.obtainedMarks)} marks; total marks cannot be lower` },
    });
  }

  if (!upload?.buffer?.length) {
    const existing = await prisma.assessment.findUnique({ where: key });
    if (!existing?.fileId) throw createHttpError(400, "Please correct the highlighted fields", { fields: { file: "Upload the assessment paper" } });
    await prisma.$transaction(async (tx) => {
      await tx.assessment.update({ where: { id: existing.id }, data: { heldOn, totalMarks } });
      await auditFolder(tx, auth, folder.id, "ASSESSMENT_UPDATED", { assessment: slot.label, heldOn: fields.heldOn, totalMarks }, meta);
    });
    return;
  }

  await withStoredFile(auth, folder.id, upload, async (tx, file) => {
    const existing = await tx.assessment.findUnique({ where: key });
    await tx.assessment.upsert({
      where: key,
      update: { fileId: file.id, heldOn, totalMarks, uploadedById: auth.user.id },
      create: { folderId: folder.id, assessmentType, sequenceNumber, heldOn, totalMarks, fileId: file.id, uploadedById: auth.user.id },
    });
    await auditFolder(tx, auth, folder.id, existing?.fileId ? "ASSESSMENT_REPLACED" : "ASSESSMENT_UPLOADED", { assessment: slot.label, file: file.originalName, totalMarks }, meta);
    return existing?.fileId;
  });
}

export async function deleteAssessment(auth, folderId, assessmentType, sequenceNumber, meta) {
  const slot = requireSlot(assessmentType, sequenceNumber);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  const assessment = await prisma.assessment.findUnique({
    where: { folderId_assessmentType_sequenceNumber: { folderId: folder.id, assessmentType, sequenceNumber } },
    include: { samples: { select: { id: true, fileId: true } } },
  });
  if (!assessment?.fileId) throw createHttpError(404, "Assessment paper not found");
  await prisma.$transaction(async (tx) => {
    if (assessment.samples.length === 0) {
      await tx.assessment.delete({ where: { id: assessment.id } });
    } else {
      await tx.assessment.update({ where: { id: assessment.id }, data: { fileId: null, heldOn: null, totalMarks: null } });
    }
    await auditFolder(tx, auth, folder.id, "ASSESSMENT_DELETED", { assessment: slot.label, samplesKept: assessment.samples.length }, meta);
  });
  await removeStoredFiles([assessment.fileId]);
}

function findAssessment(folderId, assessmentType, sequenceNumber) {
  return prisma.assessment.findUnique({ where: { folderId_assessmentType_sequenceNumber: { folderId, assessmentType, sequenceNumber } } });
}

export async function saveSample(auth, folderId, assessmentType, sequenceNumber, level, upload, fields, meta) {
  const slot = requireSlot(assessmentType, sequenceNumber);
  requireLevel(level);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  const assessment = await findAssessment(folder.id, assessmentType, sequenceNumber);
  const obtainedMarks = readMarks(fields.obtainedMarks, "obtainedMarks", "Obtained marks");
  if (assessment?.totalMarks != null && obtainedMarks > Number(assessment.totalMarks)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { obtainedMarks: `Cannot exceed the total marks (${Number(assessment.totalMarks)})` } });
  }
  if (fields.identityHiddenConfirmed !== true && fields.identityHiddenConfirmed !== "true") {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { identityHiddenConfirmed: "Confirm that the student's name and registration number are hidden" } });
  }
  if (!upload?.buffer?.length) {
    const existing = assessment && (await prisma.studentSample.findUnique({ where: { assessmentId_performanceLevel: { assessmentId: assessment.id, performanceLevel: level } } }));
    if (!existing) throw createHttpError(400, "Please correct the highlighted fields", { fields: { file: "Upload the student sample" } });
    await prisma.$transaction(async (tx) => {
      await tx.studentSample.update({ where: { id: existing.id }, data: { obtainedMarks } });
      await auditFolder(tx, auth, folder.id, "SAMPLE_UPDATED", { assessment: slot.label, level, obtainedMarks }, meta);
    });
    return;
  }

  await withStoredFile(auth, folder.id, upload, async (tx, file) => {
    const slotRow = await tx.assessment.upsert({
      where: { folderId_assessmentType_sequenceNumber: { folderId: folder.id, assessmentType, sequenceNumber } },
      update: {},
      create: { folderId: folder.id, assessmentType, sequenceNumber, uploadedById: auth.user.id },
    });
    const key = { assessmentId_performanceLevel: { assessmentId: slotRow.id, performanceLevel: level } };
    const existing = await tx.studentSample.findUnique({ where: key });
    await tx.studentSample.upsert({
      where: key,
      update: { fileId: file.id, obtainedMarks, identityHiddenConfirmed: true, uploadedById: auth.user.id },
      create: { assessmentId: slotRow.id, performanceLevel: level, fileId: file.id, obtainedMarks, identityHiddenConfirmed: true, uploadedById: auth.user.id },
    });
    await auditFolder(tx, auth, folder.id, existing ? "SAMPLE_REPLACED" : "SAMPLE_UPLOADED", { assessment: slot.label, level, file: file.originalName, obtainedMarks }, meta);
    return existing?.fileId;
  });
}

export async function deleteSample(auth, folderId, assessmentType, sequenceNumber, level, meta) {
  const slot = requireSlot(assessmentType, sequenceNumber);
  requireLevel(level);
  const { folder } = await loadFolder(auth, folderId, { edit: true });
  const assessment = await findAssessment(folder.id, assessmentType, sequenceNumber);
  const sample = assessment && (await prisma.studentSample.findUnique({ where: { assessmentId_performanceLevel: { assessmentId: assessment.id, performanceLevel: level } } }));
  if (!sample) throw createHttpError(404, "Sample not found");
  await prisma.$transaction(async (tx) => {
    await tx.studentSample.delete({ where: { id: sample.id } });
    if (!assessment.fileId && (await tx.studentSample.count({ where: { assessmentId: assessment.id } })) === 0) {
      await tx.assessment.delete({ where: { id: assessment.id } });
    }
    await auditFolder(tx, auth, folder.id, "SAMPLE_DELETED", { assessment: slot.label, level }, meta);
  });
  await removeStoredFiles([sample.fileId]);
}

export async function getFileUrl(auth, fileId, disposition) {
  const file = await findFileReferences(fileId);
  if (!file) throw createHttpError(404, "File not found");
  const folderIds = [
    ...file.folderDocuments.map((item) => item.folderId),
    ...file.assessments.map((item) => item.folderId),
    ...file.studentSamples.map((item) => item.assessment.folderId),
  ];
  if (folderIds.length === 0) throw createHttpError(404, "File not found");
  await loadFolder(auth, folderIds[0]);

  return {
    url: await createSignedUrl({ key: file.storageKey, fileName: file.originalName, mimeType: file.mimeType, disposition: disposition === "attachment" ? "attachment" : "inline" }),
    expiresInSeconds: SIGNED_URL_SECONDS,
  };
}
