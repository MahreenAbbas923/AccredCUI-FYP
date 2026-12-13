import { createHttpError } from "../utils/http-error.js";

export function requirePermission(...permissionCodes) {
  return (request, _response, next) => {
    if (permissionCodes.some((code) => request.auth.permissions.has(code))) {
      next();
      return;
    }
    next(createHttpError(403, "You do not have permission to perform this action"));
  };
}
