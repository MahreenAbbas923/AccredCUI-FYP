export function getRequestMeta(request) {
  return {
    ipAddress: request.ip?.slice(0, 45) ?? null,
    userAgent: request.get("user-agent")?.slice(0, 255) ?? null,
  };
}
