// Verifies the JWT access token on the Authorization header and attaches
// { userId, role } to req.user. Does NOT hit the database — role-based
// route protection is handled separately by requireRole(), and any
// endpoint needing full user/profile data fetches it explicitly.

import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";
import { verifyAccessToken } from "../utils/jwt";

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;

  const bearerMatch = header?.match(/^Bearer[ \t]+(\S+)$/i);
  if (!bearerMatch) {
    return next(AppError.unauthorized("Authentication token is missing."));
  }

  const token = bearerMatch[1];

  try {
    const payload = verifyAccessToken(token);
    req.user = { userId: payload.userId, role: payload.role };
    return next();
  } catch {
    return next(AppError.unauthorized("Invalid or expired token."));
  }
}
