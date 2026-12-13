import { prisma } from "../config/prisma.js";
import { findTasks } from "../repositories/cac-task.repository.js";
import { findAssignments } from "../repositories/role-assignment.repository.js";
import { findCurrentSemester } from "../repositories/organization.repository.js";
import { addDays, toDateOnly } from "../utils/dates.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { isOverdue, memberProgress, presentTask, summarizeTasks, weeklyCompletion } from "./task-common.js";

const OPEN_ASSIGNMENT = { in: ["ACTIVE", "INACTIVE"] };
const LIVE_USER = { user: { deletedAt: null } };

function card(label, value, hint) {
  return { label, value, hint: hint ?? null };
}

export async function cacHeadDashboard(auth) {
  const departmentIds = auth.assignments.map((assignment) => assignment.departmentId);
  const semester = await findCurrentSemester();
  const [members, faculty, tasks] = await Promise.all([
    findAssignments({ roleCode: "CAC_MEMBER", status: OPEN_ASSIGNMENT, departmentId: { in: departmentIds }, ...LIVE_USER }),
    prisma.roleAssignment.count({ where: { roleCode: "FACULTY_MEMBER", status: "ACTIVE", departmentId: { in: departmentIds }, ...LIVE_USER } }),
    semester ? findTasks({ semesterId: semester.id, departmentId: { in: departmentIds } }) : [],
  ]);
  const active = members.filter((member) => member.status === "ACTIVE");
  const secretary = active.find((member) => member.cacPosition === "SECRETARY");
  const summary = summarizeTasks(tasks);

  return {
    department: auth.assignments[0].department,
    term: { startDate: toDateOnly(auth.assignments[0].startDate), endDate: toDateOnly(auth.assignments[0].endDate) },
    cdfDeadline: toDateOnly(semester?.cdfDeadline),
    cards: [
      card("Active members", active.length, `${members.length - active.length} inactive · ${faculty - members.length} faculty not in CAC`),
      card("Open tasks", summary.open, `${summary.done} done this semester`),
      card("Overdue tasks", summary.overdue, "deadline passed and not done"),
      card("Secretary", secretary ? secretary.user.fullName : "Not assigned"),
    ],
    weekly: weeklyCompletion(tasks),
    openByMember: memberProgress(active, tasks),
    upcomingDeadlines: tasks
      .filter((task) => task.status !== "DONE")
      .slice(0, 6)
      .map(presentTask),
    members: members.map((member) => ({ ...presentAssignment(member), user: presentUser(member.user) })),
  };
}

export async function cacMemberDashboard(auth) {
  const membership = auth.assignments[0];
  const semester = await findCurrentSemester();
  const [cacHead, members, tasks] = await Promise.all([
    findAssignments({ roleCode: "CAC_HEAD", status: "ACTIVE", departmentId: membership.departmentId, ...LIVE_USER }),
    findAssignments({ roleCode: "CAC_MEMBER", status: "ACTIVE", departmentId: membership.departmentId, ...LIVE_USER }),
    semester ? findTasks({ semesterId: semester.id, assignedToId: auth.user.id }) : [],
  ]);
  const summary = summarizeTasks(tasks);
  const openTasks = tasks.filter((task) => task.status !== "DONE").sort((first, second) => Number(isOverdue(second)) - Number(isOverdue(first)) || first.deadline - second.deadline);
  const reminderSince = addDays(new Date(), -7);

  return {
    department: membership.department,
    membership: presentAssignment(membership),
    cards: [
      card("Open tasks", summary.open, `${summary.all} assigned this semester`),
      card("Overdue tasks", summary.overdue, "finish these first"),
      card("Done", summary.done),
      card("CAC Head", cacHead[0]?.user.fullName ?? "Not assigned", membership.cacPosition === "SECRETARY" ? "You are the CAC Secretary" : null),
    ],
    myTasks: openTasks.slice(0, 6).map(presentTask),
    reminders: openTasks.filter((task) => task.lastReminderAt && task.lastReminderAt >= reminderSince).map(presentTask),
    members: members.map((member) => ({ fullName: member.user.fullName, designation: member.user.designation, cacPosition: member.cacPosition })),
  };
}
