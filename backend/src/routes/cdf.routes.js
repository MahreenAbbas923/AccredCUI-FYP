// CLO/CDF preparation inside CAC tasks, mounted under /api/cac. Uses the existing CAC permissions:
// cac_tasks.update_own (assigned CAC member prepares), cac_tasks.manage (CAC Head reviews), cac_tasks.view (University Admin views).
// The service additionally checks task ownership, task type and department scope on every request.
import { Router } from "express";
import * as controller from "../controllers/cdf.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const cdfRouter = Router();

const canView = requirePermission("cac_tasks.view_own", "cac_tasks.view", "cac_tasks.manage");
const canPrepare = requirePermission("cac_tasks.update_own");
const canReview = requirePermission("cac_tasks.manage");
const UUID = "[0-9a-fA-F-]{36}";
const TASK = `/tasks/:taskId(${UUID})/cdf`;
const DOCUMENT = `/cdf/:documentId(${UUID})`;

cdfRouter.get(TASK, canView, asyncHandler(controller.getTaskWorkspace));
cdfRouter.post(`${TASK}/generate`, canPrepare, asyncHandler(controller.generateForTask));
cdfRouter.post(`${TASK}/manual`, canPrepare, asyncHandler(controller.createManualForTask));
cdfRouter.post(`${TASK}/topics`, canPrepare, asyncHandler(controller.previewTopicsForTask));

cdfRouter.get(DOCUMENT, canView, asyncHandler(controller.getDocument));
cdfRouter.get(`${DOCUMENT}/versions/:versionId(${UUID})`, canView, asyncHandler(controller.getVersion));
cdfRouter.get(`${DOCUMENT}/export`, canView, asyncHandler(controller.exportDocument));
cdfRouter.put(`${DOCUMENT}/content`, canPrepare, asyncHandler(controller.updateContent));
cdfRouter.post(`${DOCUMENT}/validate`, canPrepare, asyncHandler(controller.validate));
cdfRouter.post(`${DOCUMENT}/refine`, canPrepare, asyncHandler(controller.refine));
cdfRouter.post(`${DOCUMENT}/submit`, canPrepare, asyncHandler(controller.submit));
cdfRouter.post(`${DOCUMENT}/revisions`, canPrepare, asyncHandler(controller.startRevision));
cdfRouter.post(`${DOCUMENT}/return`, canReview, asyncHandler(controller.returnForCorrection));
cdfRouter.post(`${DOCUMENT}/approve`, canReview, asyncHandler(controller.approve));
cdfRouter.post(`${DOCUMENT}/comments`, requirePermission("cac_tasks.update_own", "cac_tasks.manage"), asyncHandler(controller.comment));
