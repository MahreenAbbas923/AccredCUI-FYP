import { DESIGNATIONS, MANAGED_ROLES, MAX_TERM_YEARS } from "../config/managed-roles.js";
import { prisma } from "../config/prisma.js";
import { TEMPORARY_PASSWORD_HOURS } from "../config/security.js";
import { findDepartments, findFaculties, findPrograms } from "../repositories/organization.repository.js";
import {
  countAssignments,
  createAssignment,
  endAssignments,
  findAssignment,
  findAssignments,
  findAssignmentsPage,
  updateAssignment,
} from "../repositories/role-assignment.repository.js";
import { createUser, findUserByEmailOrEmployeeId, updateUser } from "../repositories/user.repository.js";
import { addHours, addYears, toDateOnly, today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { generateTemporaryPassword, hashPassword } from "../utils/password.js";
import { presentScope, presentUser } from "../utils/presenters.js";
import { assignmentScopeWhere, getAccessScope } from "./access-scope.service.js";
import { recordAudit } from "./audit.service.js";

const SCOPE_FIELDS = { FACULTY: "facultyId", DEPARTMENT: "departmentId", PROGRAM: "programId" };
const OPEN_ASSIGNMENT_STATUSES = ["ACTIVE", "INACTIVE"];

function getPolicy(auth, roleKey) {
  const policy = MANAGED_ROLES[roleKey];
  if (!policy) {
    throw createHttpError(404, "Unknown account type");
  }
  if (!auth.permissions.has(policy.permission)) {
    throw createHttpError(403, "You are not allowed to manage these accounts");
  }
  return policy;
}

function scopeFilterType(policy) {
  return policy.scopeType === "PROGRAM" ? "DEPARTMENT" : policy.scopeType;
}

function managedWhere(policy, scope, extra = {}) {
  return {
    roleCode: policy.roleCode,
    user: { deletedAt: null },
    ...assignmentScopeWhere(scope, scopeFilterType(policy)),
    ...extra,
  };
}

async function loadScopes(policy, scope) {
  if (policy.scopeType === "FACULTY") {
    const faculties = await findFaculties(scope.all ? {} : { id: { in: scope.facultyIds } });
    return faculties.map(({ id, name, code }) => ({ id, name, code }));
  }
  if (policy.scopeType === "DEPARTMENT") {
    const departments = await findDepartments(scope.all ? {} : { id: { in: scope.departmentIds } });
    return departments.map(({ id, name, code, facultyId }) => ({ id, name, code, facultyId, departmentId: id }));
  }
  const programs = await findPrograms(scope.all ? {} : { departmentId: { in: scope.departmentIds } });
  return programs.map(({ id, name, code, departmentId }) => ({ id, name, code, departmentId }));
}

async function loadScopesWithHolders(policy, scope) {
  const scopes = await loadScopes(policy, scope);
  return { scopes, holders: await loadHolders(policy, scopes.map((item) => item.id)) };
}

async function loadHolders(policy, scopeIds) {
  const field = SCOPE_FIELDS[policy.scopeType];
  const holders = await findAssignments({ roleCode: policy.roleCode, status: "ACTIVE", [field]: { in: scopeIds } });
  return new Map(holders.map((holder) => [holder[field], { assignmentId: holder.id, fullName: holder.user.fullName }]));
}

async function requireScope(policy, scope, scopeId) {
  const match = (await loadScopes(policy, scope)).find((item) => item.id === scopeId);
  if (!match) {
    throw createHttpError(403, "The selected organization unit is outside your access");
  }
  return match;
}

async function ensureVacant(policy, scopeRecord, db, exceptAssignmentId, replacement = null) {
  if (!policy.singleHolder) return;
  const field = SCOPE_FIELDS[policy.scopeType];
  const holder = await findAssignment(
    { roleCode: policy.roleCode, status: "ACTIVE", [field]: scopeRecord.id, ...(exceptAssignmentId ? { id: { not: exceptAssignmentId } } : {}) },
    db,
  );
  if (holder && replacement?.replaceHolder) {
    if (holder.userId === replacement.userId) {
      throw createHttpError(409, `${holder.user.fullName} is already the ${policy.label} of ${scopeRecord.name}`);
    }
    await endAssignments({ id: holder.id }, replacement.actorId, db);
    await recordAudit(db, {
      actorId: replacement.actorId,
      action: "ROLE_REMOVED",
      entityType: "role_assignment",
      entityId: holder.id,
      oldValues: { fullName: holder.user.fullName, roleCode: policy.roleCode, scope: scopeRecord.name },
      newValues: { reason: `Replaced by a new ${policy.label}` },
      meta: replacement.meta,
    });
    return;
  }
  if (holder) {
    throw createHttpError(409, `${scopeRecord.name} already has an active ${policy.label} (${holder.user.fullName}). Choose "Replace current ${policy.label}" to appoint someone else.`);
  }
}

async function ensureSingleSecretary(departmentId, db, exceptAssignmentId) {
  const secretary = await findAssignment(
    { roleCode: "CAC_MEMBER", cacPosition: "SECRETARY", status: "ACTIVE", departmentId, ...(exceptAssignmentId ? { id: { not: exceptAssignmentId } } : {}) },
    db,
  );
  if (secretary) {
    throw createHttpError(409, `The CAC already has a Secretary (${secretary.user.fullName})`);
  }
}

function validateTerm(policy, { startDate, endDate }) {
  const fields = {};
  if (endDate && endDate <= (startDate ?? today())) {
    fields.endDate = startDate ? "Term end must be after the start date" : "Term end must be a future date";
  }
  if (endDate && (policy.termEndRequired || policy.roleCode === "HOD") && endDate > addYears(startDate ?? today(), MAX_TERM_YEARS)) {
    fields.endDate = `Term can be at most ${MAX_TERM_YEARS} years`;
  }
  if (Object.keys(fields).length > 0) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields });
  }
}

