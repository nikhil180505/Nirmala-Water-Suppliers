import { AppError } from "../../src/utils/AppError";

// auth.service.ts talks to prisma directly (not through a repository
// module, unlike order.service.ts), plus the password/jwt utilities. All
// three are mocked so these tests exercise only auth.service.ts's own
// branching logic — no real bcrypt hashing, no real JWT signing/verifying,
// no database.
const mockTx = {
  user: { create: jest.fn() },
  customerProfile: { create: jest.fn() },
  supplierProfile: { create: jest.fn() },
};

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    customerProfile: { update: jest.fn() },
    supplierProfile: { update: jest.fn() },
    $transaction: jest.fn((callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
  },
}));

jest.mock("../../src/utils/password", () => ({
  hashPassword: jest.fn(),
  comparePassword: jest.fn(),
}));

jest.mock("../../src/utils/jwt", () => ({
  signAccessToken: jest.fn(),
  signRefreshToken: jest.fn(),
  verifyRefreshToken: jest.fn(),
}));

jest.mock("../../src/services/image.service", () => ({
  uploadImage: jest.fn(),
  deleteImage: jest.fn(),
}));

import * as authService from "../../src/services/auth.service";
import { prisma } from "../../src/config/prisma";
import { hashPassword, comparePassword } from "../../src/utils/password";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../../src/utils/jwt";
import { uploadImage, deleteImage } from "../../src/services/image.service";

const mockPrisma = prisma as unknown as {
  user: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
  customerProfile: { update: jest.Mock };
  supplierProfile: { update: jest.Mock };
  $transaction: jest.Mock;
};
const mockHashPassword = hashPassword as jest.Mock;
const mockComparePassword = comparePassword as jest.Mock;
const mockSignAccessToken = signAccessToken as jest.Mock;
const mockSignRefreshToken = signRefreshToken as jest.Mock;
const mockVerifyRefreshToken = verifyRefreshToken as jest.Mock;

const EXISTING_USER = {
  id: "user-1",
  email: "amit@example.com",
  phone: "+919876543210",
  passwordHash: "hashed-password-value",
  role: "CUSTOMER",
  status: "ACTIVE",
};

async function expectAppError(promise: Promise<unknown>, statusCode: number) {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await promise.catch((err: AppError) => {
    expect(err.statusCode).toBe(statusCode);
  });
}

beforeEach(() => {
  mockSignAccessToken.mockReturnValue("fake-access-token");
  mockSignRefreshToken.mockReturnValue("fake-refresh-token");
});

