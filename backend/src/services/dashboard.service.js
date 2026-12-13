import { prisma } from "../config/prisma.js";
import { RESET_REQUEST_WINDOW_DAYS } from "../config/security.js";
import { findRecentAuditLogs } from "../repositories/audit-log.repository.js";
import { findCurrentSemester, findDepartments, findPrograms } from "../repositories/organization.repository.js";
import { countAssignments, findAssignments } from "../repositories/role-assignment.repository.js";
import { addDays, toDateOnly } from "../utils/dates.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { getAllocationDashboard } from "./allocation-dashboard.service.js";
import { cacHeadDashboard, cacMemberDashboard } from "./cac-dashboard.service.js";
import { getFolderDashboard } from "./folder-dashboard.service.js";

const OPEN = { in: ["ACTIVE", "INACTIVE"] };
const LIVE_USER = { user: { deletedAt: null } };

function card(label, value, hint) {
  return { label, value, hint: hint ?? null };
}

function activeHolders(roleCode, where) {
  return findAssignments({ roleCode, status: "ACTIVE", ...LIVE_USER, ...where });
}

function countFaculty(departmentIds, extra = {}) {
  return countAssignments({ roleCode: "FACULTY_MEMBER", status: "ACTIVE", departmentId: { in: departmentIds }, ...LIVE_USER, ...extra });
}

function indexBy(assignments, field) {
  return new Map(assignments.map((assignment) => [assignment[field], assignment]));
}

function holderSummary(assignment) {
  return assignment
    ? { fullName: assignment.user.fullName, email: assignment.user.email, startDate: toDateOnly(assignment.startDate), endDate: toDateOnly(assignment.endDate) }
    : null;
}

function presentActivity(logs) {
  return logs.map((log) => ({ id: log.id, action: log.action, entityType: log.entityType, actor: log.actor?.fullName ?? "System", createdAt: log.createdAt }));
}

async function universityAdminDashboard() {
  const faculties = await prisma.academicFaculty.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: { _count: { select: { departments: true } } },
  });
  const deans = indexBy(await activeHolders("DEAN", {}), "facultyId");

  const [departments, programs, activeUsers, pendingFirstSignIn, resetRequests, lockedAccounts, roleGroups, roles, recentActivity] = await Promise.all([
    prisma.department.count({ where: { isActive: true } }),
    prisma.program.count({ where: { isActive: true } }),
    prisma.user.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    prisma.user.count({ where: { deletedAt: null, mustChangePassword: true } }),
    prisma.passwordResetRequest.count({ where: { requestedAt: { gte: addDays(new Date(), -RESET_REQUEST_WINDOW_DAYS) } } }),
    prisma.user.count({ where: { deletedAt: null, lockedUntil: { gt: new Date() } } }),
    prisma.roleAssignment.groupBy({ by: ["roleCode"], where: { status: "ACTIVE", ...LIVE_USER }, _count: { _all: true } }),
    prisma.role.findMany({ orderBy: { rank: "asc" } }),
    findRecentAuditLogs({ take: 8 }),
  ]);
  const roleCounts = new Map(roleGroups.map((group) => [group.roleCode, group._count._all]));

  return {
    cards: [
      card("Faculties", faculties.length, `${deans.size} with a Dean`),
      card("Departments", departments),
      card("Programs", programs),
      card("Active users", activeUsers, "all roles"),
    ],
    accounts: [
      { label: "Faculties without a Dean", value: faculties.length - deans.size, hint: faculties.filter((faculty) => !deans.has(faculty.id)).map((faculty) => faculty.name).join(", ") || "All faculties covered" },
      { label: "Temporary passwords not yet changed", value: pendingFirstSignIn, hint: "users who must change their password" },
      { label: "Password resets requested", value: resetRequests, hint: `last ${RESET_REQUEST_WINDOW_DAYS} days` },
      { label: "Locked accounts", value: lockedAccounts, hint: "after repeated failed sign-ins" },
    ],
    faculties: faculties.map((faculty) => ({
      id: faculty.id,
      name: faculty.name,
      code: faculty.code,
      departments: faculty._count.departments,
      dean: holderSummary(deans.get(faculty.id)),
    })),
    usersByRole: roles.map((role) => ({ code: role.code, name: role.name, count: roleCounts.get(role.code) ?? 0 })),
    recentActivity: presentActivity(recentActivity),
  };
}