function presentRow(assignment) {
  return {
    id: assignment.id,
    status: assignment.status,
    cacPosition: assignment.cacPosition,
    startDate: toDateOnly(assignment.startDate),
    endDate: toDateOnly(assignment.endDate),
    createdAt: assignment.createdAt,
    scope: presentScope(assignment),
    department: assignment.department,
    user: presentUser(assignment.user),
  };
}

function searchWhere(term) {
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" };
  return {
    OR: [
      { user: { fullName: contains } },
      { user: { employeeId: contains } },
      { user: { email: contains } },
      { faculty: { name: contains } },
      { department: { name: contains } },
      { program: { name: contains } },
    ],
  };
}

async function loadCandidates(policy, scope) {
  const [faculty, holders] = await Promise.all([
    findAssignments({
      roleCode: "FACULTY_MEMBER",
      status: "ACTIVE",
      user: { deletedAt: null, status: "ACTIVE" },
      ...assignmentScopeWhere(scope, "DEPARTMENT"),
    }),
    findAssignments({ roleCode: policy.roleCode, status: { in: OPEN_ASSIGNMENT_STATUSES }, user: { deletedAt: null } }),
  ]);
  const holderIds = new Set(holders.map((holder) => holder.userId));

  return faculty
    .filter((assignment) => !holderIds.has(assignment.userId))
    .map((assignment) => ({
      id: assignment.userId,
      fullName: assignment.user.fullName,
      employeeId: assignment.user.employeeId,
      designation: assignment.user.designation,
      specialization: assignment.user.specialization,
      departmentId: assignment.departmentId,
      facultyId: assignment.department?.facultyId ?? null,
    }));
}

function offersFacultyCandidates(policy) {
  return !policy.createsAccount || Boolean(policy.allowsExistingFaculty);
}

async function loadManagedAssignment(auth, roleKey, assignmentId) {
  const policy = getPolicy(auth, roleKey);
  const scope = await getAccessScope(auth);
  const assignment = await findAssignment(managedWhere(policy, scope, { id: assignmentId, status: { in: OPEN_ASSIGNMENT_STATUSES } }));
  if (!assignment) {
    throw createHttpError(404, `${policy.label} not found`);
  }
  return { policy, scope, assignment };
}

