process.env.JWT_ACCESS_EXPIRES_IN = "10s";
process.env.JWT_REFRESH_EXPIRES_IN = "1h";

const mockFindUnique = jest.fn();

jest.mock("../../src/config/prisma", () => ({
  prisma: { user: { findUnique: (...args: unknown[]) => mockFindUnique(...args) } },
}));

const { signRefreshToken, verifyAccessToken } = require("../../src/utils/jwt");
const { refreshAuthTokens } = require("../../src/services/auth.service");

describe("refresh after access-token expiry", () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
  });

  it("issues a usable access token from a valid refresh token after the old access token expires", async () => {
    const identity = { userId: "local-e2e-customer", role: "CUSTOMER" as const };
    const expiredAccessToken = require("jsonwebtoken").sign(identity, process.env.JWT_ACCESS_SECRET, { expiresIn: "-1s" });
    const refreshToken = signRefreshToken(identity);
    mockFindUnique.mockResolvedValue({ id: identity.userId, role: identity.role, status: "ACTIVE", tokenVersion: 0 });

    expect(() => verifyAccessToken(expiredAccessToken)).toThrow();

    const renewed = await refreshAuthTokens(refreshToken);

    expect(verifyAccessToken(renewed.accessToken)).toEqual(expect.objectContaining(identity));
  });
});
