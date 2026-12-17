import { prefetchApi } from "./api";

const PAGE_DATA = {
  "/users": ["/users?page=1"],
  "/courses": ["/courses?page=1"],
  "/allocations": ["/allocations?page=1"],
  "/focal-assignments": ["/focal-assignments"],
  "/my-courses": ["/my-courses"],
  "/folders": ["/folders/mine"],
  "/folder-monitoring": ["/folders/monitoring?page=1"],
  "/assigned-folders": ["/folders/assigned"],
  "/passwords": ["/admin/passwords?page=1"],
  "/audit-logs": ["/admin/audit-logs?page=1"],
  "/cac/tasks": ["/cac/tasks?tab=all&page=1"],
  "/cac/my-tasks": ["/cac/my-tasks?tab=open&page=1"],
  "/cac/reports": ["/cac/reports"],
  "/reports": ["/reports/catalog", "/reports/overview"],
  "/faculty-performance": ["/reports/catalog", "/reports/faculty"],
  "/clo-attainment": ["/reports/catalog"],
  "/profile": ["/profile"],
};

export function pageDataPaths(href, roleCode) {
  if (href === "/dashboard") return [`/dashboard?role=${roleCode}`];
  if (href.startsWith("/accounts/")) {
    const roleKey = href.slice("/accounts/".length);
    return [`/accounts/${roleKey}/options`, `/accounts/${roleKey}?page=1`];
  }
  return PAGE_DATA[href] ?? [];
}

export function prefetchPageData(href, roleCode) {
  for (const path of pageDataPaths(href, roleCode)) prefetchApi(path);
}
