import * as fileService from "../services/folder-file.service.js";
import { listAssignedFolders, listMonitoredFolders, requestEvidence } from "../services/folder-monitor.service.js";
import { createFolder, getFolderDetail, listMyFolders, submitFolder } from "../services/folder.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateEvidenceRequest, validateFolderCreate } from "../validators/folder.validators.js";

function readUpload(request) {
  if (!Buffer.isBuffer(request.body)) return null;
  const header = request.get("x-file-name");
  let fileName = "file";
  try {
    fileName = header ? decodeURIComponent(header) : fileName;
  } catch {
    fileName = "file";
  }
  return { buffer: request.body, fileName };
}

function slotParams(request) {
  return [request.params.assessmentType, Number.parseInt(request.params.sequenceNumber, 10)];
}

export async function getMyFolders(request, response) {
  response.json(await listMyFolders(request.auth, request.query));
}

export async function postFolder(request, response) {
  response.status(201).json(await createFolder(request.auth, validateFolderCreate(request.body).sectionId, getRequestMeta(request)));
}

export async function getFolder(request, response) {
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function postSubmit(request, response) {
  response.json(await submitFolder(request.auth, request.params.folderId, getRequestMeta(request)));
}

export async function putDocument(request, response) {
  await fileService.saveDocument(request.auth, request.params.folderId, request.params.documentType, readUpload(request), getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function deleteDocument(request, response) {
  await fileService.deleteDocument(request.auth, request.params.folderId, request.params.documentType, getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function putAssessment(request, response) {
  await fileService.saveAssessment(request.auth, request.params.folderId, ...slotParams(request), readUpload(request), request.query, getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function deleteAssessment(request, response) {
  await fileService.deleteAssessment(request.auth, request.params.folderId, ...slotParams(request), getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function putSample(request, response) {
  await fileService.saveSample(request.auth, request.params.folderId, ...slotParams(request), request.params.level, readUpload(request), request.query, getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function deleteSample(request, response) {
  await fileService.deleteSample(request.auth, request.params.folderId, ...slotParams(request), request.params.level, getRequestMeta(request));
  response.json(await getFolderDetail(request.auth, request.params.folderId));
}

export async function getFileUrl(request, response) {
  response.json(await fileService.getFileUrl(request.auth, request.params.fileId, request.query.disposition));
}

export async function getMonitoredFolders(request, response) {
  response.json(await listMonitoredFolders(request.auth, request.query));
}

export async function getAssignedFolders(request, response) {
  response.json(await listAssignedFolders(request.auth, request.query));
}

export async function postEvidenceRequest(request, response) {
  response.status(201).json(await requestEvidence(request.auth, request.params.folderId, validateEvidenceRequest(request.body), getRequestMeta(request)));
}
