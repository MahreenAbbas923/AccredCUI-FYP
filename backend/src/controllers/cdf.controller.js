import * as cdfService from "../services/cdf.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateApproval, validateComment, validateContentUpdate, validateGenerateRequest, validateManualCreate, validateRefine, validateTopicPreview } from "../validators/cdf.validators.js";

export async function getTaskWorkspace(request, response) {
  response.json(await cdfService.getTaskWorkspace(request.auth, request.params.taskId));
}

export async function generateForTask(request, response) {
  response.status(201).json(await cdfService.generateForTask(request.auth, request.params.taskId, validateGenerateRequest(request.body), getRequestMeta(request)));
}

export async function createManualForTask(request, response) {
  response.status(201).json(await cdfService.createManualForTask(request.auth, request.params.taskId, validateManualCreate(request.body), getRequestMeta(request)));
}

export async function previewTopicsForTask(request, response) {
  response.json(await cdfService.previewTopicsForTask(request.auth, request.params.taskId, validateTopicPreview(request.body)));
}

export async function getDocument(request, response) {
  response.json(await cdfService.getCdfDocument(request.auth, request.params.documentId));
}

export async function getVersion(request, response) {
  response.json(await cdfService.getCdfVersion(request.auth, request.params.documentId, request.params.versionId));
}

export async function updateContent(request, response) {
  response.json(await cdfService.updateCdfContent(request.auth, request.params.documentId, validateContentUpdate(request.body), getRequestMeta(request)));
}

export async function validate(request, response) {
  response.json(await cdfService.validateCdf(request.auth, request.params.documentId, getRequestMeta(request)));
}

export async function refine(request, response) {
  response.json(await cdfService.refineCdf(request.auth, request.params.documentId, validateRefine(request.body), getRequestMeta(request)));
}

export async function submit(request, response) {
  response.json(await cdfService.submitCdf(request.auth, request.params.documentId, validateComment(request.body, { required: false }), getRequestMeta(request)));
}

export async function returnForCorrection(request, response) {
  response.json(await cdfService.returnCdf(request.auth, request.params.documentId, validateComment(request.body), getRequestMeta(request)));
}

export async function approve(request, response) {
  response.json(await cdfService.approveCdf(request.auth, request.params.documentId, validateApproval(request.body), getRequestMeta(request)));
}

export async function comment(request, response) {
  response.json(await cdfService.commentOnCdf(request.auth, request.params.documentId, validateComment(request.body), getRequestMeta(request)));
}

export async function startRevision(request, response) {
  response.status(201).json(await cdfService.startCdfRevision(request.auth, request.params.documentId, getRequestMeta(request)));
}

export async function exportDocument(request, response) {
  const file = await cdfService.exportCdf(request.auth, request.params.documentId, request.query, getRequestMeta(request));
  response.set({ "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" });
  response.send(file.content);
}
