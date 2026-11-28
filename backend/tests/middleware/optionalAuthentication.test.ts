import { AppError } from "../../src/utils/AppError";

jest.mock("../../src/utils/jwt", () => ({ verifyAccessToken: jest.fn() }));

import { verifyAccessToken } from "../../src/utils/jwt";
import { optionalAuthenticate } from "../../src/middleware/optionalAuthenticate";

const verify = verifyAccessToken as jest.Mock;

function run(header?: string) {
  const req = { headers: header ? { authorization: header } : {} } as never;
  const next = jest.fn();
  optionalAuthenticate(req, {} as never, next);
  return { req: req as { user?: { userId: string; role: string } }, next };
}

describe("optionalAuthenticate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("allows anonymous requests when no authorization header is present", () => {
    const { req, next } = run();
    expect(req.user).toBeUndefined();
    expect(next).toHaveBeenCalledWith();
    expect(verify).not.toHaveBeenCalled();
  });

  it("attaches the verified identity for a valid bearer token", () => {
    verify.mockReturnValue({ userId: "supplier-1", role: "SUPPLIER" });
    const { req, next } = run("Bearer valid-token");
    expect(req.user).toEqual({ userId: "supplier-1", role: "SUPPLIER" });
    expect(next).toHaveBeenCalledWith();
  });

  it("returns 401 for an expired bearer so the client can refresh and retry", () => {
    verify.mockImplementation(() => { throw new Error("jwt expired"); });
    const { next } = run("Bearer expired-token");
    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    expect(next.mock.calls[0][0].statusCode).toBe(401);
  });
});
