import { Router } from "express";
import * as cacController from "../controllers/cac.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const cacRouter = Router();

const canManage = requirePermission("cac_tasks.manage");

cacRouter.get("/tasks", requirePermission("cac_tasks.view", "cac_tasks.manage"), asyncHandler(cacController.listTasks));
cacRouter.get("/tasks/options", canManage, asyncHandler(cacController.getTaskOptions));
cacRouter.post("/tasks", canManage, asyncHandler(cacController.createTask));
cacRouter.get("/tasks/:taskId", requirePermission("cac_tasks.view", "cac_tasks.manage", "cac_tasks.view_own"), asyncHandler(cacController.getTask));
cacRouter.patch("/tasks/:taskId", canManage, asyncHandler(cacController.updateTask));
cacRouter.post("/tasks/:taskId/reopen", canManage, asyncHandler(cacController.reopenTask));
cacRouter.post("/tasks/:taskId/remind", canManage, asyncHandler(cacController.remindTask));
cacRouter.delete("/tasks/:taskId", canManage, asyncHandler(cacController.deleteTask));

cacRouter.get("/my-tasks", requirePermission("cac_tasks.view_own"), asyncHandler(cacController.listOwnTasks));
cacRouter.patch("/my-tasks/:taskId/status", requirePermission("cac_tasks.update_own"), asyncHandler(cacController.updateOwnTaskStatus));

cacRouter.get("/reports", requirePermission("cac_reports.view"), asyncHandler(cacController.getReport));