export async function listManaged(auth, roleKey, query) {
  const policy = getPolicy(auth, roleKey);
  const scope = await getAccessScope(auth);
  const pagination = readPagination(query);
  const status = OPEN_ASSIGNMENT_STATUSES.includes(query.status) ? query.status : { in: OPEN_ASSIGNMENT_STATUSES };
  const scopeFilter = typeof query.scopeId === "string" && query.scopeId ? { [SCOPE_FIELDS[policy.scopeType]]: query.scopeId } : {};

  const [[assignments, total], all, active, pendingFirstSignIn, vacant, candidates] = await Promise.all([
    findAssignmentsPage({
      where: managedWhere(policy, scope, { status, ...scopeFilter, ...searchWhere(readSearchTerm(query)) }),
      skip: pagination.skip,
      take: pagination.take,
    }),
    countAssignments(managedWhere(policy, scope, { status: { in: OPEN_ASSIGNMENT_STATUSES } })),
    countAssignments(managedWhere(policy, scope, { status: "ACTIVE" })),
    countAssignments(managedWhere(policy, scope, { status: { in: OPEN_ASSIGNMENT_STATUSES }, user: { deletedAt: null, mustChangePassword: true } })),
    policy.singleHolder ? loadScopesWithHolders(policy, scope).then(({ scopes, holders }) => scopes.filter((item) => !holders.has(item.id)).length) : null,
    offersFacultyCandidates(policy) ? loadCandidates(policy, scope) : null,
  ]);

  const summary = { total: all, active, inactive: all - active, pendingFirstSignIn };
  if (policy.singleHolder) summary.vacant = vacant;
  if (candidates) summary.availableFaculty = candidates.length;

  const rows = assignments.map(presentRow);
  if (policy.roleCode === "FACULTY_MEMBER") {
    await attachRoles(rows);
  }
  return { ...toPage(rows, total, pagination), summary };
}

// Faculty rows also show every other open role of the same account (Dean, Chairman, HOD, CAC Member, ...).
async function attachRoles(rows) {
  const userIds = rows.map((row) => row.user.id);
  if (userIds.length === 0) return;
  const assignments = await prisma.roleAssignment.findMany({
    where: { userId: { in: userIds }, status: { in: OPEN_ASSIGNMENT_STATUSES } },
    select: { id: true, userId: true, roleCode: true, status: true, cacPosition: true, role: { select: { name: true, rank: true } } },
    orderBy: [{ role: { rank: "asc" } }, { createdAt: "asc" }],
  });
  for (const row of rows) {
    row.roles = assignments
      .filter((assignment) => assignment.userId === row.user.id)
      .map((assignment) => ({
        id: assignment.id,
        roleCode: assignment.roleCode,
        roleName: assignment.cacPosition === "SECRETARY" ? "CAC Secretary" : assignment.role.name,
        status: assignment.status,
      }));
  }
}

export async function getManagedOptions(auth, roleKey) {
  const policy = getPolicy(auth, roleKey);
  const scope = await getAccessScope(auth);
  const [{ scopes, holders }, candidates] = await Promise.all([
    policy.singleHolder ? loadScopesWithHolders(policy, scope) : loadScopes(policy, scope).then((scopes) => ({ scopes, holders: new Map() })),
    offersFacultyCandidates(policy) ? loadCandidates(policy, scope) : [],
  ]);

  return {
    policy: {
      label: policy.label,
      scopeType: policy.scopeType,
      createsAccount: policy.createsAccount,
      singleHolder: Boolean(policy.singleHolder),
      termEndRequired: Boolean(policy.termEndRequired),
      hasTerm: Boolean(policy.hasTerm),
      hasPosition: Boolean(policy.hasPosition),
      facultyProfile: Boolean(policy.facultyProfile),
      allowsExistingFaculty: Boolean(policy.allowsExistingFaculty),
      maxTermYears: MAX_TERM_YEARS,
    },
    scopes: scopes.map((item) => ({ ...item, holder: holders.get(item.id) ?? null })),
    candidates,
    designations: DESIGNATIONS,
  };
}

