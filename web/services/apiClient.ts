import { env } from "@/utils/env";
import type { ApiErrorBody, ApiSuccessBody, PaginationMeta } from "@/types/api";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// This module deliberately has no React dependency, so it can be used from
// server components, route handlers, or plain functions. AuthProvider
// wires itself in via configureApiClient() on mount instead of this file
// importing AuthProvider — otherwise we'd have a circular dependency
// (AuthProvider needs apiClient to make auth calls; apiClient would need
// AuthProvider to get the current token).
interface AuthHooks {
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
  onSessionExpired: () => void;
  waitForAuthReady: () => Promise<void>;
}

let authHooks: AuthHooks | null = null;

// If several protected requests fail with 401 at the same time, they must
// share one refresh request instead of each starting its own refresh.
let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!authHooks) return null;

  if (!refreshInFlight) {
    refreshInFlight = authHooks.refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

export function configureApiClient(hooks: AuthHooks) {
  authHooks = hooks;
}

interface RequestOptions extends RequestInit {
  // Internal-only: prevents an infinite refresh loop if a retried request
  // somehow 401s again right after a successful refresh.
  skipAuthRetry?: boolean;
}

// Shared core: does the fetch, handles the silent-refresh-and-retry-once
// dance on a 401, and returns the full parsed envelope. Both `request`
// (unwraps to just `.data`, the common case) and `requestWithMeta` (keeps
// `.meta` too, for paginated list endpoints) build on this rather than
// each reimplementing the fetch/retry logic.
async function requestEnvelope<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiSuccessBody<T>> {
  // Protected page polling can start on mount before AuthProvider's initial
  // refresh has restored its in-memory token. Wait for that one-time check so
  // the first request doesn't race ahead as an anonymous request.
  const isAuthEndpoint = path.startsWith("/api/auth/");
  const pathOnly = path.split("?", 1)[0];
  const isPublicLookup = options.method === "GET" && (
    pathOnly === "/api/tankers" ||
    pathOnly === "/api/tankers/marketplace-options" ||
    pathOnly === "/api/tankers/capacities" ||
    pathOnly === "/api/tankers/water-types" ||
    pathOnly === "/api/tankers/pricing/quote"
  );
  if (!isAuthEndpoint && !isPublicLookup && authHooks) await authHooks.waitForAuthReady();
  const token = authHooks?.getAccessToken() ?? null;
  const isFormData = options.body instanceof FormData;

  const response = await fetch(`${env.apiUrl}${path}`, {
    ...options,
    cache: "no-store",
    // Always included: this is what lets the browser send the httpOnly
    // refresh-token cookie to /api/auth/refresh. Harmless on requests that
    // don't need it.
    credentials: "include",
    headers: {
      // FormData must NOT get an explicit Content-Type — the browser sets
      // "multipart/form-data; boundary=..." itself, and setting it
      // manually breaks the boundary and the backend's multer parser.
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  // Auth endpoints must never trigger the automatic refresh flow. In
  // particular, /api/auth/refresh itself can legitimately return 401 when
  // there is no refresh cookie. Sending that same request back through the
  // refresh flow would create an infinite 401 -> refresh -> 401 loop and
  // eventually trip the global rate limiter.
  if (response.status === 401 && !isAuthEndpoint && !options.skipAuthRetry && authHooks) {
    const newToken = await refreshAccessTokenOnce();
    if (newToken) {
      return requestEnvelope<T>(path, { ...options, skipAuthRetry: true });
    }
    authHooks.onSessionExpired();
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (body as ApiErrorBody | null)?.message ?? "Something went wrong. Please try again.";
    throw new ApiError(message, response.status);
  }

  return body as ApiSuccessBody<T>;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const envelope = await requestEnvelope<T>(path, options);
  return envelope.data;
}

async function requestWithMeta<T>(
  path: string,
  options: RequestOptions = {}
): Promise<{ data: T; meta: PaginationMeta }> {
  const envelope = await requestEnvelope<T>(path, options);
  return {
    data: envelope.data,
    // Falls back to a single-page shape if a given endpoint ever omits
    // meta, rather than letting callers deal with `undefined`.
    meta: envelope.meta ?? { page: 1, limit: 20, totalCount: 0, totalPages: 1 },
  };
}

async function requestWithCounts<T, C = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<{ data: T; meta: PaginationMeta; counts: C }> {
  const envelope = await requestEnvelope<T>(path, options);
  return {
    data: envelope.data,
    meta: envelope.meta ?? { page: 1, limit: 20, totalCount: 0, totalPages: 1 },
    counts: envelope.counts as C,
  };
}

export const apiClient = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  getWithMeta: <T>(path: string) => requestWithMeta<T>(path, { method: "GET" }),
  getWithCounts: <T, C = unknown>(path: string) => requestWithCounts<T, C>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  // Multipart file upload — used by tanker photo upload (backend Step 7's
  // multer field name is "photos").
  upload: <T>(path: string, formData: FormData) => request<T>(path, { method: "POST", body: formData }),
};
