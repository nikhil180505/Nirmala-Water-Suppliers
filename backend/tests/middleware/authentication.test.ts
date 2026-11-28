import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { authenticate } from "../../src/middleware/authenticate";
import { requireRole } from "../../src/middleware/requireRole";
import { AppError } from "../../src/utils/AppError";
import { signAccessToken } from "../../src/utils/jwt";

const ACCESS_SECRET = "test-access-secret-at-least-16";

function makeRequest(authorization?: string): Request {
  return { headers: authorization ? { authorization } : {} } as Request;
}

function makeNext() {
  return jest.fn() as jest.MockedFunction<NextFunction>;
}

describe("authenticate middleware", () => {
  it("rejects a missing authorization header", () => {
    const next = makeNext();

    authenticate(makeRequest(), {} as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    expect((next.mock.calls[0][0] as AppError).statusCode).toBe(401);
  });

  it.each(["Basic abc", "Bearer", "Bearer   "]) (
    "rejects a non-Bearer authorization header: %s",
    (authorization) => {
      const next = makeNext();

      authenticate(makeRequest(authorization), {} as Response, next);

      expect((next.mock.calls[0][0] as AppError).statusCode).toBe(401);
    }
  );

  it.each(["Bearer", "bearer", "bEaReR"])("accepts a case-insensitive %s scheme", (scheme) => {
    const token = signAccessToken({ userId: "customer-1", role: "CUSTOMER" });
    const req = makeRequest(`${scheme} ${token}`);
    const next = makeNext();

    authenticate(req, {} as Response, next);

    expect(req.user).toEqual({ userId: "customer-1", role: "CUSTOMER" });
    expect(next).toHaveBeenCalledWith();
  });

  it("does not copy untrusted extra token claims onto the request user", () => {
    const token = jwt.sign(
      { userId: "customer-1", role: "CUSTOMER", isAdmin: true },
      ACCESS_SECRET
    );
    const req = makeRequest(`Bearer ${token}`);
    const next = makeNext();

    authenticate(req, {} as Response, next);

    expect(req.user).toEqual({ userId: "customer-1", role: "CUSTOMER" });
    expect(next).toHaveBeenCalledWith();
  });

  it.each([
    ["malformed", "Bearer not-a-jwt"],
    ["expired", `Bearer ${jwt.sign({ userId: "customer-1", role: "CUSTOMER" }, ACCESS_SECRET, { expiresIn: "-1s" })}`],
    ["missing user ID", `Bearer ${jwt.sign({ role: "CUSTOMER" }, ACCESS_SECRET)}`],
    ["empty user ID", `Bearer ${jwt.sign({ userId: "  ", role: "CUSTOMER" }, ACCESS_SECRET)}`],
    ["unknown role", `Bearer ${jwt.sign({ userId: "user-1", role: "ROOT" }, ACCESS_SECRET)}`],
    ["unsupported algorithm", `Bearer ${jwt.sign({ userId: "user-1", role: "CUSTOMER" }, ACCESS_SECRET, { algorithm: "HS512" })}`],
  ])("rejects an %s access token", (_kind, authorization) => {
    const next = makeNext();

    authenticate(makeRequest(authorization), {} as Response, next);

    expect((next.mock.calls[0][0] as AppError).statusCode).toBe(401);
  });
});

describe("requireRole middleware", () => {
  it("returns 401 when authentication did not attach a user", () => {
    const next = makeNext();

    requireRole("ADMIN")(makeRequest(), {} as Response, next);

    expect((next.mock.calls[0][0] as AppError).statusCode).toBe(401);
  });

  it.each([
    ["CUSTOMER", ["CUSTOMER"]],
    ["SUPPLIER", ["CUSTOMER", "SUPPLIER"]],
    ["ADMIN", ["ADMIN"]],
  ] as const)("allows role %s when it is permitted", (role, allowed) => {
    const req = makeRequest();
    req.user = { userId: "user-1", role };
    const next = makeNext();

    requireRole(...allowed)(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith();
  });

  it("returns 403 when the authenticated role is not permitted", () => {
    const req = makeRequest();
    req.user = { userId: "supplier-1", role: "SUPPLIER" };
    const next = makeNext();

    requireRole("ADMIN")(req, {} as Response, next);

    expect((next.mock.calls[0][0] as AppError).statusCode).toBe(403);
  });
});