describe("auth.service — registerUser", () => {
  it("throws 409 when the phone is already registered", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);

    await expectAppError(
      authService.registerUser({
        email: "amit@example.com",
        phone: "+91 98765 43210",
        password: "password123",
        role: "CUSTOMER",
        name: "Amit",
      }),
      409
    );
  });

  it("hashes the password before storing it — never stores it in plaintext", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("$2b$12$hashedvalue");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user" });

    await authService.registerUser({
      email: "new@example.com",
      phone: "+91 98765 43211",
      password: "plaintext-password",
      role: "CUSTOMER",
      name: "New Person",
    });

    expect(mockHashPassword).toHaveBeenCalledWith("plaintext-password");
    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ passwordHash: "$2b$12$hashedvalue" }),
      })
    );
    // The plaintext password itself must never reach the create() call.
    const createArgs = mockTx.user.create.mock.calls[0][0];
    expect(createArgs.data.password).toBeUndefined();
  });

  it("creates a CustomerProfile when role is CUSTOMER", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user", role: "CUSTOMER" });

    await authService.registerUser({
      email: "c@example.com",
      phone: "+91 98765 43212",
      password: "password123",
      role: "CUSTOMER",
      name: "Some Customer",
    });

    expect(mockTx.customerProfile.create).toHaveBeenCalledWith({
      data: { userId: "new-user", name: "Some Customer" },
    });
    expect(mockTx.supplierProfile.create).not.toHaveBeenCalled();
  });

  it("creates a SupplierProfile (not a CustomerProfile) when role is SUPPLIER", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user", role: "SUPPLIER" });

    await authService.registerUser({
      email: "s@example.com",
      phone: "+91 98765 43213",
      password: "password123",
      role: "SUPPLIER",
      name: "Some Business",
    });

    expect(mockTx.supplierProfile.create).toHaveBeenCalledWith({
      data: { userId: "new-user", businessName: "Some Business" },
    });
    expect(mockTx.customerProfile.create).not.toHaveBeenCalled();
  });

  it("allows user and profile creation to finish when the local database is slow", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user", role: "SUPPLIER" });

    await authService.registerUser({
      email: "slow-db@example.test",
      phone: "+91 98765 43214",
      password: "password123",
      role: "SUPPLIER",
      name: "Slow Database Test",
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 15000,
    });
  });

  it("never returns passwordHash to the caller", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user" });

    const result = await authService.registerUser({
      email: "c@example.com",
      phone: "+91 98765 43215",
      password: "password123",
      role: "CUSTOMER",
      name: "Some Customer",
    });

    expect(result.user).not.toHaveProperty("passwordHash");
    expect(result.accessToken).toBe("fake-access-token");
    expect(result.refreshToken).toBe("fake-refresh-token");
  });

  it("creates a phone-first account without email and stores normalized E.164 phone", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed");
    mockTx.user.create.mockResolvedValue({ ...EXISTING_USER, id: "new-user", email: null, phone: "+919876543216" });
    await authService.registerUser({ phone: "98765 43216", password: "password123", role: "CUSTOMER", name: "Phone User" });
    expect(mockTx.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ email: null, phone: "+919876543216" }),
    }));
  });
});

describe("auth.service — loginUser (anti-enumeration property)", () => {
  // This is THE critical security property of this module: the error for
  // "no such email" and "wrong password" must be identical, so an
  // attacker probing the login endpoint can't use the response to
  // discover which emails are registered. A regression here (e.g.
  // splitting this into two different messages during a well-intentioned
  // "improve error clarity" refactor) would silently reintroduce a real
  // vulnerability without breaking any obvious functionality.
  it("throws the exact same message for a nonexistent email as for a wrong password", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    let unknownEmailMessage = "";
    await authService
      .loginUser({ email: "nobody@example.com", password: "whatever" })
      .catch((err: AppError) => {
        unknownEmailMessage = err.message;
      });

    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(false);
    let wrongPasswordMessage = "";
    await authService
      .loginUser({ email: EXISTING_USER.email, password: "wrong-password" })
      .catch((err: AppError) => {
        wrongPasswordMessage = err.message;
      });

    expect(unknownEmailMessage).not.toBe("");
    expect(unknownEmailMessage).toBe(wrongPasswordMessage);
  });

  it("throws 401 for a nonexistent email", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    await expectAppError(
      authService.loginUser({ email: "nobody@example.com", password: "x" }),
      401
    );
  });

  it("throws 401 for a wrong password", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(false);
    await expectAppError(
      authService.loginUser({ identifier: EXISTING_USER.phone!, password: "wrong" }),
      401
    );
  });

  it("throws 403 for a correct password on a SUSPENDED account", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...EXISTING_USER, status: "SUSPENDED" });
    mockComparePassword.mockResolvedValue(true);
    await expectAppError(
      authService.loginUser({ identifier: EXISTING_USER.phone!, password: "correct" }),
      403
    );
  });

  it("succeeds and returns tokens for a correct password on an ACTIVE account", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(true);

    const result = await authService.loginUser({
      identifier: EXISTING_USER.phone!,
      password: "correct",
    });

    expect(result.user.email).toBe(EXISTING_USER.email);
    expect(result.accessToken).toBe("fake-access-token");
  });

  it("allows legacy email login only when the account has no phone on file", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...EXISTING_USER, phone: null });
    mockComparePassword.mockResolvedValue(true);
    await authService.loginUser({ identifier: "legacy@example.com", password: "correct" });
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "legacy@example.com" } });
  });

  it("uses normalized phone as the primary login identifier", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(true);
    await authService.loginUser({ identifier: "98765 43210", password: "correct" });
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { phone: "+919876543210" } });
  });

  it("authenticates an admin by phone and issues an ADMIN-role token", async () => {
    const admin = { ...EXISTING_USER, id: "admin-1", email: null, role: "ADMIN" as const };
    mockPrisma.user.findUnique.mockResolvedValue(admin);
    mockComparePassword.mockResolvedValue(true);

    const result = await authService.loginUser({ identifier: "98765 43210", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { phone: "+919876543210" } });
    expect(result.user.role).toBe("ADMIN");
    expect(mockSignAccessToken).toHaveBeenCalledWith(expect.objectContaining({ role: "ADMIN" }));
  });
});

