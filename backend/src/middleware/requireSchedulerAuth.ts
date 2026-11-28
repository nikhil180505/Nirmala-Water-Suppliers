import { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { AppError } from "../utils/AppError";
import { env } from "../config/env";
import { verifyAccessToken } from "../utils/jwt";

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Middleware ensuring that POST /api/schedules/process-due can only be invoked by:
 * 1. An automated worker providing the configured x-cron-secret header (matching INTERNAL_CRON_SECRET).
 * 2. An authenticated user possessing the ADMIN role.
 *
 * Public unauthenticated calls and non-admin users are strictly rejected with 401/403.
 */
export function requireSchedulerAuth(req: Request, _res: Response, next: NextFunction) {
  // 1. Check for cron secret header (for background worker / cron invocations)
  const cronSecretHeader = req.headers["x-cron-secret"];
  if (cronSecretHeader && typeof cronSecretHeader === "string") {
    if (env.INTERNAL_CRON_SECRET && safeCompare(cronSecretHeader, env.INTERNAL_CRON_SECRET)) {
      req.user = { userId: "system-scheduler", role: "ADMIN" };
      return next();
    }
    return next(AppError.forbidden("Invalid cron secret provided."));
  }

  // 2. Check for Bearer token (Admin user or Bearer secret)
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(AppError.unauthorized("Authentication or valid cron secret required to process scheduled deliveries."));
  }

  const token = authHeader.slice(7).trim();

  // 2a. If Bearer token matches the internal cron secret directly
  if (env.INTERNAL_CRON_SECRET && safeCompare(token, env.INTERNAL_CRON_SECRET)) {
    req.user = { userId: "system-scheduler", role: "ADMIN" };
    return next();
  }

  // 2b. Validate as a JWT Access Token for an ADMIN user
  try {
    const payload = verifyAccessToken(token);
    if (payload.role !== "ADMIN") {
      return next(AppError.forbidden("Only administrators or authorized schedulers may trigger delivery processing."));
    }
    req.user = payload;
    return next();
  } catch {
    return next(AppError.unauthorized("Invalid or expired authentication token."));
  }
}
