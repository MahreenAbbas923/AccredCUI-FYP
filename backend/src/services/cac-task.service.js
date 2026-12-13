import { prisma } from "../config/prisma.js";
import {
  countMemberUpdates,
  createTask,
  createTaskUpdate,
  deleteTask,
  findTask,
  findTaskUpdates,
  findTasks,
  findTasksPage,
  updateTask,
} from "../repositories/cac-task.repository.js";
import { findCourses } from "../repositories/course.repository.js";
import { findDepartments } from "../repositories/organization.repository.js";
import { findAssignment, findAssignments } from "../repositories/role-assignment.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { toDateOnly, today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { getAccessScope } from "./access-scope.service.js";
import { recordAudit } from "./audit.service.js";
import { listSemesters, memberProgress, presentTask, resolveSemester, summarizeTasks, taskTabWhere } from "./task-common.js";

const TASK_ORDER = [{ status: "asc" }, { deadline: "asc" }, { createdAt: "asc" }];

function requireTaskAccess(auth, { manage = false } = {}) {
  const allowed = manage ? auth.permissions.has("cac_tasks.manage") : auth.permissions.has("cac_tasks.view") || auth.permissions.has("cac_tasks.manage");
  if (!allowed) {
    throw createHttpError(403, manage ? "Only the CAC Head can manage CAC tasks" : "You are not allowed to view CAC tasks");
  }
}

function scopeWhere(scope) {
  return scope.all ? {} : { departmentId: { in: scope.departmentIds } };
}

function activeMembersWhere(departmentIds) {
  return currentAssignmentWhere({ roleCode: "CAC_MEMBER", user: { deletedAt: null, status: "ACTIVE" }, ...(departmentIds ? { departmentId: { in: departmentIds } } : {}) });
}

function searchWhere(term) {
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" };
  return { OR: [{ course: { code: contains } }, { course: { title: contains } }, { assignedTo: { fullName: contains } }, { note: contains }] };
}

async function loadScopedTask(auth, taskId, extra = {}) {
  const scope = await getAccessScope(auth);
  const task = await findTask({ id: taskId, ...scopeWhere(scope), ...extra });
  if (!task) {
    throw createHttpError(404, "Task not found");
  }
  return task;
}

async function requireActiveMember(userId, departmentId, db = prisma) {
  const member = await findAssignment(currentAssignmentWhere({ roleCode: "CAC_MEMBER", userId, departmentId, user: { deletedAt: null, status: "ACTIVE" } }), db);
  if (!member) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { assignedToId: "Pick an active CAC member of this department" } });
  }
  return member;
}

async function requireScopedCourse(scope, courseId) {
  const course = await prisma.course.findFirst({ where: { id: courseId, isActive: true, ...scopeWhere(scope) } });
  if (!course) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { courseId: "Pick an active course of your department" } });
  }
  return course;
}

function deadlineLimit(semester) {
  return semester.cdfDeadline ?? semester.endDate;
}

function validateDeadline(deadline, semester) {
  if (deadline <= today()) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { deadline: "The deadline must be a future date" } });
  }
  if (deadline > deadlineLimit(semester)) {
    const limitLabel = semester.cdfDeadline ? "the CDF deadline" : "the end of the semester";
    throw createHttpError(400, "Please correct the highlighted fields", {
      fields: { deadline: `The deadline cannot be later than ${limitLabel} (${toDateOnly(deadlineLimit(semester))})` },
    });
  }
}

