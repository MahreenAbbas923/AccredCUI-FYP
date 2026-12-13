import { prisma } from "../config/prisma.js";

export function findPendingResetRequest(userId, db = prisma) {
  return db.passwordResetRequest.findFirst({ where: { userId, status: "PENDING" } });
}

export function createResetRequest(userId, db = prisma) {
  return db.passwordResetRequest.create({ data: { userId } });
}

export function completeResetRequests(userId, resolvedById, db = prisma) {
  return db.passwordResetRequest.updateMany({
    where: { userId, status: "PENDING" },
    data: { status: "COMPLETED", resolvedAt: new Date(), resolvedById },
  });
}

export function countResetRequestsSince(since, db = prisma) {
  return db.passwordResetRequest.count({ where: { requestedAt: { gte: since } } });
}