async function deanDashboard(auth) {
  const facultyIds = auth.assignments.map((assignment) => assignment.facultyId);
  const departments = await findDepartments({ facultyId: { in: facultyIds } });
  const departmentIds = departments.map((department) => department.id);
  const [chairmen, cacHeads, facultyMembers, programs] = await Promise.all([
    activeHolders("CHAIRMAN", { departmentId: { in: departmentIds } }),
    activeHolders("CAC_HEAD", { departmentId: { in: departmentIds } }),
    countFaculty(departmentIds),
    findPrograms({ departmentId: { in: departmentIds } }),
  ]);
  const chairmanByDepartment = indexBy(chairmen, "departmentId");
  const cacHeadByDepartment = indexBy(cacHeads, "departmentId");

  return {
    faculty: auth.assignments[0].faculty,
    cards: [
      card("Departments", departments.length),
      card("Active Chairmen", chairmen.length, `${departments.length - chairmanByDepartment.size} departments without one`),
      card("Active CAC Heads", cacHeads.length, `${departments.length - cacHeadByDepartment.size} departments without one`),
      card("Faculty members", facultyMembers, "active in your faculty"),
    ],
    departments: departments.map((department) => ({
      id: department.id,
      name: department.name,
      code: department.code,
      programs: programs.filter((program) => program.departmentId === department.id).map((program) => program.code),
      chairman: holderSummary(chairmanByDepartment.get(department.id)),
      cacHead: holderSummary(cacHeadByDepartment.get(department.id)),
    })),
  };
}

async function chairmanDashboard(auth) {
  const departmentIds = auth.assignments.map((assignment) => assignment.departmentId);
  const [hods, coordinators, programs, facultyMembers] = await Promise.all([
    activeHolders("HOD", { departmentId: { in: departmentIds } }),
    activeHolders("COORDINATOR", { departmentId: { in: departmentIds } }),
    findPrograms({ departmentId: { in: departmentIds } }),
    countFaculty(departmentIds),
  ]);
  const hodByDepartment = indexBy(hods, "departmentId");

  return {
    cards: [
      card("Departments", departmentIds.length),
      card("Active HODs", hods.length, `${departmentIds.length - hodByDepartment.size} departments without an HOD`),
      card("Faculty members", facultyMembers),
      card("Coordinators", coordinators.length, `${programs.length - coordinators.length} programs without one`),
    ],
    departments: auth.assignments.map(({ department }) => ({
      id: department.id,
      name: department.name,
      code: department.code,
      hod: holderSummary(hodByDepartment.get(department.id)),
      programs: programs.filter((program) => program.departmentId === department.id).length,
      coordinators: coordinators.filter((coordinator) => coordinator.departmentId === department.id).length,
    })),
  };
}

async function hodDashboard(auth) {
  const departmentIds = auth.assignments.map((assignment) => assignment.departmentId);
  const [programs, coordinators, focalPersons, cacMembers, facultyMembers] = await Promise.all([
    findPrograms({ departmentId: { in: departmentIds } }),
    activeHolders("COORDINATOR", { departmentId: { in: departmentIds } }),
    activeHolders("FOCAL_PERSON", { departmentId: { in: departmentIds } }),
    countAssignments({ roleCode: "CAC_MEMBER", status: "ACTIVE", departmentId: { in: departmentIds }, ...LIVE_USER }),
    countFaculty(departmentIds),
  ]);
  const coordinatorByProgram = indexBy(coordinators, "programId");

  return {
    department: auth.assignments[0].department,
    cards: [
      card("Faculty members", facultyMembers),
      card("Coordinators", coordinators.length, `${programs.length - coordinatorByProgram.size} programs without one`),
      card("Focal persons", focalPersons.length),
      card("CAC members", cacMembers),
    ],
    programs: programs.map((program) => ({
      id: program.id,
      code: program.code,
      name: program.name,
      coordinator: holderSummary(coordinatorByProgram.get(program.id)),
    })),
  };
}

