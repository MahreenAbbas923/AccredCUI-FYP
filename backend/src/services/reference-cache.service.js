import { prisma } from "../config/prisma.js";

const REFERENCE_TTL_MS = 10 * 60 * 1000;
const PERMISSION_TTL_MS = 60 * 1000;

let referencePromise = null;
let referenceExpiresAt = 0;
const permissionCache = new Map();

async function loadReference() {
  const [faculties, departments, programs, roles] = await Promise.all([
    prisma.academicFaculty.findMany({ select: { id: true, name: true, code: true } }),
    prisma.department.findMany({ select: { id: true, name: true, code: true, facultyId: true, isActive: true } }),
    prisma.program.findMany({ select: { id: true, name: true, code: true, departmentId: true }, orderBy: { code: "asc" } }),
    prisma.role.findMany({ select: { code: true, name: true, rank: true } }),
  ]);
  const byId = (items) => new Map(items.map((item) => [item.id, item]));
  return {
    faculties: byId(faculties),
    departments: byId(departments.map(({ isActive, ...department }) => department)),
    activeDepartments: departments.filter((department) => department.isActive),
    programs: byId(programs.map(({ departmentId, ...program }) => program)),
    programList: programs.map((program) => {
      const department = departments.find((item) => item.id === program.departmentId);
      return { ...program, department: { code: department?.code ?? null, name: department?.name ?? null } };
    }),
    roles: new Map(roles.map(({ code, name, rank }) => [code, { name, rank }])),
  };
}

export function getReferenceData() {
  if (!referencePromise || referenceExpiresAt < Date.now()) {
    referenceExpiresAt = Date.now() + REFERENCE_TTL_MS;
    referencePromise = loadReference().catch((error) => {
      referencePromise = null;
      throw error;
    });
  }
  return referencePromise;
}

export async function getRolePermissionCodes(roleCode) {
  const cached = permissionCache.get(roleCode);
  if (cached && cached.expiresAt > Date.now()) return cached.codes;
  const grants = await prisma.rolePermission.findMany({ where: { roleCode }, select: { permissionCode: true } });
  const codes = grants.map((grant) => grant.permissionCode);
  permissionCache.set(roleCode, { codes, expiresAt: Date.now() + PERMISSION_TTL_MS });
  return codes;
}

export function invalidatePermissionCache() {
  permissionCache.clear();
}

export function invalidateReferenceCache() {
  referencePromise = null;
}
