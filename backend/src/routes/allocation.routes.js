import { Router } from "express";
import * as controller from "../controllers/allocation.controller.js";
import { requirePermission } from "../middleware/authorize.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

export const allocationRouter = Router();

const canManageSemesters = requirePermission("organization.manage");
const canViewAllocations = requirePermission("allocations.manage", "allocations.view", "courses.manage", "courses.view");
const canAllocate = requirePermission("allocations.manage");

allocationRouter.get("/semesters", canManageSemesters, asyncHandler(controller.getSemesters));
allocationRouter.post("/semesters", canManageSemesters, asyncHandler(controller.postSemester));
allocationRouter.patch("/semesters/:semesterId", canManageSemesters, asyncHandler(controller.patchSemester));
allocationRouter.post("/semesters/:semesterId/current", canManageSemesters, asyncHandler(controller.postCurrentSemester));

allocationRouter.get("/allocations", canViewAllocations, asyncHandler(controller.getAllocations));
allocationRouter.get("/allocations/courses", canViewAllocations, asyncHandler(controller.getAllocationCourses));
allocationRouter.get("/allocations/courses/options", canAllocate, asyncHandler(controller.getCourseOptions));
allocationRouter.get("/allocations/courses/candidates", canAllocate, asyncHandler(controller.getCourseCandidates));
allocationRouter.put("/allocations/courses/allocation", canAllocate, asyncHandler(controller.putCourseAllocation));
allocationRouter.post("/sections", requirePermission("courses.manage"), asyncHandler(controller.postSections));
allocationRouter.delete("/sections/:sectionId", requirePermission("courses.manage"), asyncHandler(controller.removeSection));
allocationRouter.get("/sections/:sectionId/candidates", canAllocate, asyncHandler(controller.getCandidates));
allocationRouter.put("/sections/:sectionId/allocation", canAllocate, asyncHandler(controller.putAllocation));
allocationRouter.delete("/sections/:sectionId/allocation", canAllocate, asyncHandler(controller.deleteAllocation));
allocationRouter.get("/sections/:sectionId/history", canViewAllocations, asyncHandler(controller.getHistory));

allocationRouter.get("/focal-assignments", requirePermission("roles.focal_person.manage", "allocations.view"), asyncHandler(controller.getFocalAssignments));
allocationRouter.put("/focal-assignments", requirePermission("roles.focal_person.manage"), asyncHandler(controller.putFocalAssignment));
allocationRouter.delete("/focal-assignments/:courseId/:semesterId", requirePermission("roles.focal_person.manage"), asyncHandler(controller.deleteFocalAssignment));

allocationRouter.get("/my-courses", requirePermission("allocations.view_own"), asyncHandler(controller.getMyCourses));
