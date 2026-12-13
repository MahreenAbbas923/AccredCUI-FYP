import { prisma } from "../config/prisma.js";
import { RESET_REQUEST_WINDOW_DAYS, TEMPORARY_PASSWORD_HOURS } from "../config/security.js";
import { findRoles } from "../repositories/permission.repository.js";
import { completeResetRequests, countResetRequestsSince } from "../repositories/password-reset.repository.js";
import { countUsers, findUserById, findUsersPage, updateUser } from "../repositories/user.repository.js";
import { addDays, addHours } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { generateTemporaryPassword, hashPassword } from "../utils/password.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { recordAudit } from "./audit.service.js";
import { roleFilterWhere, userSearchWhere } from "./user-directory.service.js";

const PASSWORD_STATE_WHERE = {
  SET: { passwordHash: { not: null }, mustChangePassword: false },
  TEMPORARY: { passwordHash: { not: null }, mustChangePassword: true },
  NOT_SET: { passwordHash: null },
  RESET_REQUESTED: { passwordResetRequests: { some: { status: "PENDING" } } },
};

function passwordState(user) {
  if (user.passwordResetRequests.length > 0) return "RESET_REQUESTED";
  if (!user.passwordHash) return "NOT_SET";
  return user.mustChangePassword ? "TEMPORARY" : "SET";
}

export async function listPasswordAccounts(query) {
  const pagination = readPagination(query);
  const roles = await findRoles();
  const roleCode = roles.some((role) => role.code === query.role) ? query.role : null;
  const active = { deletedAt: null };

  const where = {
    ...active,
    ...(PASSWORD_STATE_WHERE[query.state] ?? {}),
    AND: [roleFilterWhere(roleCode), userSearchWhere(readSearchTerm(query))],
  };

  const [users, total] = await findUsersPage({ where, skip: pagination.skip, take: pagination.take });
  const [allUsers, withPassword, temporary, notSet, resetRequests] = await Promise.all([
    countUsers(active),
    countUsers({ ...active, ...PASSWORD_STATE_WHERE.SET }),
    countUsers({ ...active, ...PASSWORD_STATE_WHERE.TEMPORARY }),
    countUsers({ ...active, ...PASSWORD_STATE_WHERE.NOT_SET }),
    countResetRequestsSince(addDays(new Date(), -RESET_REQUEST_WINDOW_DAYS)),
  ]);

  return {
    ...toPage(
      users.map((user) => ({
        ...presentUser(user),
        passwordState: passwordState(user),
        primaryRole: user.roleAssignments[0] ? presentAssignment(user.roleAssignments[0]) : null,
      })),
      total,
      pagination,
    ),
    summary: { total: allUsers, withPassword, temporary, notSet, resetRequests },
    roles: roles.map(({ code, name }) => ({ code, name })),
  };
}

export async function resetUserPassword(auth, userId, { method, password, mustChangePassword }, meta) {
  const user = await findUserById(userId);
  if (!user || user.deletedAt) {
    throw createHttpError(404, "User not found");
  }
  if (user.id === auth.user.id) {
    throw createHttpError(400, "Change your own password from your profile");
  }

  const temporaryPassword = method === "TEMPORARY" ? generateTemporaryPassword() : null;
  const forceChange = method === "TEMPORARY" || mustChangePassword;

  await prisma.$transaction(async (tx) => {
    await updateUser(
      user.id,
      {
        passwordHash: await hashPassword(temporaryPassword ?? password),
        passwordChangedAt: new Date(),
        mustChangePassword: forceChange,
        temporaryPasswordExpiresAt: forceChange ? addHours(new Date(), TEMPORARY_PASSWORD_HOURS) : null,
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      tx,
    );
    await completeResetRequests(user.id, auth.user.id, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "PASSWORD_RESET",
      entityType: "user",
      entityId: user.id,
      newValues: { method, mustChangePassword: forceChange },
      meta,
    });
  });

  return { temporaryPassword };
}
