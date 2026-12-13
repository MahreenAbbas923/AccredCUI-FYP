import { createHttpError } from "../utils/http-error.js";

export function validatePermissionCodes(body) {
  const codes = body?.permissionCodes;
  if (!Array.isArray(codes) || codes.some((code) => typeof code !== "string")) {
    throw createHttpError(400, "permissionCodes must be a list of permission codes");
  }
  return [...new Set(codes)];
}
