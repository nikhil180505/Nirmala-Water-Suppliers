import { Request, Response, NextFunction } from "express";
import { requireSchedulerAuth } from "../../src/middleware/requireSchedulerAuth";
import { AppError } from "../../src/utils/AppError";
import * as jwtUtils from "../../src/utils/jwt";
import { env } from "../../src/config/env";

describe("requireSchedulerAuth middleware", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: jest.Mock;

  beforeEach(() => {
    req = {
      headers: {},
    };
    res = {};
    next = jest.fn();
    (env as any).INTERNAL_CRON_SECRET = "test-internal-cron-secret-32-chars-long";
  });

  it("rejects unauthenticated requests without cron secret with 401", () => {
    requireSchedulerAuth(req as Request, res as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
  });

  it("rejects request with invalid x-cron-secret header with 403", () => {
    req.headers = {
      "x-cron-secret": "wrong-secret-token",
    };

    requireSchedulerAuth(req as Request, res as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(403);
  });

  it("accepts request with valid x-cron-secret header", () => {
    req.headers = {
      "x-cron-secret": "test-internal-cron-secret-32-chars-long",
    };

    requireSchedulerAuth(req as Request, res as Response, next);

    expect(next).toHaveBeenCalledWith();
    expect((req as any).user).toEqual({
      userId: "system-scheduler",
      role: "ADMIN",
    });
  });

  it("rejects Bearer token with non-admin role with 403", () => {
    req.headers = {
      authorization: "Bearer valid-customer-token",
    };
    jest.spyOn(jwtUtils, "verifyAccessToken").mockReturnValue({
      userId: "cust-1",
      role: "CUSTOMER",
    });

    requireSchedulerAuth(req as Request, res as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(403);
  });

  it("accepts Bearer token with ADMIN role", () => {
    req.headers = {
      authorization: "Bearer valid-admin-token",
    };
    jest.spyOn(jwtUtils, "verifyAccessToken").mockReturnValue({
      userId: "admin-1",
      role: "ADMIN",
    });

    requireSchedulerAuth(req as Request, res as Response, next);

    expect(next).toHaveBeenCalledWith();
    expect((req as any).user).toEqual({
      userId: "admin-1",
      role: "ADMIN",
    });
  });
});
