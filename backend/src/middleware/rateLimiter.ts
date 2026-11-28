import type { Request } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { verifyAccessToken } from "../utils/jwt";

// Rate-limit key: the authenticated user when a valid access token is
// present, otherwise the client IP.
//
// Why not IP alone: with Docker Desktop port publishing (and behind most
// reverse proxies without `trust proxy`), every browser reaches the API from
// the SAME source IP. An IP-keyed limit then becomes one platform-wide
// bucket, and a few customers/suppliers polling request/order status trip
// 429 for everyone. Keying by user keeps each person's budget separate
// while anonymous traffic is still limited per IP.
function rateLimitKey(req: Request): string {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      const { userId } = verifyAccessToken(header.slice("Bearer ".length).trim());
      return `user:${userId}`;
    } catch {
      // Invalid/expired token: fall through to IP; the route will 401 anyway.
    }
  }
  return `ip:${req.ip ?? "unknown"}`;
}

// Applied globally in application.ts. RATE_LIMIT_MAX_REQUESTS is per key (per user,
// or per IP for anonymous calls) per RATE_LIMIT_WINDOW_MS.
export const globalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKey,
  // Container/orchestrator health probes must never be throttled.
  skip: (req) => req.path === "/api/health",
  message: { success: false, message: "Too many requests. Please try again later." },
});