async function createAccount(auth, policy, scopeRecord, input, meta) {
  const existing = await findUserByEmailOrEmployeeId(input);
  if (existing) {
    const fields = {};
    if (existing.email === input.email) fields.email = "This email is already in use";
    if (existing.employeeId === input.employeeId) fields.employeeId = "This employee ID is already in use";
    throw createHttpError(409, "Please correct the highlighted fields", { fields });
  }
  validateTerm(policy, { endDate: input.endDate });

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const assignment = await prisma.$transaction(async (tx) => {
    await ensureVacant(policy, scopeRecord, tx, undefined, { replaceHolder: input.replaceHolder, actorId: auth.user.id, meta });
    const user = await createUser(
      {
        fullName: input.fullName,
        email: input.email,
        employeeId: input.employeeId,
        designation: input.designation,
        specialization: input.specialization ?? null,
        joiningDate: input.joiningDate ?? null,
        passwordHash,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: addHours(new Date(), TEMPORARY_PASSWORD_HOURS),
        createdById: auth.user.id,
      },
      tx,
    );
    const created = await createAssignment(
      {
        userId: user.id,
        roleCode: policy.roleCode,
        [SCOPE_FIELDS[policy.scopeType]]: scopeRecord.id,
        endDate: input.endDate ?? null,
        assignedById: auth.user.id,
      },
      tx,
    );
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "USER_CREATED",
      entityType: "user",
      entityId: user.id,
      newValues: { email: user.email, employeeId: user.employeeId, roleCode: policy.roleCode, scope: scopeRecord.name },
      meta,
    });
    return created;
  });

  return { item: presentRow(assignment), temporaryPassword };
}

async function assignRole(auth, policy, scopeRecord, input, meta) {
  if (input.startDate < today()) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { startDate: "Start date cannot be in the past" } });
  }
  validateTerm(policy, input);

  const departmentId = scopeRecord.departmentId;
  const assignment = await prisma.$transaction(async (tx) => {
    const facultyAssignment = await findAssignment(
      { roleCode: "FACULTY_MEMBER", status: "ACTIVE", departmentId, userId: input.userId, user: { deletedAt: null, status: "ACTIVE" } },
      tx,
    );
    if (!facultyAssignment) {
      throw createHttpError(400, "Please correct the highlighted fields", { fields: { userId: "Pick an active faculty member of this department" } });
    }
    const existingRole = await findAssignment({ roleCode: policy.roleCode, userId: input.userId, status: { in: OPEN_ASSIGNMENT_STATUSES } }, tx);
    if (existingRole) {
      throw createHttpError(409, `${facultyAssignment.user.fullName} is already a ${policy.label}`);
    }
    await ensureVacant(policy, scopeRecord, tx);
    if (input.cacPosition === "SECRETARY") {
      await ensureSingleSecretary(departmentId, tx);
    }

    const created = await createAssignment(
      {
        userId: input.userId,
        roleCode: policy.roleCode,
        departmentId,
        programId: policy.scopeType === "PROGRAM" ? scopeRecord.id : null,
        cacPosition: input.cacPosition ?? null,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        assignedById: auth.user.id,
      },
      tx,
    );
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "ROLE_ASSIGNED",
      entityType: "role_assignment",
      entityId: created.id,
      newValues: { userId: input.userId, roleCode: policy.roleCode, scope: scopeRecord.name, cacPosition: input.cacPosition ?? null },
      meta,
    });
    return created;
  });

  return { item: presentRow(assignment), temporaryPassword: null };
}

