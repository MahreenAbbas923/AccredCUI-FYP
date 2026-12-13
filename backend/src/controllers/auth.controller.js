import * as authService from "../services/auth.service.js";
import { clearSessionCookie, setSessionCookie } from "../utils/cookies.js";
import { getRequestMeta } from "../utils/request-meta.js";
import { validateForgotPassword, validateLogin, validatePasswordChange, validateRoleSwitch } from "../validators/auth.validators.js";

export async function listSignInRoles(_request, response) {
  response.json({ roles: await authService.listSignInRoles() });
}

export async function login(request, response) {
  const credentials = validateLogin(request.body);
  const { token, mustChangePassword } = await authService.login(credentials, getRequestMeta(request));
  setSessionCookie(response, token, { persistent: credentials.rememberMe });
  response.json({ mustChangePassword });
}

export async function logout(request, response) {
  await authService.logout(request.auth, getRequestMeta(request));
  clearSessionCookie(response);
  response.status(204).end();
}

export async function getSession(request, response) {
  response.json(await authService.getSession(request.auth));
}

export async function switchRole(request, response) {
  const { roleCode } = validateRoleSwitch(request.body);
  setSessionCookie(response, await authService.switchRole(request.auth, roleCode, getRequestMeta(request)));
  response.status(204).end();
}

export async function changePassword(request, response) {
  const input = validatePasswordChange(request.body, { requireCurrentPassword: !request.auth.user.mustChangePassword });
  await authService.changePassword(request.auth, input, getRequestMeta(request));
  clearSessionCookie(response);
  response.status(204).end();
}

export async function forgotPassword(request, response) {
  await authService.requestPasswordReset(validateForgotPassword(request.body), getRequestMeta(request));
  response.json({ message: "If the email belongs to an active account, the University Admin has been notified to reset your password." });
}
