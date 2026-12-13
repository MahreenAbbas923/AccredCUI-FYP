import * as cacTaskService from "../services/cac-task.service.js";
import { getCacReport } from "../services/cac-report.service.js";
import { listMyTasks, updateMyTaskStatus } from "../services/my-task.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateReopen, validateStatusUpdate, validateTaskCreate, validateTaskUpdate } from "../validators/cac-task.validators.js";

export async function listTasks(request, response) {
  response.json(await cacTaskService.listTasks(request.auth, request.query));
}

export async function getTaskOptions(request, response) {
  response.json(await cacTaskService.getTaskOptions(request.auth));
}

export async function createTask(request, response) {
  response.status(201).json(await cacTaskService.createCacTask(request.auth, validateTaskCreate(request.body), getRequestMeta(request)));
}

export async function getTask(request, response) {
  response.json(await cacTaskService.getTaskDetail(request.auth, request.params.taskId));
}

export async function updateTask(request, response) {
  response.json(await cacTaskService.updateCacTask(request.auth, request.params.taskId, validateTaskUpdate(request.body), getRequestMeta(request)));
}

export async function reopenTask(request, response) {
  response.json(await cacTaskService.reopenCacTask(request.auth, request.params.taskId, validateReopen(request.body), getRequestMeta(request)));
}

export async function remindTask(request, response) {
  response.json(await cacTaskService.remindCacTask(request.auth, request.params.taskId, getRequestMeta(request)));
}

export async function deleteTask(request, response) {
  await cacTaskService.removeCacTask(request.auth, request.params.taskId, getRequestMeta(request));
  response.status(204).end();
}

export async function listOwnTasks(request, response) {
  response.json(await listMyTasks(request.auth, request.query));
}

export async function updateOwnTaskStatus(request, response) {
  response.json(await updateMyTaskStatus(request.auth, request.params.taskId, validateStatusUpdate(request.body), getRequestMeta(request)));
}

export async function getReport(request, response) {
  response.json(await getCacReport(request.auth, request.query));
}
