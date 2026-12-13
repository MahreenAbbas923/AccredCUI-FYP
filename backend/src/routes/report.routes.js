import { Router } from "express";
import * as controller from "../controllers/report.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const reportRouter = Router();

reportRouter.use(requirePermission("reports.view"));
reportRouter.get("/catalog", asyncHandler(controller.getCatalog));
reportRouter.get("/:reportKey", asyncHandler(controller.getOne));
reportRouter.get("/:reportKey/export", asyncHandler(controller.getExport));
