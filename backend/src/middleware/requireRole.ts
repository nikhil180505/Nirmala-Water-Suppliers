// Role-based authorization. Use AFTER `authenticate` in the route chain:
//
//   router.post("/tankers", authenticate, requireRole("SUPPLIER"), createTanker);
//
// Accepts multiple roles when a route should be reachable by more than one,
// e.g. requireRole("ADMIN", "SUPPLIER").

import { NextFunction, Request, Response } from "express";
import { UserRole } from "@prisma/client";
import { AppError } from "../utils/AppError";

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      // Defensive: should never happen if `authenticate` ran first.
      return next(AppError.unauthorized("Authentication required."));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(AppError.forbidden("You do not have permission to perform this action."));
    }

    return next();
  };
}
