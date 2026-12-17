import { findTasks } from "../repositories/cac-task.repository.js";
import { findDepartments } from "../repositories/organization.repository.js";
import { findAssignments } from "../repositories/role-assignment.repository.js";
import { currentAssignmentWhere } from "../repositories/user.repository.js";
import { addDays, toDateOnly } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { getAccessScope } from "./access-scope.service.js";
import { isOverdue, listSemesters, memberProgress, presentTask, resolveSemester, summarizeTasks, weeklyCompletion } from "./task-common.js";
import { TASK_TYPES } from "../config/cac.js";

function percent(part, whole) {
  return whole === 0 ? null : Math.round((part / whole) * 100);
}

function completedOnTime(task) {
  return task.status === "DONE" && task.completedAt && task.completedAt < addDays(task.deadline, 1);
}

function aggregate(tasks) {
  const summary = summarizeTasks(tasks);
  const done = tasks.filter((task) => task.status === "DONE");
  return {
    ...summary,
    completionRate: percent(summary.done, summary.all),
    onTimeRate: percent(done.filter(completedOnTime).length, done.length),
    averageProgress: tasks.length ? Math.round(tasks.reduce((total, task) => total + task.progress, 0) / tasks.length) : null,
  };
}

export async function getCacReport(auth, query) {
  if (!auth.permissions.has("cac_reports.view")) {
    throw createHttpError(403, "You are not allowed to view CAC reports");
  }
  const scope = await getAccessScope(auth);
  const semester = await resolveSemester(query.semesterId);
  const departments = await findDepartments(scope.all ? {} : { id: { in: scope.departmentIds } });
  const departmentIds = typeof query.departmentId === "string" && departments.some((item) => item.id === query.departmentId) ? [query.departmentId] : departments.map((item) => item.id);

  const [tasks, members, semesters] = await Promise.all([
    findTasks({ semesterId: semester.id, departmentId: { in: departmentIds } }),
    findAssignments(currentAssignmentWhere({ roleCode: "CAC_MEMBER", departmentId: { in: departmentIds }, user: { deletedAt: null } })),
    listSemesters(),
  ]);

  const progressByMember = memberProgress(members, tasks).map((member) => {
    const own = tasks.filter((task) => task.assignedToId === member.userId);
    const ordered = [...own].sort((first, second) => new Date(first.deadline) - new Date(second.deadline));
    return { ...member, ...aggregate(own), tasks: ordered.map(presentTask) };
  });

  return {
    semester: { id: semester.id, name: semester.name },
    semesters,
    departments: departments.map(({ id, name, code }) => ({ id, name, code })),
    generatedAt: new Date(),
    totals: aggregate(tasks),
    byDepartment: departments
      .filter((department) => departmentIds.includes(department.id))
      .map((department) => ({ id: department.id, name: department.name, ...aggregate(tasks.filter((task) => task.departmentId === department.id)) })),
    byType: TASK_TYPES.map((taskType) => ({ taskType, ...aggregate(tasks.filter((task) => task.taskType === taskType)) })),
    byMember: progressByMember,
    weekly: weeklyCompletion(tasks),
    overdueTasks: tasks.filter((task) => isOverdue(task)).map(presentTask),
    deadlineWindow: { from: toDateOnly(semester.startDate), to: toDateOnly(semester.cdfDeadline ?? semester.endDate) },
  };
}
