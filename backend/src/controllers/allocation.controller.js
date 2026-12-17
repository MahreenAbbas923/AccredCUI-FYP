import * as allocationService from "../services/allocation.service.js";
import { assignFocalPerson, listFocalAssignments, removeFocalAssignment } from "../services/focal-assignment.service.js";
import { listMyCourses } from "../services/my-course.service.js";
import { createSections, deleteSection } from "../services/section.service.js";
import { createSemester, listAllSemesters, makeCurrentSemester, updateSemester } from "../services/semester.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateAllocation, validateCourseAllocationTarget, validateFocalAssignment, validateSectionCreate, validateSemester } from "../validators/allocation.validators.js";

export async function getSemesters(_request, response) {
  response.json(await listAllSemesters());
}

export async function postSemester(request, response) {
  response.status(201).json(await createSemester(request.auth, validateSemester(request.body), getRequestMeta(request)));
}

export async function patchSemester(request, response) {
  response.json(await updateSemester(request.auth, request.params.semesterId, validateSemester(request.body, { partial: true }), getRequestMeta(request)));
}

export async function postCurrentSemester(request, response) {
  response.json(await makeCurrentSemester(request.auth, request.params.semesterId, getRequestMeta(request)));
}

export async function getAllocations(request, response) {
  response.json(await allocationService.listAllocations(request.auth, request.query));
}

export async function postSections(request, response) {
  response.status(201).json(await createSections(request.auth, validateSectionCreate(request.body), getRequestMeta(request)));
}

export async function removeSection(request, response) {
  await deleteSection(request.auth, request.params.sectionId, getRequestMeta(request));
  response.status(204).end();
}

export async function getCandidates(request, response) {
  response.json(await allocationService.getAllocationCandidates(request.auth, request.params.sectionId));
}

export async function putAllocation(request, response) {
  response.json(await allocationService.allocateSection(request.auth, request.params.sectionId, validateAllocation(request.body), getRequestMeta(request)));
}

export async function deleteAllocation(request, response) {
  await allocationService.removeAllocation(request.auth, request.params.sectionId, getRequestMeta(request));
  response.status(204).end();
}

export async function getHistory(request, response) {
  response.json(await allocationService.getSectionHistory(request.auth, request.params.sectionId));
}

export async function getFocalAssignments(request, response) {
  response.json(await listFocalAssignments(request.auth, request.query));
}

export async function putFocalAssignment(request, response) {
  await assignFocalPerson(request.auth, validateFocalAssignment(request.body), getRequestMeta(request));
  response.status(204).end();
}

export async function deleteFocalAssignment(request, response) {
  await removeFocalAssignment(request.auth, { courseId: request.params.courseId, semesterId: request.params.semesterId }, getRequestMeta(request));
  response.status(204).end();
}

export async function getMyCourses(request, response) {
  response.json(await listMyCourses(request.auth, request.query));
}

export async function getAllocationCourses(request, response) {
  response.json(await allocationService.listAllocationCourses(request.auth, request.query));
}

export async function getCourseCandidates(request, response) {
  response.json(await allocationService.getCourseCandidates(request.auth, validateCourseAllocationTarget(request.query)));
}

export async function putCourseAllocation(request, response) {
  const target = validateCourseAllocationTarget(request.body);
  response.json(await allocationService.allocateCourse(request.auth, { ...target, ...validateAllocation(request.body) }, getRequestMeta(request)));
}

export async function getCourseOptions(request, response) {
  response.json(await allocationService.listAllocationCourseOptions(request.auth, request.query));
}
