import { createAuditLog, findAuditActions, findAuditLogsPage } from "../repositories/audit-log.repository.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";

function toJson(values) {
  return values === undefined || values === null ? undefined : JSON.parse(JSON.stringify(values));
}

export function recordAudit(db, { actorId = null, action, entityType, entityId = null, oldValues, newValues, meta = {} }) {
  return createAuditLog(
    {
      actorId,
      action,
      entityType,
      entityId,
      oldValues: toJson(oldValues),
      newValues: toJson(newValues),
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    },
    db,
  );
}

export async function listAuditLogs(query) {
  const pagination = readPagination(query);
  const term = readSearchTerm(query);
  const where = {
    ...(typeof query.action === "string" && query.action ? { action: query.action } : {}),
    ...(term
      ? {
          OR: [
            { action: { contains: term, mode: "insensitive" } },
            { entityType: { contains: term, mode: "insensitive" } },
            { actor: { fullName: { contains: term, mode: "insensitive" } } },
            { actor: { email: { contains: term, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [logs, total] = await findAuditLogsPage({ where, skip: pagination.skip, take: pagination.take });
  const actions = await findAuditActions();

  return {
    ...toPage(
      logs.map((log) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        actor: log.actor,
        oldValues: log.oldValues,
        newValues: log.newValues,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
      })),
      total,
      pagination,
    ),
    actions,
  };
}
