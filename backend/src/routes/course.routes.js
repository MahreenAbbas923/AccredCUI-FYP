import { Router } from "express";
import * as courseController from "../controllers/course.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const courseRouter = Router();

courseRouter.get("/", requirePermission("courses.view", "courses.manage"), asyncHandler(courseController.getCourses));
courseRouter.post("/", requirePermission("courses.manage"), asyncHandler(courseController.createCourse));
courseRouter.patch("/:courseId", requirePermission("courses.manage"), asyncHandler(courseController.updateCourse));
courseRouter.delete("/:courseId", requirePermission("courses.manage"), asyncHandler(courseController.deleteCourse));
