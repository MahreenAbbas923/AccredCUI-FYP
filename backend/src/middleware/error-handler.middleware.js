import { Prisma } from "@prisma/client";
import { env } from "../config/env.js";

function isTooLargeError(error) {
  return error?.type === "entity.too.large";
}

function isMalformedJsonError(error) {
  return error instanceof SyntaxError && error.type === "entity.parse.failed";
}

function translateDatabaseError(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return { statusCode: 409, message: "A record with these details already exists" };
    if (error.code === "P2025") return { statusCode: 404, message: "Record not found" };
  }
  const ruleViolation = /Role assignment rejected: ([^"\n]+)/.exec(error?.message ?? "");
  if (ruleViolation) {
    return { statusCode: 409, message: `This role cannot be assigned: ${ruleViolation[1]}` };
  }
  return null;
}

export function errorHandler(error, request, response, _next) {
  if (isTooLargeError(error)) {
    response.status(413).json({ error: { message: request.is("application/json") ? "The request is too large" : "Files can be at most 10 MB" } });
    return;
  }

  if (isMalformedJsonError(error)) {
    response.status(400).json({ error: { message: "Malformed JSON request body" } });
    return;
  }

  if (Number.isInteger(error?.statusCode) && (error.statusCode < 500 || error.expose === true)) {
    response.status(error.statusCode).json({ error: { message: error.message, ...(error.details ?? {}) } });
    return;
  }

  const databaseError = translateDatabaseError(error);
  if (databaseError) {
    response.status(databaseError.statusCode).json({ error: { message: databaseError.message } });
    return;
  }

  console.error(error);
  const message = env.isProduction ? "Internal server error" : error?.message ?? "Internal server error";
  response.status(500).json({ error: { message } });
}
