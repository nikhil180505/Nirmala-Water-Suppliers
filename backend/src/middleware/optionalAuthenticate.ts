import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";
import { verifyAccessToken } from "../utils/jwt";

export function optionalAuthenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;

  if (!header) return next();

  const bearerMatch = header.match(/^Bearer[ \t]+(\S+)$/i);
  if (!bearerMatch) return next(AppError.unauthorized("Invalid or expired token."));

  try {
    const payload = verifyAccessToken(bearerMatch[1]);
    req.user = { userId: payload.userId, role: payload.role };
  } catch {
    // An expired bearer must return 401 so the browser can refresh its
    // httpOnly session and retry instead of silently downgrading visibility.
    return next(AppError.unauthorized("Invalid or expired token."));
  }

  return next();
}
