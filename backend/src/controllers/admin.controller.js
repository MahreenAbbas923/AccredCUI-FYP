import { listAuditLogs } from "../services/audit.service.js";
import { listPasswordAccounts, resetUserPassword } from "../services/password-admin.service.js";
import { getPermissionMatrix, updateRolePermissions } from "../services/permission.service.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validatePasswordReset } from "../validators/password-admin.validators.js";
import { validatePermissionCodes } from "../validators/permission.validators.js";

export async function listPasswords(request, response) {
  response.json(await listPasswordAccounts(request.query));
}

export async function resetPassword(request, response) {
  response.json(await resetUserPassword(request.auth, request.params.userId, validatePasswordReset(request.body), getRequestMeta(request)));
}

export async function getPermissions(_request, response) {
  response.json(await getPermissionMatrix());
}

export async function updatePermissions(request, response) {
  const codes = validatePermissionCodes(request.body);
  response.json(await updateRolePermissions(request.auth, request.params.roleCode, codes, getRequestMeta(request)));
}

export async function getAuditLogs(request, response) {
  response.json(await listAuditLogs(request.query));
}
