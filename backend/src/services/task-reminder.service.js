import { REMINDER_INTERVAL_HOURS, REMINDER_SCAN_MINUTES, REMINDER_WINDOW_DAYS } from "../config/cac.js";
import { prisma } from "../config/prisma.js";
import { addDays, addHours, today } from "../utils/dates.js";

export async function sendDueTaskReminders() {
  const now = new Date();
  const dueTasks = await prisma.cacTask.findMany({
    where: {
      status: { not: "DONE" },
      deadline: { lte: addDays(today(), REMINDER_WINDOW_DAYS) },
      OR: [{ lastReminderAt: null }, { lastReminderAt: { lt: addHours(now, -REMINDER_INTERVAL_HOURS) } }],
      assignedTo: { deletedAt: null, status: "ACTIVE" },
    },
    select: { id: true, assignedToId: true, deadline: true },
  });
  if (dueTasks.length === 0) return 0;

  await prisma.$transaction([
    prisma.cacTask.updateMany({ where: { id: { in: dueTasks.map((task) => task.id) } }, data: { lastReminderAt: now } }),
    prisma.auditLog.createMany({
      data: dueTasks.map((task) => ({
        action: "CAC_TASK_REMINDER_SENT",
        entityType: "cac_task",
        entityId: task.id,
        newValues: { assignedToId: task.assignedToId, deadline: task.deadline.toISOString().slice(0, 10), source: "automatic" },
      })),
    }),
  ]);
  return dueTasks.length;
}

export function startTaskReminderSchedule() {
  const run = () => sendDueTaskReminders().catch((error) => console.error(`Task reminder run failed: ${error.message}`));
  run();
  const timer = setInterval(run, REMINDER_SCAN_MINUTES * 60 * 1000);
  timer.unref();
  return timer;
}
