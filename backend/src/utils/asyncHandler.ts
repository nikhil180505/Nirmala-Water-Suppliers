// Wraps an async route/controller function so any rejected promise is
// forwarded to next(err) automatically, landing in the central error
// handler instead of crashing the process or requiring try/catch
// everywhere. Keeps controllers thin (spec rule 11).

import { NextFunction, Request, Response } from "express";

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

export function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
