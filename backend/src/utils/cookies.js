import { env } from "../config/env.js";
import { AUTH_COOKIE_NAME } from "../config/security.js";

const COOKIE_OPTIONS = { httpOnly: true, sameSite: "lax", path: "/" };

export function readCookie(request, name) {
  const header = request.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex > 0 && part.slice(0, separatorIndex).trim() === name) {
      return decodeURIComponent(part.slice(separatorIndex + 1).trim());
    }
  }
  return null;
}

export function setSessionCookie(response, token, { persistent = true } = {}) {
  response.cookie(AUTH_COOKIE_NAME, token, {
    ...COOKIE_OPTIONS,
    secure: env.isProduction,
    ...(persistent ? { maxAge: env.sessionHours * 60 * 60 * 1000 } : {}),
  });
}

export function clearSessionCookie(response) {
  response.clearCookie(AUTH_COOKIE_NAME, { ...COOKIE_OPTIONS, secure: env.isProduction });
}