describe("auth.service — getCurrentUser", () => {
  it("throws 401 when the user no longer exists", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    await expectAppError(authService.getCurrentUser("gone-user"), 401);
  });

  it("returns the safe user shape when found", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    const result = await authService.getCurrentUser("user-1");
    expect(result).toEqual({
      id: EXISTING_USER.id,
      email: EXISTING_USER.email,
      phone: EXISTING_USER.phone,
      role: EXISTING_USER.role,
      avatarUrl: null,
      name: null,
      businessName: null,
      verificationStatus: null,
    });
  });
});

describe("auth.service — updatePhoneNumber", () => {
  it("requires the current password and saves a normalized phone number", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...EXISTING_USER, phone: null });
    mockComparePassword.mockResolvedValue(true);
    mockPrisma.user.update.mockResolvedValue({ ...EXISTING_USER, phone: "+919876543210" });

    const result = await authService.updatePhoneNumber("user-1", {
      phone: "98765 43210",
      currentPassword: "correct",
    });

    expect(mockComparePassword).toHaveBeenCalledWith("correct", EXISTING_USER.passwordHash);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: { phone: "+919876543210" },
      })
    );
    expect(result.phone).toBe("+919876543210");
    expect(result).not.toHaveProperty("passwordHash");
  });

  it("rejects a wrong password and maps duplicate phone races to 409", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(false);
    await expectAppError(authService.updatePhoneNumber("user-1", {
      phone: "+919876543211", currentPassword: "wrong",
    }), 401);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();

    mockComparePassword.mockResolvedValue(true);
    mockPrisma.user.update.mockRejectedValue({ code: "P2002" });
    await expectAppError(authService.updatePhoneNumber("user-1", {
      phone: "+919876543211", currentPassword: "correct",
    }), 409);
  });
});

describe("auth.service — refreshAuthTokens", () => {
  it("throws 401 when the refresh token itself is invalid/expired", async () => {
    mockVerifyRefreshToken.mockImplementation(() => {
      throw new Error("jwt expired");
    });
    await expectAppError(authService.refreshAuthTokens("bad-token"), 401);
  });

  it("throws 401 when the user in the token no longer exists", async () => {
    mockVerifyRefreshToken.mockReturnValue({ userId: "gone-user", role: "CUSTOMER" });
    mockPrisma.user.findUnique.mockResolvedValue(null);
    await expectAppError(authService.refreshAuthTokens("valid-token"), 401);
  });

  it("throws 401 when the user has since been suspended", async () => {
    mockVerifyRefreshToken.mockReturnValue({ userId: "user-1", role: "CUSTOMER" });
    mockPrisma.user.findUnique.mockResolvedValue({ ...EXISTING_USER, status: "SUSPENDED" });
    await expectAppError(authService.refreshAuthTokens("valid-token"), 401);
  });

  it("rotates the refresh token — issues a brand new one, not the old one", async () => {
    mockVerifyRefreshToken.mockReturnValue({ userId: "user-1", role: "CUSTOMER" });
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockSignRefreshToken.mockReturnValue("brand-new-refresh-token");

    const result = await authService.refreshAuthTokens("old-refresh-token");

    expect(result.refreshToken).toBe("brand-new-refresh-token");
    expect(result.refreshToken).not.toBe("old-refresh-token");
    expect(mockSignAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", role: "CUSTOMER" })
    );
  });
});

