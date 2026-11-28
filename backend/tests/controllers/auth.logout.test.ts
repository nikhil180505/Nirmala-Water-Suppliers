jest.mock("../../src/services/auth.service", () => ({
  registerUser: jest.fn(), loginUser: jest.fn(), refreshAuthTokens: jest.fn(), getCurrentUser: jest.fn(),
}));
jest.mock("../../src/utils/cookies", () => ({
  setRefreshTokenCookie: jest.fn(), clearRefreshTokenCookie: jest.fn(), REFRESH_COOKIE_NAME: "refreshToken",
}));

import type { Request, Response, NextFunction } from "express";
import { logout } from "../../src/controllers/auth.controller";
import { clearRefreshTokenCookie } from "../../src/utils/cookies";

describe("auth logout controller", () => {
  it("clears the refresh cookie and returns success", async () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
    const next = jest.fn() as NextFunction;
    logout({} as Request, res, next);
    await new Promise((resolve) => setImmediate(resolve));
    expect(clearRefreshTokenCookie).toHaveBeenCalledWith(res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, message: "Logged out successfully." });
    expect(next).not.toHaveBeenCalled();
  });
});