export async function listTasks(auth, query) {
  requireTaskAccess(auth);
  const scope = await getAccessScope(auth);
  const semester = await resolveSemester(query.semesterId);
  const pagination = readPagination(query);
  const baseWhere = { semesterId: semester.id, ...scopeWhere(scope) };
  const filters = {
    ...(typeof query.memberId === "string" && query.memberId ? { assignedToId: query.memberId } : {}),
    ...(typeof query.taskType === "string" && query.taskType ? { taskType: query.taskType } : {}),
    ...(typeof query.departmentId === "string" && query.departmentId ? { departmentId: query.departmentId } : {}),
  };

  const [[tasks, total], semesterTasks, members, semesters, departments] = await Promise.all([
    findTasksPage({
      where: { AND: [baseWhere, filters, taskTabWhere(query.tab), searchWhere(readSearchTerm(query))] },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: TASK_ORDER,
    }),
    prisma.cacTask.findMany({ where: { AND: [baseWhere, filters] }, select: { status: true, deadline: true, assignedToId: true } }),
    findAssignments(activeMembersWhere(scope.all ? null : scope.departmentIds)),
    listSemesters(),
    findDepartments(scope.all ? {} : { id: { in: scope.departmentIds } }),
  ]);

  return {
    ...toPage(tasks.map(presentTask), total, pagination),
    summary: summarizeTasks(semesterTasks),
    memberProgress: memberProgress(members, semesterTasks),
    semester: { id: semester.id, name: semester.name, cdfDeadline: toDateOnly(semester.cdfDeadline) },
    semesters,
    departments: departments.map(({ id, name, code }) => ({ id, name, code })),
    canManage: auth.permissions.has("cac_tasks.manage"),
  };
}

export async function getTaskOptions(auth) {
  requireTaskAccess(auth, { manage: true });
  const scope = await getAccessScope(auth);
  const semester = await resolveSemester();
  const [members, openTasks, courses] = await Promise.all([
    findAssignments(activeMembersWhere(scope.departmentIds)),
    prisma.cacTask.groupBy({ by: ["assignedToId"], where: { status: { not: "DONE" }, ...scopeWhere(scope) }, _count: { _all: true } }),
    findCourses({ isActive: true, ...scopeWhere(scope) }),
  ]);
  const openByMember = new Map(openTasks.map((group) => [group.assignedToId, group._count._all]));

  return {
    semester: { id: semester.id, name: semester.name, deadlineLimit: toDateOnly(deadlineLimit(semester)), hasCdfDeadline: Boolean(semester.cdfDeadline) },
    members: members
      .map((member) => ({
        userId: member.userId,
        fullName: member.user.fullName,
        designation: member.user.designation,
        cacPosition: member.cacPosition,
        departmentId: member.departmentId,
        openTasks: openByMember.get(member.userId) ?? 0,
      }))
      .sort((first, second) => first.openTasks - second.openTasks || first.fullName.localeCompare(second.fullName)),
    courses,
  };
}

export async function createCacTask(auth, input, meta) {
  requireTaskAccess(auth, { manage: true });
  const scope = await getAccessScope(auth);
  const semester = await resolveSemester();
  const course = await requireScopedCourse(scope, input.courseId);
  validateDeadline(input.deadline, semester);

  const task = await prisma.$transaction(async (tx) => {
    await requireActiveMember(input.assignedToId, course.departmentId, tx);
    const created = await createTask(
      {
        departmentId: course.departmentId,
        semesterId: semester.id,
        courseId: course.id,
        taskType: input.taskType,
        assignedToId: input.assignedToId,
        assignedById: auth.user.id,
        priority: input.priority,
        deadline: input.deadline,
        note: input.note,
      },
      tx,
    );
    await createTaskUpdate({ taskId: created.id, updatedById: auth.user.id, status: "NOT_STARTED", progress: 0, note: "Task assigned" }, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "CAC_TASK_ASSIGNED",
      entityType: "cac_task",
      entityId: created.id,
      newValues: { taskType: input.taskType, course: course.code, assignedToId: input.assignedToId, deadline: input.deadline, priority: input.priority },
      meta,
    });
    return created;
  });

  return presentTask(task);
}

const CHANGE_LABELS = { taskType: "task type", courseId: "course", assignedToId: "member", deadline: "deadline", priority: "priority", note: "note" };