describe("auth.service — changePassword", () => {
  it("rejects when current password does not match", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(false);

    await expectAppError(
      authService.changePassword("user-1", {
        currentPassword: "wrongpassword",
        newPassword: "NewSecurePassword123!",
      }),
      401
    );
  });

  it("hashes new password and updates user when current password matches", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockComparePassword.mockResolvedValue(true);
    mockHashPassword.mockResolvedValue("newHashedPassword123");
    mockPrisma.user.update.mockResolvedValue({ ...EXISTING_USER, passwordHash: "newHashedPassword123" });

    await authService.changePassword("user-1", {
      currentPassword: "CorrectOldPassword123!",
      newPassword: "NewSecurePassword123!",
    });

    expect(mockHashPassword).toHaveBeenCalledWith("NewSecurePassword123!");
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: expect.objectContaining({ passwordHash: "newHashedPassword123" }),
      })
    );
  });
});

describe("auth.service — updateProfile", () => {
  it("updates customer name when role is CUSTOMER", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...EXISTING_USER,
      customerProfile: { name: "Old Name" },
    });
    mockPrisma.customerProfile.update.mockResolvedValue({ name: "Updated Name" });

    const result = await authService.updateProfile("user-1", { name: "Updated Name" });
    expect(mockPrisma.customerProfile.update).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      data: { name: "Updated Name" },
    });
    expect(result).toHaveProperty("id", "user-1");
  });
});

describe("auth.service — updateAvatar", () => {
  const mockUploadImage = uploadImage as jest.Mock;
  const mockDeleteImage = deleteImage as jest.Mock;

  it("successfully updates user avatar and cleans up previous avatar image", async () => {
    const userWithOldAvatar = {
      ...EXISTING_USER,
      avatarUrl: "https://cloudinary.com/old.jpg",
      avatarPublicId: "avatars/old-id",
    };
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(userWithOldAvatar) // findUnique for user
      .mockResolvedValueOnce({
        ...userWithOldAvatar,
        avatarUrl: "https://cloudinary.com/new.jpg",
        avatarPublicId: "avatars/new-id",
      }); // getCurrentUser

    mockUploadImage.mockResolvedValue({
      url: "https://cloudinary.com/new.jpg",
      publicId: "avatars/new-id",
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockDeleteImage.mockResolvedValue(true);

    const buffer = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const result = await authService.updateAvatar("user-1", buffer);

    expect(mockUploadImage).toHaveBeenCalledWith(buffer, "avatars");
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { avatarUrl: "https://cloudinary.com/new.jpg", avatarPublicId: "avatars/new-id" },
    });
    // Old avatar is deleted
    expect(mockDeleteImage).toHaveBeenCalledWith("avatars/old-id");
    expect(result.avatarUrl).toBe("https://cloudinary.com/new.jpg");
  });

  it("rejects avatar update if user is suspended", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...EXISTING_USER,
      status: "SUSPENDED",
    });

    await expectAppError(
      authService.updateAvatar("user-1", Buffer.from("image")),
      403
    );
  });

  it("deletes newly uploaded image if database update fails", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(EXISTING_USER);
    mockUploadImage.mockResolvedValue({
      url: "https://cloudinary.com/new.jpg",
      publicId: "avatars/new-id",
    });
    mockPrisma.user.update.mockRejectedValue(new Error("Database connection lost"));
    mockDeleteImage.mockResolvedValue(true);

    await expect(authService.updateAvatar("user-1", Buffer.from("image"))).rejects.toThrow(
      "Database connection lost"
    );
    expect(mockDeleteImage).toHaveBeenCalledWith("avatars/new-id");
  });
});

