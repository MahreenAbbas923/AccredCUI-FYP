export function createHttpError(statusCode, message, details) {
  return Object.assign(new Error(message), { statusCode, details });
}
