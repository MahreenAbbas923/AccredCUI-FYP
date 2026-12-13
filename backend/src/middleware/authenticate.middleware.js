import { AUTH_COOKIE_NAME } from "../config/security.js";
import { loadAuthContext } from "../services/auth.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { clearSessionCookie, readCookie } from "../utils/cookies.js";
import { createHttpError } from "../utils/http-error.js";
import { verifySessionToken } from "../utils/token.js";

export const authenticate = asyncHandler(async (request, response, next) => {
  const payload = verifySessionToken(readCookie(request, AUTH_COOKIE_NAME) ?? "");
  const auth = payload ? await loadAuthContext({ userId: payload.sub, roleCode: payload.role, tokenVersion: payload.ver }) : null;

  if (!auth) {
    clearSessionCookie(response);
    throw createHttpError(401, "Your session has ended. Please sign in again.");
  }

  request.auth = auth;
  next();
});

export function requirePasswordChanged(request, _response, next) {
  if (request.auth.user.mustChangePassword) {
    next(createHttpError(403, "You must change your temporary password first", { code: "PASSWORD_CHANGE_REQUIRED" }));
    return;
  }
  next();
}
