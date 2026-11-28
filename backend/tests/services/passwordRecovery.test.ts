import { prisma } from "../../src/config/prisma";
import { passwordRecoveryService } from "../../src/services/passwordRecovery.service";
import { whatsappService } from "../../src/services/whatsapp.service";
import { hashPassword, comparePassword } from "../../src/utils/password";

describe("Customer Password Recovery via WhatsApp OTP Suite", () => {
  const testPhone = "+919999000001";
  let testUserId: string;

  beforeAll(async () => {
    // Ensure clean state
    await prisma.passwordResetOtp.deleteMany({ where: { phone: testPhone } });
    await prisma.user.deleteMany({ where: { phone: testPhone } });

    // Seed test customer
    const initialHash = await hashPassword("CurrentPass@2026");
    const user = await prisma.user.create({
      data: {
        phone: testPhone,
        passwordHash: initialHash,
        role: "CUSTOMER",
        tokenVersion: 1,
        customerProfile: {
          create: { name: "Recovery Test User" },
        },
      },
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    await prisma.passwordResetOtp.deleteMany({ where: { phone: testPhone } });
    await prisma.customerProfile.deleteMany({ where: { userId: testUserId } });
    await prisma.user.deleteMany({ where: { id: testUserId } });
  });

  beforeEach(() => {
    whatsappService.clearMockHistory();
  });

  it("returns truthful unconfigured error when WhatsApp provider is none", async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalMock = process.env.ENABLE_MOCK_WHATSAPP;
    try {
      process.env.NODE_ENV = "production";
      delete process.env.ENABLE_MOCK_WHATSAPP;
      delete process.env.TWILIO_ACCOUNT_SID;
      delete process.env.WHATSAPP_API_TOKEN;

      expect(whatsappService.isConfigured()).toBe(false);
      await expect(
        passwordRecoveryService.requestPasswordResetOtp(testPhone)
      ).rejects.toThrow("WhatsApp password recovery is currently unavailable");
    } finally {
      process.env.NODE_ENV = originalEnv;
      process.env.ENABLE_MOCK_WHATSAPP = originalMock;
    }
  });

  it("demonstrates enumeration resistance for non-existent numbers", async () => {
    const nonExistent = "+919999000999";
    const result = await passwordRecoveryService.requestPasswordResetOtp(nonExistent);

    expect(result.success).toBe(true);
    expect(result.message).toContain("If an account with this phone number exists");
    expect(result.resendCooldownSeconds).toBe(60);

    // No WhatsApp OTP should actually be dispatched for ghost numbers
    expect(whatsappService.getLastMockOtp(nonExistent)).toBeNull();
  });

  it("requests OTP and dispatches message for registered customer", async () => {
    const result = await passwordRecoveryService.requestPasswordResetOtp(testPhone);

    expect(result.success).toBe(true);
    expect(result.message).toContain("If an account with this phone number exists");

    const sentOtp = whatsappService.getLastMockOtp(testPhone);
    expect(sentOtp).toBeDefined();
    expect(sentOtp).toMatch(/^\d{6}$/);

    const otpRecord = await prisma.passwordResetOtp.findFirst({
      where: { phone: testPhone, usedAt: null },
      orderBy: { createdAt: "desc" },
    });
    expect(otpRecord).toBeDefined();
    expect(otpRecord?.userId).toBe(testUserId);
    expect(otpRecord?.attempts).toBe(0);
    expect(otpRecord?.maxAttempts).toBe(5);
  });

  it("enforces 60-second cooldown on consecutive requests", async () => {
    await expect(
      passwordRecoveryService.requestPasswordResetOtp(testPhone)
    ).rejects.toThrow(/Please wait \d+ seconds before requesting another code/);
  });

  it("rejects invalid OTP and tracks remaining attempts", async () => {
    const userBefore = await prisma.user.findUnique({ where: { id: testUserId } });
    const initialTokenVersion = userBefore!.tokenVersion;

    await expect(
      passwordRecoveryService.resetPasswordWithOtp({
        phone: testPhone,
        otp: "000000",
        newPassword: "BrandNewPassword!2026",
      })
    ).rejects.toThrow(/Invalid verification code. You have 4 attempt\(s\) remaining/);

    // Session version must NOT change on failed attempt
    const userAfter = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(userAfter?.tokenVersion).toBe(initialTokenVersion);
  });

  it("successfully resets password, invalidates tokens, and expires OTP", async () => {
    await prisma.passwordResetOtp.deleteMany({ where: { phone: testPhone } });
    await passwordRecoveryService.requestPasswordResetOtp(testPhone);
    const sentOtp = whatsappService.getLastMockOtp(testPhone)!;
    expect(sentOtp).toBeDefined();

    const userBefore = await prisma.user.findUnique({ where: { id: testUserId } });
    const initialTokenVersion = userBefore!.tokenVersion;

    const resetResult = await passwordRecoveryService.resetPasswordWithOtp({
      phone: testPhone,
      otp: sentOtp,
      newPassword: "FreshSecurePassword!2026",
    });

    expect(resetResult.success).toBe(true);
    expect(resetResult.message).toContain("successfully reset");

    // Verify password hash updated
    const userAfter = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(userAfter).toBeDefined();
    expect(userAfter!.tokenVersion).toBe(initialTokenVersion + 1);

    const matchesNew = await comparePassword("FreshSecurePassword!2026", userAfter!.passwordHash);
    expect(matchesNew).toBe(true);

    // Verify OTP record marked used
    const usedRecord = await prisma.passwordResetOtp.findFirst({
      where: { phone: testPhone },
      orderBy: { createdAt: "desc" },
    });
    expect(usedRecord?.usedAt).not.toBeNull();

    // Replay attack must be blocked
    await expect(
      passwordRecoveryService.resetPasswordWithOtp({
        phone: testPhone,
        otp: sentOtp,
        newPassword: "AnotherPassword!2026",
      })
    ).rejects.toThrow("Invalid or expired verification code. Please request a new OTP.");
  });
});
