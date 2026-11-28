jest.mock("../../src/config/prisma", () => ({
  prisma: { user: { findUnique: jest.fn(), create: jest.fn() } },
}));

jest.mock("../../src/utils/password", () => ({ hashPassword: jest.fn() }));

import { prisma } from "../../src/config/prisma";
import { hashPassword } from "../../src/utils/password";
import { createAdminAccount } from "../../scripts/create-admin";

const user = prisma.user as unknown as { findUnique: jest.Mock; create: jest.Mock };

beforeEach(() => {
  jest.clearAllMocks();
  (hashPassword as jest.Mock).mockResolvedValue("secure-hash");
});

describe("createAdminAccount", () => {
  it("creates an ADMIN using normalized phone as the unique primary identity", async () => {
    user.findUnique.mockResolvedValue(null);
    user.create.mockResolvedValue({ id: "admin-1", role: "ADMIN" });

    await expect(createAdminAccount("98765 43210", "long-test-password")).resolves.toEqual({
      id: "admin-1",
      role: "ADMIN",
    });
    expect(user.findUnique).toHaveBeenCalledWith({ where: { phone: "+919876543210" } });
    expect(hashPassword).toHaveBeenCalledWith("long-test-password");
    expect(user.create).toHaveBeenCalledWith({
      data: { email: null, phone: "+919876543210", passwordHash: "secure-hash", role: "ADMIN" },
      select: { id: true, role: true },
    });
  });

  it("rejects a phone already assigned to any account", async () => {
    user.findUnique.mockResolvedValue({ id: "existing-user", role: "CUSTOMER" });

    await expect(createAdminAccount("+91 98765 43210", "long-test-password"))
      .rejects.toThrow("An account with this phone number already exists.");
    expect(user.create).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("turns a concurrent phone uniqueness conflict into a safe duplicate message", async () => {
    user.findUnique.mockResolvedValue(null);
    user.create.mockRejectedValue({ code: "P2002" });

    await expect(createAdminAccount("+919876543210", "long-test-password"))
      .rejects.toThrow("An account with this phone number already exists.");
  });

  it("rejects invalid phone numbers before database access", async () => {
    await expect(createAdminAccount("not-a-phone", "long-test-password"))
      .rejects.toThrow("valid administrator phone number");
    expect(user.findUnique).not.toHaveBeenCalled();
    expect(user.create).not.toHaveBeenCalled();
  });
});
