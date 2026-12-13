import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { startFolderReminderSchedule } from "./services/folder-reminder.service.js";
import { getReferenceData } from "./services/reference-cache.service.js";
import { startTaskReminderSchedule } from "./services/task-reminder.service.js";

const server = createApp().listen(env.port, () => {
  console.log(`AccredCUI API listening on port ${env.port} (${env.nodeEnv})`);
  prisma
    .$connect()
    .then(getReferenceData)
    .catch((error) => console.error(`Database warm-up failed: ${error.message}`));
  startTaskReminderSchedule();
  startFolderReminderSchedule();
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
