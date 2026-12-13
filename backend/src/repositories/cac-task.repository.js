import { prisma } from "../config/prisma.js";

export const TASK_INCLUDE = {
  course: { select: { id: true, code: true, title: true } },
  assignedTo: { select: { id: true, fullName: true, employeeId: true, designation: true } },
  assignedBy: { select: { id: true, fullName: true } },
  department: { select: { id: true, name: true, code: true } },
  semester: { select: { id: true, name: true } },
};

export function findTasksPage({ where, skip, take, orderBy }, db = prisma) {
  return Promise.all([db.cacTask.findMany({ where, skip, take, orderBy, include: TASK_INCLUDE }), db.cacTask.count({ where })]);
}

export function findTasks(where, db = prisma) {
  return db.cacTask.findMany({ where, include: TASK_INCLUDE, orderBy: { deadline: "asc" } });
}

export function findTask(where, db = prisma) {
  return db.cacTask.findFirst({ where, include: TASK_INCLUDE });
}

export function countTasks(where, db = prisma) {
  return db.cacTask.count({ where });
}

export function createTask(data, db = prisma) {
  return db.cacTask.create({ data, include: TASK_INCLUDE });
}

export function updateTask(id, data, db = prisma) {
  return db.cacTask.update({ where: { id }, data, include: TASK_INCLUDE });
}

export function deleteTask(id, db = prisma) {
  return db.$transaction([db.cacTaskUpdate.deleteMany({ where: { taskId: id } }), db.cacTask.delete({ where: { id } })]);
}

export function createTaskUpdate(data, db = prisma) {
  return db.cacTaskUpdate.create({ data });
}

export function findTaskUpdates(taskId, db = prisma) {
  return db.cacTaskUpdate.findMany({
    where: { taskId },
    orderBy: { createdAt: "desc" },
    include: { updatedBy: { select: { id: true, fullName: true } } },
  });
}

export function countMemberUpdates(taskId, userId, db = prisma) {
  return db.cacTaskUpdate.count({ where: { taskId, updatedById: userId } });
}
