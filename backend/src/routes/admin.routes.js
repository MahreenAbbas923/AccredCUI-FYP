import { Router } from "express";
import * as adminController from "../controllers/admin.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const adminRouter = Router();

adminRouter.get("/passwords", requirePermission("passwords.manage"), asyncHandler(adminController.listPasswords));
adminRouter.post("/passwords/:userId/reset", requirePermission("passwords.manage"), asyncHandler(adminController.resetPassword));
adminRouter.get("/permissions", requirePermission("permissions.manage"), asyncHandler(adminController.getPermissions));
adminRouter.put("/permissions/:roleCode", requirePermission("permissions.manage"), asyncHandler(adminController.updatePermissions));
adminRouter.get("/audit-logs", requirePermission("audit_logs.view"), asyncHandler(adminController.getAuditLogs));
