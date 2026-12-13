import { prisma } from "../config/prisma.js";
import { today } from "../utils/dates.js";

export const ORGANIZATION_INCLUDE = {
  faculty: { select: { id: true, name: true, code: true } },
  department: { select: { id: true, name: true, code: true, facultyId: true } },
  program: { select: { id: true, name: true, code: true } },
};

export function currentAssignmentWhere(extra = {}) {
  const date = today();
  return {
    status: "ACTIVE",
    startDate: { lte: date },
    OR: [{ endDate: null }, { endDate: { gte: date } }],
    ...extra,
  };
}

export function findUserByEmail(email, db = prisma) {
  return db.user.findUnique({
    where: { email },
    include: { roleAssignments: { where: currentAssignmentWhere(), select: { roleCode: true } } },
  });
}

export function findUserWithCurrentAssignments(id, db = prisma) {
  return db.user.findUnique({
    where: { id },
    include: {
      roleAssignments: {
        where: currentAssignmentWhere(),
        include: { ...ORGANIZATION_INCLUDE, role: { select: { name: true, rank: true } } },
        orderBy: { role: { rank: "asc" } },
      },
    },
  });
}

export function findUserById(id, db = prisma) {
  return db.user.findUnique({ where: { id } });
}

export function findUserByEmailOrEmployeeId({ email, employeeId }, db = prisma) {
  return db.user.findFirst({ where: { OR: [{ email }, { employeeId }] }, select: { email: true, employeeId: true } });
}

export function createUser(data, db = prisma) {
  return db.user.create({ data });
}

export function updateUser(id, data, db = prisma) {
  return db.user.update({ where: { id }, data });
}

export function findUsersPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.user.findMany({
      where,
      skip,
      take,
      orderBy: { fullName: "asc" },
      include: {
        roleAssignments: {
          where: { status: { not: "ENDED" } },
          include: { ...ORGANIZATION_INCLUDE, role: { select: { name: true, rank: true } } },
          orderBy: { role: { rank: "asc" } },
        },
        passwordResetRequests: { where: { status: "PENDING" }, select: { id: true }, take: 1 },
      },
    }),
    db.user.count({ where }),
  ]);
}

export function countUsers(where, db = prisma) {
  return db.user.count({ where });
}
