import { Response } from "express";
import { isProduction } from "../config/env";

export const REFRESH_COOKIE_NAME = "refreshToken";

// Refresh token lives in an httpOnly cookie (never readable by JS / never
// stored in localStorage) scoped to only the auth routes that need it.
// Access tokens are returned in the JSON body and kept in memory on the
// client, not persisted, per standard short-lived-access/long-lived-refresh
// practice.
export function setRefreshTokenCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction, // SameSite=None requires HTTPS in production
    // The production frontend and API use separate Vercel subdomains. Lax
    // cookies are not sent on cross-site fetches, so refresh sessions would
    // disappear on a page reload. Keep local HTTP development on Lax.
    sameSite: isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days — keep in sync with JWT_REFRESH_EXPIRES_IN
    path: "/api/auth",
  });
}

export function clearRefreshTokenCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    path: "/api/auth",
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  });
}
