import { FOLDER_REMINDER_INTERVAL_HOURS, FOLDER_REMINDER_SCAN_MINUTES, FOLDER_REMINDER_WINDOW_DAYS } from "../config/folder.js";
import { prisma } from "../config/prisma.js";
import { addDays, addHours, today } from "../utils/dates.js";
import { folderProgress } from "./folder-progress.js";

export async function sendFolderReminders() {
  const folders = await prisma.courseFolder.findMany({
    where: {
      status: { in: ["DRAFT", "RETURNED"] },
      deadline: { not: null, lte: addDays(today(), FOLDER_REMINDER_WINDOW_DAYS) },
      reminders: { none: { reminderType: "AUTOMATIC_REMINDER", sentAt: { gt: addHours(new Date(), -FOLDER_REMINDER_INTERVAL_HOURS) } } },
    },
    select: {
      id: true,
      documents: { select: { documentType: true } },
      assessments: { select: { assessmentType: true, sequenceNumber: true, fileId: true, samples: { select: { performanceLevel: true } } } },
    },
  });

  const due = folders.map((folder) => ({ folder, missing: folderProgress(folder).missing })).filter(({ missing }) => missing.length > 0);
  if (due.length === 0) return 0;

  await prisma.folderReminder.createMany({
    data: due.map(({ folder, missing }) => ({
      folderId: folder.id,
      reminderType: "AUTOMATIC_REMINDER",
      message: "Your course folder deadline is close or has passed. Please upload the missing items.",
      missingItems: missing,
    })),
  });
  return due.length;
}

export function startFolderReminderSchedule() {
  const run = () => sendFolderReminders().catch((error) => console.error(`Folder reminder run failed: ${error.message}`));
  run();
  const timer = setInterval(run, FOLDER_REMINDER_SCAN_MINUTES * 60 * 1000);
  timer.unref();
  return timer;
}
