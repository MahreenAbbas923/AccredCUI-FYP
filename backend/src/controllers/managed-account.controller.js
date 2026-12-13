import { MANAGED_ROLES } from "../config/managed-roles.js";
import * as accountService from "../services/account.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateManagedCreate, validateManagedRemoval, validateManagedUpdate } from "../validators/account.validators.js";

function policyFor(request) {
  return MANAGED_ROLES[request.params.roleKey] ?? {};
}

export async function listManaged(request, response) {
  response.json(await accountService.listManaged(request.auth, request.params.roleKey, request.query));
}

export async function getManagedOptions(request, response) {
  response.json(await accountService.getManagedOptions(request.auth, request.params.roleKey));
}

export async function createManaged(request, response) {
  const input = validateManagedCreate(request.body, policyFor(request));
  response.status(201).json(await accountService.createManaged(request.auth, request.params.roleKey, input, getRequestMeta(request)));
}

export async function updateManaged(request, response) {
  const input = validateManagedUpdate(request.body, policyFor(request));
  response.json(await accountService.updateManaged(request.auth, request.params.roleKey, request.params.assignmentId, input, getRequestMeta(request)));
}

export async function getRemovalImpact(request, response) {
  response.json(await accountService.getRemovalImpact(request.auth, request.params.roleKey, request.params.assignmentId));
}

export async function removeManaged(request, response) {
  const input = validateManagedRemoval(request.body);
  await accountService.removeManaged(request.auth, request.params.roleKey, request.params.assignmentId, input, getRequestMeta(request));
  response.status(204).end();
}
