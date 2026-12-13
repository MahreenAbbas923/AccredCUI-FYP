import { prisma } from "../config/prisma.js";
import { findPermissions, findRolePermissions, findRoles, replaceRolePermissions } from "../repositories/permission.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { recordAudit } from "./audit.service.js";
import { invalidatePermissionCache } from "./reference-cache.service.js";

const PROTECTED_GRANT = { roleCode: "UNIVERSITY_ADMIN", permissionCode: "permissions.manage" };

export async function getPermissionMatrix() {
  const [roles, permissions, grants] = await Promise.all([findRoles(), findPermissions(), findRolePermissions()]);
  return {
    roles: roles.map(({ code, name, scope }) => ({ code, name, scope })),
    permissions,
    grants: roles.reduce(
      (matrix, role) => ({
        ...matrix,
        [role.code]: grants.filter((grant) => grant.roleCode === role.code).map((grant) => grant.permissionCode),
      }),
      {},
    ),
    protectedGrant: PROTECTED_GRANT,
  };
}

export async function updateRolePermissions(auth, roleCode, permissionCodes, meta) {
  const [roles, permissions] = await Promise.all([findRoles(), findPermissions()]);
  if (!roles.some((role) => role.code === roleCode)) {
    throw createHttpError(404, "Role not found");
  }
  const knownCodes = new Set(permissions.map((permission) => permission.code));
  const unknown = permissionCodes.filter((code) => !knownCodes.has(code));
  if (unknown.length > 0) {
    throw createHttpError(400, `Unknown permissions: ${unknown.join(", ")}`);
  }
  if (roleCode === PROTECTED_GRANT.roleCode && !permissionCodes.includes(PROTECTED_GRANT.permissionCode)) {
    throw createHttpError(400, "The University Admin must keep the permission to manage permissions");
  }

  await prisma.$transaction(async (tx) => {
    const previous = (await tx.rolePermission.findMany({ where: { roleCode }, select: { permissionCode: true } })).map(
      (grant) => grant.permissionCode,
    );
    await replaceRolePermissions(roleCode, permissionCodes, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "PERMISSIONS_UPDATED",
      entityType: "role",
      oldValues: { roleCode, permissionCodes: previous.sort() },
      newValues: { roleCode, permissionCodes: [...permissionCodes].sort() },
      meta,
    });
  });
  invalidatePermissionCache();

  return getPermissionMatrix();
}