async function assignExistingFaculty(auth, policy, scopeRecord, input, meta) {
  validateTerm(policy, { endDate: input.endDate });
  const memberOfScope = policy.scopeType === "FACULTY" ? { department: { facultyId: scopeRecord.id } } : { departmentId: scopeRecord.id };

  const assignment = await prisma.$transaction(async (tx) => {
    const facultyAssignment = await findAssignment(
      { roleCode: "FACULTY_MEMBER", status: "ACTIVE", userId: input.userId, user: { deletedAt: null, status: "ACTIVE" }, ...memberOfScope },
      tx,
    );
    if (!facultyAssignment) {
      throw createHttpError(400, "Please correct the highlighted fields", {
        fields: { userId: `Pick an active faculty member of ${scopeRecord.name}` },
      });
    }
    const existingRole = await findAssignment({ roleCode: policy.roleCode, userId: input.userId, status: { in: OPEN_ASSIGNMENT_STATUSES } }, tx);
    if (existingRole) {
      throw createHttpError(409, `${facultyAssignment.user.fullName} is already a ${policy.label}`);
    }
    await ensureVacant(policy, scopeRecord, tx, undefined, { replaceHolder: input.replaceHolder, actorId: auth.user.id, userId: input.userId, meta });

    const created = await createAssignment(
      {
        userId: input.userId,
        roleCode: policy.roleCode,
        [SCOPE_FIELDS[policy.scopeType]]: scopeRecord.id,
        endDate: input.endDate ?? null,
        assignedById: auth.user.id,
      },
      tx,
    );
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "ROLE_ASSIGNED",
      entityType: "role_assignment",
      entityId: created.id,
      newValues: { userId: input.userId, roleCode: policy.roleCode, scope: scopeRecord.name, source: "existing_faculty" },
      meta,
    });
    return created;
  });

  return { item: presentRow(assignment), temporaryPassword: null };
}

export async function createManaged(auth, roleKey, input, meta) {
  const policy = getPolicy(auth, roleKey);
  const scope = await getAccessScope(auth);
  const scopeRecord = await requireScope(policy, scope, input.scopeId);
  if (!policy.createsAccount) {
    return assignRole(auth, policy, scopeRecord, input, meta);
  }
  return input.userId ? assignExistingFaculty(auth, policy, scopeRecord, input, meta) : createAccount(auth, policy, scopeRecord, input, meta);
}

function pickDefined(values) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export async function updateManaged(auth, roleKey, assignmentId, input, meta) {
  const { policy, scope, assignment } = await loadManagedAssignment(auth, roleKey, assignmentId);
  const field = SCOPE_FIELDS[policy.scopeType];

  const userChanges = pickDefined({
    fullName: input.fullName,
    designation: input.designation,
    specialization: input.specialization,
    joiningDate: input.joiningDate,
  });
  const assignmentChanges = pickDefined({
    status: input.status,
    startDate: input.startDate,
    endDate: input.endDate,
    cacPosition: input.cacPosition,
  });

  let targetScope = null;
  if (input.scopeId && input.scopeId !== assignment[field]) {
    targetScope = await requireScope(policy, scope, input.scopeId);
    assignmentChanges[field] = targetScope.id;
  }

  validateTerm(policy, {
    startDate: policy.termEndRequired ? null : assignmentChanges.startDate ?? assignment.startDate,
    endDate: assignmentChanges.endDate ?? (assignmentChanges.startDate ? assignment.endDate : undefined),
  });

  const updated = await prisma.$transaction(async (tx) => {
    const becomesActive = (assignmentChanges.status ?? assignment.status) === "ACTIVE";
    if (becomesActive && (targetScope || assignment.status !== "ACTIVE")) {
      await ensureVacant(policy, targetScope ?? presentScope(assignment), tx, assignment.id);
    }
    if (becomesActive && (assignmentChanges.cacPosition ?? assignment.cacPosition) === "SECRETARY") {
      await ensureSingleSecretary(assignment.departmentId, tx, assignment.id);
    }

    const deactivated = assignmentChanges.status === "INACTIVE" && assignment.status === "ACTIVE";
    if (policy.roleCode === "FACULTY_MEMBER" && assignmentChanges.status) {
      userChanges.status = assignmentChanges.status;
    }
    if (Object.keys(userChanges).length > 0 || deactivated) {
      await updateUser(assignment.userId, { ...userChanges, ...(deactivated ? { tokenVersion: { increment: 1 } } : {}) }, tx);
    }
    const result = await updateAssignment(assignment.id, assignmentChanges, tx);

    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "ROLE_ACCOUNT_UPDATED",
      entityType: "role_assignment",
      entityId: assignment.id,
      oldValues: {
        ...Object.fromEntries(Object.keys(userChanges).map((key) => [key, assignment.user[key] ?? null])),
        ...Object.fromEntries(Object.keys(assignmentChanges).map((key) => [key, assignment[key] ?? null])),
      },
      newValues: { ...userChanges, ...assignmentChanges },
      meta,
    });
    return result;
  });

  return presentRow(updated);
}

