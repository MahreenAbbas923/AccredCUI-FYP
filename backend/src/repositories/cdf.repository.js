import { prisma } from "../config/prisma.js";

const PERSON = { select: { id: true, fullName: true, designation: true } };

export const DOCUMENT_INCLUDE = {
  program: { select: { id: true, code: true, name: true } },
  course: { select: { id: true, code: true, title: true, theoryCreditHours: true, labCreditHours: true } },
  department: { select: { id: true, code: true, name: true } },
  createdBy: PERSON,
  cacTask: { select: { id: true, taskType: true, status: true, deadline: true, assignedToId: true } },
};

const VERSION_SUMMARY = {
  id: true, versionNumber: true, status: true, source: true, contentHash: true, validatedContentHash: true, validatedAt: true, createdAt: true,
  updatedAt: true, submittedAt: true, reviewedAt: true, parentVersionId: true, createdBy: PERSON, submittedBy: PERSON, reviewedBy: PERSON,
};

export function findDocumentsPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.cdfDocument.findMany({
      where,
      skip,
      take,
      orderBy: { updatedAt: "desc" },
      include: { ...DOCUMENT_INCLUDE, versions: { select: { id: true, versionNumber: true, status: true, updatedAt: true }, orderBy: { versionNumber: "desc" } } },
    }),
    db.cdfDocument.count({ where }),
  ]);
}

export function findDocument(where, db = prisma) {
  return db.cdfDocument.findFirst({ where, include: DOCUMENT_INCLUDE });
}

export function findVersionSummaries(documentId, db = prisma) {
  return db.cdfVersion.findMany({ where: { documentId }, select: VERSION_SUMMARY, orderBy: { versionNumber: "desc" } });
}

export function findVersion(where, db = prisma) {
  return db.cdfVersion.findFirst({ where, include: { createdBy: PERSON, submittedBy: PERSON, reviewedBy: PERSON } });
}

export function findComments(documentId, db = prisma) {
  return db.cdfReviewComment.findMany({
    where: { version: { documentId } },
    include: { author: PERSON, version: { select: { versionNumber: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export function createDocument(data, db = prisma) {
  return db.cdfDocument.create({ data, include: DOCUMENT_INCLUDE });
}

export function touchDocument(id, db = prisma) {
  return db.cdfDocument.update({ where: { id }, data: { updatedAt: new Date() } });
}

export function createVersion(data, db = prisma) {
  return db.cdfVersion.create({ data });
}

export function updateVersion(id, data, db = prisma) {
  return db.cdfVersion.update({ where: { id }, data });
}

export function updateVersions(where, data, db = prisma) {
  return db.cdfVersion.updateMany({ where, data });
}

export function createComment(data, db = prisma) {
  return db.cdfReviewComment.create({ data });
}

export async function nextVersionNumber(documentId, db = prisma) {
  const latest = await db.cdfVersion.findFirst({ where: { documentId }, select: { versionNumber: true }, orderBy: { versionNumber: "desc" } });
  return (latest?.versionNumber ?? 0) + 1;
}

// Serialises workflow changes of one document (row lock for the rest of the transaction).
export function lockDocument(id, db) {
  return db.$executeRaw`SELECT 1 FROM "cdf_documents" WHERE "id" = ${id}::uuid FOR UPDATE`;
}
