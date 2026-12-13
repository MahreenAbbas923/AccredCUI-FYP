import { toDateOnly } from "./dates.js";

export function presentScope(assignment) {
  return assignment.program ?? assignment.department ?? assignment.faculty ?? null;
}

export function presentAssignment(assignment) {
  return {
    id: assignment.id,
    roleCode: assignment.roleCode,
    roleName: assignment.role?.name,
    status: assignment.status,
    cacPosition: assignment.cacPosition,
    startDate: toDateOnly(assignment.startDate),
    endDate: toDateOnly(assignment.endDate),
    faculty: assignment.faculty ?? null,
    department: assignment.department ?? null,
    program: assignment.program ?? null,
    scope: presentScope(assignment),
  };
}

export function presentUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    employeeId: user.employeeId,
    email: user.email,
    designation: user.designation,
    specialization: user.specialization ?? null,
    joiningDate: toDateOnly(user.joiningDate),
    lastLoginAt: user.lastLoginAt ?? null,
    passwordChangedAt: user.passwordChangedAt ?? null,
    mustChangePassword: user.mustChangePassword,
    status: user.status,
  };
}
