import { prisma } from "../config/prisma.js";
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from "../config/security.js";
import { findCurrentSemester } from "../repositories/organization.repository.js";
import { findRoles } from "../repositories/permission.repository.js";
import { createResetRequest, findPendingResetRequest } from "../repositories/password-reset.repository.js";
import { currentAssignmentWhere, findUserByEmail, findUserById, findUserWithCurrentAssignments, updateUser } from "../repositories/user.repository.js";
import { addHours } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { signSessionToken } from "../utils/token.js";
import { recordAudit } from "./audit.service.js";
import { getReferenceData, getRolePermissionCodes } from "./reference-cache.service.js";

const INVALID_CREDENTIALS = "The email, password or role is incorrect";

function minutesUntil(date) {
  return Math.max(1, Math.ceil((date.getTime() - Date.now()) / 60000));
}

async function registerFailedLogin(user, meta, reason) {
  const failedLoginAttempts = user.failedLoginAttempts + 1;
  const locked = failedLoginAttempts >= MAX_FAILED_LOGINS;
  await updateUser(user.id, {
    failedLoginAttempts: locked ? 0 : failedLoginAttempts,
    lockedUntil: locked ? addHours(new Date(), LOCKOUT_MINUTES / 60) : user.lockedUntil,
  });
  await recordAudit(prisma, { actorId: user.id, action: "LOGIN_FAILED", entityType: "user", entityId: user.id, newValues: { reason, locked }, meta });
}

export function listSignInRoles() {
  return findRoles().then((roles) => roles.map(({ code, name }) => ({ code, name })));
}

export async function login({ email, password, roleCode }, meta) {
  const user = await findUserByEmail(email);

  if (!user || user.deletedAt) {
    await verifyPassword(password, null);
    await recordAudit(prisma, { action: "LOGIN_FAILED", entityType: "user", newValues: { email, reason: "UNKNOWN_EMAIL" }, meta });
    throw createHttpError(401, INVALID_CREDENTIALS);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw createHttpError(423, `Too many failed attempts. Try again in ${minutesUntil(user.lockedUntil)} minutes.`);
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    await registerFailedLogin(user, meta, "WRONG_PASSWORD");
    throw createHttpError(401, INVALID_CREDENTIALS);
  }

  if (!user.roleAssignments.some((assignment) => assignment.roleCode === roleCode)) {
    await registerFailedLogin(user, meta, "ROLE_NOT_ASSIGNED");
    throw createHttpError(401, INVALID_CREDENTIALS);
  }

  if (user.status !== "ACTIVE") {
    throw createHttpError(403, "This account is inactive. Contact your administrator.");
  }

  if (user.mustChangePassword && user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt < new Date()) {
    throw createHttpError(403, "Your temporary password has expired. Contact your administrator for a new one.");
  }

  await Promise.all([
    updateUser(user.id, { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }),
    recordAudit(prisma, { actorId: user.id, action: "LOGIN_SUCCEEDED", entityType: "user", entityId: user.id, newValues: { roleCode }, meta }),
  ]);

  return {
    token: signSessionToken({ userId: user.id, roleCode, tokenVersion: user.tokenVersion }),
    mustChangePassword: user.mustChangePassword,
  };
}

export async function switchRole(auth, roleCode, meta) {
  const user = await findUserWithCurrentAssignments(auth.user.id);
  if (!user.roleAssignments.some((assignment) => assignment.roleCode === roleCode)) {
    throw createHttpError(403, "This role is not assigned to your account");
  }
  await recordAudit(prisma, { actorId: user.id, action: "ROLE_SWITCHED", entityType: "user", entityId: user.id, newValues: { roleCode }, meta });
  return signSessionToken({ userId: user.id, roleCode, tokenVersion: user.tokenVersion });
}

export async function logout(auth, meta) {
  await prisma.$transaction([
    prisma.user.update({ where: { id: auth.user.id }, data: { tokenVersion: { increment: 1 } } }),
    prisma.auditLog.create({
      data: { actorId: auth.user.id, action: "LOGOUT", entityType: "user", entityId: auth.user.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    }),
  ]);
}

export async function getSession(auth) {
  const availableRoles = [...new Map(auth.allAssignments.map((assignment) => [assignment.roleCode, assignment.role.name])).entries()];
  const semester = await findCurrentSemester();
  return {
    user: presentUser(auth.user),
    role: { code: auth.roleCode, name: auth.assignments[0].role.name },
    availableRoles: availableRoles.map(([code, name]) => ({ code, name })),
    assignments: auth.assignments.map(presentAssignment),
    permissions: [...auth.permissions].sort(),
    semester: semester ? { id: semester.id, name: semester.name } : null,
  };
}

export async function changePassword(auth, { currentPassword, newPassword }, meta) {
  const user = await findUserById(auth.user.id);

  if (!user.mustChangePassword && !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { currentPassword: "Current password is incorrect" } });
  }
  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { newPassword: "Do not reuse your current password" } });
  }

  await prisma.$transaction(async (tx) => {
    await updateUser(
      user.id,
      {
        passwordHash: await hashPassword(newPassword),
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
      tx,
    );
    await tx.passwordResetRequest.updateMany({
      where: { userId: user.id, status: "PENDING" },
      data: { status: "CANCELLED", resolvedAt: new Date(), resolvedById: user.id },
    });
    await recordAudit(tx, { actorId: user.id, action: "PASSWORD_CHANGED", entityType: "user", entityId: user.id, meta });
  });
}

export async function requestPasswordReset({ email }, meta) {
  const user = await findUserByEmail(email);
  if (!user || user.deletedAt || user.status !== "ACTIVE" || (await findPendingResetRequest(user.id))) {
    return;
  }
  await prisma.$transaction(async (tx) => {
    const request = await createResetRequest(user.id, tx);
    await recordAudit(tx, { actorId: user.id, action: "PASSWORD_RESET_REQUESTED", entityType: "password_reset_request", entityId: request.id, meta });
  });
}

export async function loadAuthContext({ userId, roleCode, tokenVersion }) {
  const [user, currentAssignments, permissionCodes, reference] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.roleAssignment.findMany({ where: currentAssignmentWhere({ userId }) }),
    getRolePermissionCodes(roleCode),
    getReferenceData(),
  ]);
  if (!user || user.deletedAt || user.status !== "ACTIVE" || user.tokenVersion !== tokenVersion) {
    return null;
  }

  const roleAssignments = currentAssignments
    .map((assignment) => ({
      ...assignment,
      faculty: reference.faculties.get(assignment.facultyId) ?? null,
      department: reference.departments.get(assignment.departmentId) ?? null,
      program: reference.programs.get(assignment.programId) ?? null,
      role: reference.roles.get(assignment.roleCode),
    }))
    .sort((first, second) => first.role.rank - second.role.rank);
  const assignments = roleAssignments.filter((assignment) => assignment.roleCode === roleCode);
  if (assignments.length === 0) {
    return null;
  }

  return { user: { ...user, roleAssignments }, roleCode, assignments, allAssignments: roleAssignments, permissions: new Set(permissionCodes) };
}
