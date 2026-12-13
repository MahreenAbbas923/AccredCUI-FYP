import { prisma } from "../config/prisma.js";

export function findRoles(db = prisma) {
  return db.role.findMany({ orderBy: { rank: "asc" } });
}

export function findPermissions(db = prisma) {
  return db.permission.findMany({ orderBy: [{ module: "asc" }, { code: "asc" }] });
}

export function findRolePermissions(db = prisma) {
  return db.rolePermission.findMany({ select: { roleCode: true, permissionCode: true } });
}

export async function replaceRolePermissions(roleCode, permissionCodes, db = prisma) {
  await db.rolePermission.deleteMany({ where: { roleCode } });
  await db.rolePermission.createMany({ data: permissionCodes.map((permissionCode) => ({ roleCode, permissionCode })) });
}