async function ensureFacultyRemovable(assignment, tx) {
  const sections = await tx.courseAllocation.count({
    where: { facultyMemberId: assignment.userId, section: { semester: { isCurrent: true } } },
  });
  if (sections > 0) {
    throw createHttpError(409, "This faculty member teaches sections this semester and cannot be deleted");
  }
}

async function transferOpenCacTasks(auth, assignment, transferToUserId, tx) {
  const openTaskWhere = { assignedToId: assignment.userId, departmentId: assignment.departmentId, status: { not: "DONE" } };
  const openTasks = await tx.cacTask.count({ where: openTaskWhere });
  if (openTasks === 0) return 0;

  const target = transferToUserId
    ? await findAssignment(
        { roleCode: "CAC_MEMBER", status: "ACTIVE", departmentId: assignment.departmentId, userId: transferToUserId, id: { not: assignment.id } },
        tx,
      )
    : null;
  if (!target) {
    throw createHttpError(400, "Please correct the highlighted fields", {
      fields: { transferToUserId: `Pick an active member to take over ${openTasks} open tasks` },
    });
  }
  await tx.cacTask.updateMany({ where: openTaskWhere, data: { assignedToId: target.userId } });
  return openTasks;
}

export async function removeManaged(auth, roleKey, assignmentId, { transferToUserId }, meta) {
  const { policy, assignment } = await loadManagedAssignment(auth, roleKey, assignmentId);
  if (assignment.userId === auth.user.id) {
    throw createHttpError(400, "You cannot remove your own account");
  }

  await prisma.$transaction(async (tx) => {
    if (policy.roleCode === "FACULTY_MEMBER") {
      await ensureFacultyRemovable(assignment, tx);
    }
    const transferredTasks = policy.roleCode === "CAC_MEMBER" ? await transferOpenCacTasks(auth, assignment, transferToUserId, tx) : 0;

    const keepsAccount =
      policy.createsAccount &&
      policy.roleCode !== "FACULTY_MEMBER" &&
      (await tx.roleAssignment.count({ where: { userId: assignment.userId, id: { not: assignment.id }, status: { in: OPEN_ASSIGNMENT_STATUSES } } })) > 0;
    const deletesAccount = policy.createsAccount && !keepsAccount;

    if (deletesAccount) {
      await endAssignments({ userId: assignment.userId }, auth.user.id, tx);
      await updateUser(assignment.userId, { status: "INACTIVE", deletedAt: new Date(), tokenVersion: { increment: 1 } }, tx);
    } else {
      await endAssignments({ id: assignment.id }, auth.user.id, tx);
    }

    await recordAudit(tx, {
      actorId: auth.user.id,
      action: deletesAccount ? "USER_DELETED" : "ROLE_REMOVED",
      entityType: deletesAccount ? "user" : "role_assignment",
      entityId: deletesAccount ? assignment.userId : assignment.id,
      oldValues: { fullName: assignment.user.fullName, roleCode: policy.roleCode, scope: presentScope(assignment)?.name },
      newValues: transferredTasks > 0 ? { transferredTasks, transferToUserId } : undefined,
      meta,
    });
  });
}

export async function getRemovalImpact(auth, roleKey, assignmentId) {
  const { policy, assignment } = await loadManagedAssignment(auth, roleKey, assignmentId);
  const impact = { openTasks: 0, transferTargets: [] };
  if (policy.roleCode === "CAC_MEMBER") {
    impact.openTasks = await prisma.cacTask.count({
      where: { assignedToId: assignment.userId, departmentId: assignment.departmentId, status: { not: "DONE" } },
    });
    const members = await findAssignments({ roleCode: "CAC_MEMBER", status: "ACTIVE", departmentId: assignment.departmentId, id: { not: assignment.id } });
    impact.transferTargets = members.map((member) => ({ id: member.userId, fullName: member.user.fullName }));
  }
  return impact;
}
