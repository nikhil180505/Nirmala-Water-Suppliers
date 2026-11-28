import type { Request } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { normalizePhoneNumber } from "../utils/phone";

// Auth endpoints (register/login) are the classic brute-force target, so
// they get a much tighter limit than the rest of the API, on top of the
// global rate limiter already applied in application.ts.
//
// Keyed by IP + submitted identifier: password guessing against one account is
// still capped at AUTH_RATE_LIMIT_MAX attempts per window, but users who
// share a source IP (office NAT, Docker port publishing) no longer lock
// each other out of logging in.
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const identifier = [req.body?.identifier, req.body?.phone, req.body?.email].find((v) => typeof v === "string");
    const raw = typeof identifier === "string" ? identifier.trim() : "";
    const normalized = normalizePhoneNumber(raw) ?? raw.toLowerCase().replace(/[\s().-]/g, "");
    return `auth:${req.ip ?? "unknown"}:${normalized}`;
  },
  message: {
    success: false,
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});
