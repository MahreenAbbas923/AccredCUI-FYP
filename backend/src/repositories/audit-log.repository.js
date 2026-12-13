import { prisma } from "../config/prisma.js";

export function createAuditLog(data, db = prisma) {
  return db.auditLog.create({ data });
}

export function findAuditLogsPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.auditLog.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: { actor: { select: { id: true, fullName: true, email: true } } },
    }),
    db.auditLog.count({ where }),
  ]);
}

export function findRecentAuditLogs({ where = {}, take }, db = prisma) {
  return db.auditLog.findMany({
    where,
    take,
    orderBy: { createdAt: "desc" },
    include: { actor: { select: { fullName: true } } },
  });
}

export async function findAuditActions(db = prisma) {
  const rows = await db.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } });
  return rows.map((row) => row.action);
}
