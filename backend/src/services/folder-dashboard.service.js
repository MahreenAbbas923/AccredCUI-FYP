import { findCurrentSemester } from "../repositories/organization.repository.js";
import { listAssignedFolders, listMonitoredFolders } from "./folder-monitor.service.js";
import { listMyFolders } from "./folder.service.js";

export async function getFolderDashboard(auth) {
  if (!(await findCurrentSemester())) return null;

  if (auth.roleCode === "FACULTY_MEMBER" && auth.permissions.has("folders.manage_own")) {
    const mine = await listMyFolders(auth, {});
    return { type: "own", summary: mine.summary, items: mine.items };
  }
  if (auth.roleCode === "FOCAL_PERSON" && auth.permissions.has("folders.view_assigned")) {
    const assigned = await listAssignedFolders(auth, {});
    return { type: "assigned", summary: assigned.summary, items: assigned.items.slice(0, 6) };
  }
  if (auth.permissions.has("folders.monitor")) {
    const monitored = await listMonitoredFolders(auth, { state: "OVERDUE", pageSize: 6 });
    return { type: "monitor", summary: monitored.summary, items: monitored.items };
  }
  return null;
}
