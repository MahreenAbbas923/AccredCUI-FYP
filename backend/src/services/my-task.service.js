import { prisma } from "../config/prisma.js";
import { createTaskUpdate, findTask, findTasksPage, updateTask } from "../repositories/cac-task.repository.js";
import { today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { recordAudit } from "./audit.service.js";
import { isOverdue, listSemesters, presentTask, resolveSemester, summarizeTasks, taskTabWhere } from "./task-common.js";

const VALID_TABS = ["open", "overdue", "done", "all"];

function requireOwnTaskAccess(auth, permission) {
  if (!auth.permissions.has(permission)) {
    throw createHttpError(403, "You are not allowed to manage CAC tasks");
  }
}

export async function listMyTasks(auth, query) {
  requireOwnTaskAccess(auth, "cac_tasks.view_own");
  const semester = await resolveSemester(query.semesterId);
  const pagination = readPagination(query);
  const tab = VALID_TABS.includes(query.tab) ? query.tab : "open";
  const term = readSearchTerm(query);
  const baseWhere = { assignedToId: auth.user.id, semesterId: semester.id };

  const [[tasks, total], allTasks, semesters] = await Promise.all([
    findTasksPage({
      where: {
        ...baseWhere,
        ...taskTabWhere(tab),
        ...(term ? { OR: [{ course: { code: { contains: term, mode: "insensitive" } } }, { course: { title: { contains: term, mode: "insensitive" } } }] } : {}),
      },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: tab === "done" ? [{ completedAt: "desc" }] : [{ deadline: "asc" }, { priority: "desc" }],
    }),
    prisma.cacTask.findMany({ where: baseWhere, select: { status: true, deadline: true } }),
    listSemesters(),
  ]);

  return {
    ...toPage(tasks.map(presentTask), total, pagination),
    tab,
    summary: summarizeTasks(allTasks),
    semester: { id: semester.id, name: semester.name },
    semesters,
  };
}

export async function updateMyTaskStatus(auth, taskId, input, meta) {
  requireOwnTaskAccess(auth, "cac_tasks.update_own");
  const task = await findTask({ id: taskId, assignedToId: auth.user.id });
  if (!task) {
    throw createHttpError(404, "Task not found");
  }
  if (task.status === "DONE") {
    throw createHttpError(409, "This task is done. Only the CAC Head can reopen it.");
  }
  if (isOverdue(task, today()) && !input.note) {
    throw createHttpError(400, "Please correct the highlighted fields", { fields: { note: "A note is required because the task is late" } });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await updateTask(
      task.id,
      { status: input.status, progress: input.progress, memberNote: input.note ?? task.memberNote, completedAt: input.status === "DONE" ? new Date() : null },
      tx,
    );
    await createTaskUpdate({ taskId: task.id, updatedById: auth.user.id, status: input.status, progress: input.progress, note: input.note }, tx);
    await recordAudit(tx, {
      actorId: auth.user.id,
      action: "CAC_TASK_STATUS_UPDATED",
      entityType: "cac_task",
      entityId: task.id,
      oldValues: { status: task.status, progress: task.progress },
      newValues: { status: input.status, progress: input.progress },
      meta,
    });
    return result;
  });

  return presentTask(updated);
}
