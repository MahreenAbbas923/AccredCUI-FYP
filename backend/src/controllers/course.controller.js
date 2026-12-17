import { createDepartmentCourse, deleteDepartmentCourse, listCourses, updateDepartmentCourse } from "../services/course.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateCourseCreate, validateCourseUpdate } from "../validators/course.validators.js";

export async function getCourses(request, response) {
  response.json(await listCourses(request.auth, request.query));
}

export async function createCourse(request, response) {
  response.status(201).json(await createDepartmentCourse(request.auth, validateCourseCreate(request.body), getRequestMeta(request)));
}

export async function updateCourse(request, response) {
  response.json(await updateDepartmentCourse(request.auth, request.params.courseId, validateCourseUpdate(request.body), getRequestMeta(request)));
}

export async function deleteCourse(request, response) {
  await deleteDepartmentCourse(request.auth, request.params.courseId, getRequestMeta(request));
  response.status(204).end();
}