export async function updateCacTask(auth, taskId, input, meta) {
  requireTaskAccess(auth, { manage: true });
  const scope = await getAccessScope(auth);
  const task = await loadScopedTask(auth, taskId);
  if (task.status === "DONE") {
    throw createHttpError(409, "Reopen the task before changing it");
  }

  const changes = Object.fromEntries(
    Object.entries(input).filter(([key, value]) => value !== undefined && String(value) !== String(task[key] ?? null)),
  );
  if (Object.keys(changes).length === 0) {
    return presentTask(task);
  }

  const departmentId = changes.courseId ? (await requireScopedCourse(scope, changes.courseId)).departmentId : task.departmentId;
  if (changes.courseId && departmentId !== task.departmentId) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { courseId: "Pick a course of the same department" } });
  }
  if (changes.deadline) {
    validateDeadline(changes.deadline, await resolveSemester(task.semesterId));
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (changes.assignedToId) {
      await requireActiveMember(changes.assignedToId, departmentId, tx);
    }
    const result = await updateTask(task.id, changes, tx);
    const changedLabels = Object.keys(changes).map((key) => CHANGE_LABELS[key]);
    await createTaskUpdate(
      { taskId: task.id, updatedById: auth.user.id, status: task.status, progress: task.progress, note: `CAC Head changed ${changedLabels.join(", ")}`.slice(0, 300) },
      tx,
    );
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "CAC_TASK_UPDATED",
      entityType: "cac_task",
      entityId: task.id,
      oldValues: Object.fromEntries(Object.keys(changes).map((key) => [key, task[key] ?? null])),
      newValues: changes,
      meta,
    });
    return result;
  });

  return presentTask(updated);
}

export async function reopenCacTask(auth, taskId, { note }, meta) {
  requireTaskAccess(auth, { manage: true });
  const task = await loadScopedTask(auth, taskId, { status: "DONE" });

  const updated = await prisma.$transaction(async (tx) => {
    const result = await updateTask(task.id, { status: "IN_PROGRESS", progress: 90, completedAt: null }, tx);
    await createTaskUpdate({ taskId: task.id, updatedById: auth.user.id, status: "IN_PROGRESS", progress: 90, note: note ?? "Reopened by the CAC Head" }, tx);
    await recordAudit(tx, { actorId: auth.user.id, action: "CAC_TASK_REOPENED", entityType: "cac_task", entityId: task.id, newValues: { note }, meta });
    return result;
  });

  return presentTask(updated);
}

export async function remindCacTask(auth, taskId, meta) {
  requireTaskAccess(auth, { manage: true });
  const task = await loadScopedTask(auth, taskId, { status: { not: "DONE" } });

  const updated = await prisma.$transaction(async (tx) => {
    const result = await updateTask(task.id, { lastReminderAt: new Date() }, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "CAC_TASK_REMINDER_SENT",
      entityType: "cac_task",
      entityId: task.id,
      newValues: { assignedToId: task.assignedToId, deadline: task.deadline, source: "manual" },
      meta,
    });
    return result;
  });

  return presentTask(updated);
}

export async function removeCacTask(auth, taskId, meta) {
  requireTaskAccess(auth, { manage: true });
  const task = await loadScopedTask(auth, taskId);
  if (task.status !== "NOT_STARTED" || (await countMemberUpdates(task.id, task.assignedToId)) > 0) {
    throw createHttpError(409, "Only tasks the member has not started can be deleted");
  }
  await deleteTask(task.id);
  await recordAudit(prisma, {
    actorId: auth.user.id,
    action: "CAC_TASK_DELETED",
    entityType: "cac_task",
    entityId: task.id,
    oldValues: { taskType: task.taskType, course: task.course.code, assignedToId: task.assignedToId },
    meta,
  });
}

export async function getTaskDetail(auth, taskId) {
  const canView = auth.permissions.has("cac_tasks.view") || auth.permissions.has("cac_tasks.manage");
  const task = canView
    ? await loadScopedTask(auth, taskId)
    : auth.permissions.has("cac_tasks.view_own")
      ? await findTask({ id: taskId, assignedToId: auth.user.id })
      : null;
  if (!task) {
    throw createHttpError(canView ? 404 : 403, canView ? "Task not found" : "You are not allowed to view this task");
  }

  const updates = await findTaskUpdates(task.id);
  return {
    task: presentTask(task),
    history: updates.map((update) => ({
      id: update.id,
      status: update.status,
      progress: update.progress,
      note: update.note,
      updatedBy: update.updatedBy,
      createdAt: update.createdAt,
    })),
  };
}

export async function listScopedTasks(auth, where) {
  const scope = await getAccessScope(auth);
  return findTasks({ ...where, ...scopeWhere(scope) });
}
