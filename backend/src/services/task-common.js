import { COMPLETION_WEEKS } from "../config/cac.js";
import { prisma } from "../config/prisma.js";
import { findCurrentSemester } from "../repositories/organization.repository.js";
import { addDays, toDateOnly, today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";

export function overdueWhere() {
  return { status: { not: "DONE" }, deadline: { lt: today() } };
}

export function taskTabWhere(tab) {
  if (tab === "open") return { status: { not: "DONE" } };
  if (tab === "overdue") return overdueWhere();
  if (tab === "done") return { status: "DONE" };
  return {};
}

export async function resolveSemester(semesterId) {
  const semester =
    typeof semesterId === "string" && semesterId ? await prisma.semester.findUnique({ where: { id: semesterId } }) : await findCurrentSemester();
  if (!semester) {
    throw createHttpError(409, "No current semester is configured. Ask the University Admin to set one.");
  }
  return semester;
}

export function listSemesters() {
  return prisma.semester.findMany({ orderBy: [{ year: "desc" }, { term: "desc" }], select: { id: true, name: true, isCurrent: true } });
}

export function isOverdue(task, date = today()) {
  return task.status !== "DONE" && task.deadline < date;
}

export function presentTask(task) {
  return {
    id: task.id,
    taskType: task.taskType,
    priority: task.priority,
    status: task.status,
    progress: task.progress,
    deadline: toDateOnly(task.deadline),
    note: task.note,
    memberNote: task.memberNote,
    completedAt: task.completedAt,
    lastReminderAt: task.lastReminderAt,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    isOverdue: isOverdue(task),
    course: task.course,
    assignedTo: task.assignedTo,
    assignedBy: task.assignedBy,
    department: task.department,
    semester: task.semester,
  };
}

export function summarizeTasks(tasks) {
  const date = today();
  return {
    all: tasks.length,
    open: tasks.filter((task) => task.status !== "DONE").length,
    overdue: tasks.filter((task) => isOverdue(task, date)).length,
    done: tasks.filter((task) => task.status === "DONE").length,
  };
}

function weekStart(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
}

export function weeklyCompletion(tasks, weeks = COMPLETION_WEEKS) {
  const currentWeek = weekStart(new Date());
  return Array.from({ length: weeks }, (_, index) => {
    const start = addDays(currentWeek, (index - weeks + 1) * 7);
    const end = addDays(start, 7);
    return {
      weekStart: toDateOnly(start),
      done: tasks.filter((task) => task.completedAt && task.completedAt >= start && task.completedAt < end).length,
      current: index === weeks - 1,
    };
  });
}

export function memberProgress(members, tasks) {
  const date = today();
  return members
    .map((member) => {
      const own = tasks.filter((task) => task.assignedToId === member.userId);
      return {
        userId: member.userId,
        fullName: member.user.fullName,
        designation: member.user.designation,
        cacPosition: member.cacPosition,
        done: own.filter((task) => task.status === "DONE").length,
        open: own.filter((task) => task.status !== "DONE").length,
        overdue: own.filter((task) => isOverdue(task, date)).length,
      };
    })
    .sort((first, second) => second.overdue - first.overdue || second.open - first.open || first.fullName.localeCompare(second.fullName));
}
