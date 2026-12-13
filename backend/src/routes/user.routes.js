import { Router } from "express";
import * as userController from "../controllers/user.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const userRouter = Router();

userRouter.get("/dashboard", asyncHandler(userController.getMyDashboard));
userRouter.get("/profile", requirePermission("profile.manage_own"), asyncHandler(userController.getMyProfile));
userRouter.patch("/profile", requirePermission("profile.manage_own"), asyncHandler(userController.updateMyProfile));
userRouter.get("/users", requirePermission("users.view.all", "users.view.faculty", "users.view.department"), asyncHandler(userController.listUsers));
