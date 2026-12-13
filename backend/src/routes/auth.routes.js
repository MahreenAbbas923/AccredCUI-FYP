import { Router } from "express";
import * as authController from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/authenticate.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const authRouter = Router();

authRouter.get("/roles", asyncHandler(authController.listSignInRoles));
authRouter.post("/login", asyncHandler(authController.login));
authRouter.post("/forgot-password", asyncHandler(authController.forgotPassword));

authRouter.use(authenticate);
authRouter.get("/me", asyncHandler(authController.getSession));
authRouter.post("/logout", asyncHandler(authController.logout));
authRouter.post("/switch-role", asyncHandler(authController.switchRole));
authRouter.post("/change-password", asyncHandler(authController.changePassword));