async function facultyAccountsOverview(auth, departmentIds) {
  const createdByMe = { user: { deletedAt: null, createdById: auth.user.id } };
  const [activeFaculty, inactiveFaculty, pendingFirstSignIn, addedByMe, recentFaculty] = await Promise.all([
    countFaculty(departmentIds),
    countAssignments({ roleCode: "FACULTY_MEMBER", status: "INACTIVE", departmentId: { in: departmentIds }, ...LIVE_USER }),
    countFaculty(departmentIds, { user: { deletedAt: null, mustChangePassword: true } }),
    countAssignments({ roleCode: "FACULTY_MEMBER", status: OPEN, departmentId: { in: departmentIds }, ...createdByMe }),
    prisma.roleAssignment.findMany({
      where: { roleCode: "FACULTY_MEMBER", status: OPEN, departmentId: { in: departmentIds }, ...LIVE_USER },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { user: true },
    }),
  ]);
  return { activeFaculty, inactiveFaculty, pendingFirstSignIn, addedByMe, recentFaculty: recentFaculty.map((assignment) => presentUser(assignment.user)) };
}

async function coordinatorDashboard(auth) {
  const departmentIds = [...new Set(auth.assignments.map((assignment) => assignment.departmentId))];
  const [overview, focalPersons] = await Promise.all([
    facultyAccountsOverview(auth, departmentIds),
    activeHolders("FOCAL_PERSON", { departmentId: { in: departmentIds } }),
  ]);

  return {
    programs: auth.assignments.map((assignment) => assignment.program),
    department: auth.assignments[0].department,
    cards: [
      card("Faculty members", overview.activeFaculty, `${overview.inactiveFaculty} inactive`),
      card("Focal persons", focalPersons.length),
      card("Awaiting first sign-in", overview.pendingFirstSignIn, "temporary password not changed"),
      card("Accounts you created", overview.addedByMe),
    ],
    focalPersons: focalPersons.map((assignment) => ({ ...presentUser(assignment.user), startDate: toDateOnly(assignment.startDate) })),
    recentFaculty: overview.recentFaculty,
  };
}

async function focalPersonDashboard(auth) {
  const departmentIds = auth.assignments.map((assignment) => assignment.departmentId);
  const overview = await facultyAccountsOverview(auth, departmentIds);

  return {
    department: auth.assignments[0].department,
    cards: [
      card("Active faculty", overview.activeFaculty),
      card("Inactive faculty", overview.inactiveFaculty),
      card("Awaiting first sign-in", overview.pendingFirstSignIn, "temporary password not changed"),
      card("Accounts you created", overview.addedByMe),
    ],
    recentFaculty: overview.recentFaculty,
  };
}

async function facultyMemberDashboard(auth) {
  const department = auth.assignments[0].department;
  const [programs, semester, recentActivity] = await Promise.all([
    findPrograms({ departmentId: department.id }),
    findCurrentSemester(),
    findRecentAuditLogs({ where: { actorId: auth.user.id }, take: 6 }),
  ]);

  return {
    department,
    semester: semester ? { name: semester.name, startDate: toDateOnly(semester.startDate), endDate: toDateOnly(semester.endDate) } : null,
    profile: presentUser(auth.user),
    roles: auth.allAssignments.map(presentAssignment),
    programs: programs.map(({ code, name }) => ({ code, name })),
    recentActivity: presentActivity(recentActivity),
  };
}

const DASHBOARDS = {
  UNIVERSITY_ADMIN: universityAdminDashboard,
  DEAN: deanDashboard,
  CHAIRMAN: chairmanDashboard,
  HOD: hodDashboard,
  CAC_HEAD: cacHeadDashboard,
  CAC_MEMBER: cacMemberDashboard,
  COORDINATOR: coordinatorDashboard,
  FOCAL_PERSON: focalPersonDashboard,
  FACULTY_MEMBER: facultyMemberDashboard,
};

export async function getDashboard(auth) {
  const [semester, roleDashboard, allocation, folders] = await Promise.all([
    findCurrentSemester(),
    DASHBOARDS[auth.roleCode](auth),
    getAllocationDashboard(auth),
    getFolderDashboard(auth),
  ]);
  return { roleCode: auth.roleCode, semester: semester?.name ?? null, ...roleDashboard, allocation, folders };
}
