import express, { Router } from "express";
import * as controller from "../controllers/folder.controller.js";
import { MAX_FILE_BYTES } from "../config/folder.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const folderRouter = Router();

const rawUpload = express.raw({ type: () => true, limit: MAX_FILE_BYTES });
const canOpenFolders = requirePermission("folders.manage_own", "folders.monitor", "folders.view_assigned");
const canManageOwn = requirePermission("folders.manage_own");
const slot = "/folders/:folderId/assessments/:assessmentType/:sequenceNumber";

folderRouter.get("/folders/mine", canManageOwn, asyncHandler(controller.getMyFolders));
folderRouter.get("/folders/monitoring", requirePermission("folders.monitor"), asyncHandler(controller.getMonitoredFolders));
folderRouter.get("/folders/assigned", requirePermission("folders.view_assigned"), asyncHandler(controller.getAssignedFolders));
folderRouter.post("/folders", canManageOwn, asyncHandler(controller.postFolder));
folderRouter.get("/folders/:folderId", canOpenFolders, asyncHandler(controller.getFolder));
folderRouter.post("/folders/:folderId/submit", canManageOwn, asyncHandler(controller.postSubmit));
folderRouter.post("/folders/:folderId/evidence-requests", requirePermission("folders.request_evidence"), asyncHandler(controller.postEvidenceRequest));

folderRouter.put("/folders/:folderId/documents/:documentType", canManageOwn, rawUpload, asyncHandler(controller.putDocument));
folderRouter.delete("/folders/:folderId/documents/:documentType", canManageOwn, asyncHandler(controller.deleteDocument));
folderRouter.put(slot, canManageOwn, rawUpload, asyncHandler(controller.putAssessment));
folderRouter.delete(slot, canManageOwn, asyncHandler(controller.deleteAssessment));
folderRouter.put(`${slot}/samples/:level`, canManageOwn, rawUpload, asyncHandler(controller.putSample));
folderRouter.delete(`${slot}/samples/:level`, canManageOwn, asyncHandler(controller.deleteSample));

folderRouter.get("/files/:fileId/url", canOpenFolders, asyncHandler(controller.getFileUrl));
