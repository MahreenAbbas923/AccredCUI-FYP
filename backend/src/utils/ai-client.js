import { createHttpError as baseHttpError } from "./http-error.js";

// AI errors with a 5xx status (503 Gemini unavailable, 504 timeout) carry safe, user-facing messages, so they are exposed.
function createHttpError(statusCode, message, details) {
  return Object.assign(baseHttpError(statusCode, message, details), { expose: true });
}

// Status codes of the AI service that are passed on to the user with the service's own (already safe) message.
const PASS_THROUGH = new Set([400, 404, 409, 422, 429, 502, 503, 504]);

function unavailable(message, code = "AI_SERVICE_UNAVAILABLE") {
  return createHttpError(503, message, { code });
}

// Creates a small client for the internal AI service. The service key is sent only in a header and never logged or returned.
export function createAiClient({ config, fetchImpl = (...args) => globalThis.fetch(...args) }) {
  async function request(path, { method = "GET", body, timeoutMs } = {}) {
    if (!config) {
      throw unavailable("The AI service is not configured. Ask the administrator to set AI_SERVICE_URL and AI_SERVICE_KEY.", "AI_SERVICE_NOT_CONFIGURED");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs ?? config.timeoutMs);
    let response;
    try {
      response = await fetchImpl(`${config.url}${path}`, {
        method,
        headers: { "X-Internal-Key": config.key, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        throw createHttpError(504, "The AI service did not respond in time. Try again later.", { code: "AI_SERVICE_TIMEOUT" });
      }
      throw unavailable("The AI service is not running or cannot be reached.");
    } finally {
      clearTimeout(timer);
    }

    const data = await response.json().catch(() => null);
    if (response.ok) {
      return data;
    }
    const remote = data?.error ?? {};
    if (response.status === 401) {
      throw createHttpError(502, "The backend could not authenticate with the AI service. Check AI_SERVICE_KEY on both sides.", { code: "AI_SERVICE_AUTH" });
    }
    if (PASS_THROUGH.has(response.status)) {
      const details = { code: remote.code ?? "AI_SERVICE_ERROR" };
      if (remote.retry_after_seconds) details.retryAfterSeconds = remote.retry_after_seconds;
      if (remote.fields) details.fields = remote.fields;
      throw createHttpError(response.status, remote.message ?? "The AI service rejected the request.", details);
    }
    throw createHttpError(502, "The AI service failed to process the request.", { code: remote.code ?? "AI_SERVICE_ERROR" });
  }

  return {
    configured: Boolean(config),
    request,
    ready: () => request("/ready", { timeoutMs: 5000 }),
    listCdfs: (params) => request(`/cdfs${toQuery(params)}`, { timeoutMs: 15000 }),
    getCdf: (documentId) => request(`/cdfs/${encodeURIComponent(documentId)}`, { timeoutMs: 15000 }),
    findCdf: (params) => request(`/cdfs/lookup${toQuery(params)}`, { timeoutMs: 15000 }),
    topics: (body) => request("/topics", { method: "POST", body }),
    generate: (body) => request("/generate", { method: "POST", body }),
    validate: (body) => request("/validate", { method: "POST", body }),
    refine: (body) => request("/refine", { method: "POST", body }),
  };
}

function toQuery(params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ""));
  const text = query.toString();
  return text ? `?${text}` : "";
}
