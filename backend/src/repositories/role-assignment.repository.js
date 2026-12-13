import { prisma } from "../config/prisma.js";
import { ORGANIZATION_INCLUDE } from "./user.repository.js";

const MANAGED_ASSIGNMENT_INCLUDE = {
  ...ORGANIZATION_INCLUDE,
  user: {
    select: {
      id: true,
      fullName: true,
      employeeId: true,
      email: true,
      designation: true,
      specialization: true,
      joiningDate: true,
      lastLoginAt: true,
      mustChangePassword: true,
    },
  },
};

export function findAssignmentsPage({ where, skip, take }, db = prisma) {
  return Promise.all([
    db.roleAssignment.findMany({
      where,
      skip,
      take,
      include: MANAGED_ASSIGNMENT_INCLUDE,
      orderBy: [{ status: "asc" }, { user: { fullName: "asc" } }],
    }),
    db.roleAssignment.count({ where }),
  ]);
}

export function findAssignment(where, db = prisma) {
  return db.roleAssignment.findFirst({ where, include: MANAGED_ASSIGNMENT_INCLUDE });
}

export function findAssignments(where, db = prisma) {
  return db.roleAssignment.findMany({ where, include: MANAGED_ASSIGNMENT_INCLUDE, orderBy: { user: { fullName: "asc" } } });
}

export function countAssignments(where, db = prisma) {
  return db.roleAssignment.count({ where });
}

export function createAssignment(data, db = prisma) {
  return db.roleAssignment.create({ data, include: MANAGED_ASSIGNMENT_INCLUDE });
}

export function updateAssignment(id, data, db = prisma) {
  return db.roleAssignment.update({ where: { id }, data, include: MANAGED_ASSIGNMENT_INCLUDE });
}

export function endAssignments(where, endedById, db = prisma) {
  return db.roleAssignment.updateMany({
    where: { ...where, status: { not: "ENDED" } },
    data: { status: "ENDED", endedAt: new Date(), endedById },
  });
}
