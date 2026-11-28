import jwt, { JwtPayload, SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { UserRole } from "@prisma/client";

// Kept minimal on purpose: enough to identify and authorize the user
// without a DB lookup on every request. Anything else needed per-request
// (name, profile, etc) is fetched from the DB in the controller/service,
// not stuffed into the token.
export interface AccessTokenPayload {
  userId: string;
  role: UserRole;
  tokenVersion?: number;
}

const USER_ROLES: readonly UserRole[] = ["CUSTOMER", "SUPPLIER", "ADMIN"];

function parseTokenPayload(payload: string | JwtPayload): AccessTokenPayload {
  if (
    typeof payload === "string" ||
    typeof payload.userId !== "string" ||
    payload.userId.trim().length === 0 ||
    typeof payload.role !== "string" ||
    !USER_ROLES.includes(payload.role as UserRole)
  ) {
    throw new Error("Invalid token payload.");
  }

  const tokenVersion = typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0;
  return { userId: payload.userId, role: payload.role as UserRole, tokenVersion };
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  } as SignOptions);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return parseTokenPayload(jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] }));
}

export function signRefreshToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN,
  } as SignOptions);
}

export function verifyRefreshToken(token: string): AccessTokenPayload {
  return parseTokenPayload(jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] }));
}
