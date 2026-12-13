import { exportReport } from "../services/report-export.service.js";
import { getReport, getReportCatalog } from "../services/report.service.js";
import { getRequestMeta } from "../utils/request-meta.js";

export async function getCatalog(request, response) {
  response.json(await getReportCatalog(request.auth));
}

export async function getOne(request, response) {
  response.json(await getReport(request.auth, request.params.reportKey, request.query));
}

export async function getExport(request, response) {
  const file = await exportReport(request.auth, request.params.reportKey, request.query, getRequestMeta(request));
  response.set({ "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" });
  response.send(file.content);
}
