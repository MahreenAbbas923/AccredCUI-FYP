import { Router } from "express";
import * as managedController from "../controllers/managed-account.controller.js";
import { asyncHandler } from "../utils/async-handler.js";

export const accountRouter = Router();

accountRouter.get("/:roleKey", asyncHandler(managedController.listManaged));
accountRouter.get("/:roleKey/options", asyncHandler(managedController.getManagedOptions));
accountRouter.post("/:roleKey", asyncHandler(managedController.createManaged));
accountRouter.patch("/:roleKey/:assignmentId", asyncHandler(managedController.updateManaged));
accountRouter.get("/:roleKey/:assignmentId/removal-impact", asyncHandler(managedController.getRemovalImpact));
accountRouter.delete("/:roleKey/:assignmentId", asyncHandler(managedController.removeManaged));
