"use client";

import { useCallback, useEffect, useState } from "react";

const SESSION_PATHS = ["/auth/login", "/auth/me", "/auth/roles", "/auth/forgot-password"];
const sessionHandlers = { onUnauthorized: null, onPasswordChangeRequired: null };
const inflightRequests = new Map();
const responseCache = new Map();
const prefetchedRequests = new Map();
const RESPONSE_CACHE_LIMIT = 60;
const PREFETCH_REUSE_MS = 10000;

function rememberResponse(path, data) {
  responseCache.delete(path);
  responseCache.set(path, data);
  if (responseCache.size > RESPONSE_CACHE_LIMIT) responseCache.delete(responseCache.keys().next().value);
}

function takePrefetched(path) {
  const entry = prefetchedRequests.get(path);
  prefetchedRequests.delete(path);
  return entry && Date.now() - entry.startedAt < PREFETCH_REUSE_MS ? entry.request : null;
}

export function clearApiCache() {
  responseCache.clear();
  prefetchedRequests.clear();
}

export function prefetchApi(path) {
  if (responseCache.has(path) || prefetchedRequests.has(path)) return;
  const request = apiRequest(path).then((data) => {
    rememberResponse(path, data);
    return data;
  });
  request.catch(() => prefetchedRequests.delete(path));
  prefetchedRequests.set(path, { request, startedAt: Date.now() });
}

export function registerSessionHandlers(handlers) {
  Object.assign(sessionHandlers, handlers);
}

export async function apiRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return readResponse(path, response);
}

export async function apiUpload(path, file, params = {}) {
  const response = await fetch(`/api${path}${toQueryString(params)}`, {
    method: "PUT",
    credentials: "same-origin",
    headers: file ? { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) } : undefined,
    body: file ?? undefined,
  });
  return readResponse(path, response);
}

async function readResponse(path, response) {
  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => ({}));
  if (response.ok) {
    return data;
  }

  if (response.status === 401 && !SESSION_PATHS.includes(path)) {
    sessionHandlers.onUnauthorized?.();
  }
  if (data.error?.code === "PASSWORD_CHANGE_REQUIRED") {
    sessionHandlers.onPasswordChangeRequired?.();
  }

  const error = new Error(data.error?.message ?? "Something went wrong. Please try again.");
  error.status = response.status;
  error.fields = data.error?.fields ?? {};
  error.code = data.error?.code ?? null;
  error.retryAfterSeconds = data.error?.retryAfterSeconds ?? null;
  error.problems = data.error?.problems ?? [];
  throw error;
}

export async function apiDownload(path) {
  const response = await fetch(`/api${path}`, { credentials: "same-origin" });
  if (!response.ok) return readResponse(path, response);
  const blob = await response.blob();
  const fileName = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "report";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}

export function requestOnce(key, path) {
  if (!inflightRequests.has(key)) {
    const request = takePrefetched(path) ?? apiRequest(path);
    inflightRequests.set(
      key,
      request
        .then((data) => {
          rememberResponse(path, data);
          return data;
        })
        .finally(() => inflightRequests.delete(key)),
    );
  }
  return inflightRequests.get(key);
}

export function toQueryString(params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ""));
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function useApiData(path) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });
  const requestKey = path ? `${path}#${version}` : null;

  useEffect(() => {
    if (!path) return undefined;
    let active = true;
    requestOnce(requestKey, path).then(
      (data) => active && setResult({ key: requestKey, data, error: null }),
      (error) => active && setResult((previous) => ({ key: requestKey, data: previous.data, error })),
    );
    return () => {
      active = false;
    };
  }, [path, requestKey]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const fresh = result.key === requestKey;
  const loading = Boolean(requestKey) && !fresh;
  const data = fresh ? result.data : ((path && responseCache.get(path)) ?? result.data);

  return { data, error: loading ? null : result.error, loading, reload };
}
