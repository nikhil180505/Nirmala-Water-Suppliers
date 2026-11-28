import crypto from "crypto";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { normalizePhoneNumber } from "../utils/phone";
import { hashPassword } from "../utils/password";
import { whatsappService } from "./whatsapp.service";
import { logger } from "../utils/logger";

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_VERIFICATION_ATTEMPTS = 5;
const MAX_REQUESTS_PER_WINDOW = 4;
const RATE_LIMIT_WINDOW_MINUTES = 15;

const OTP_SECRET_SALT = process.env.JWT_ACCESS_SECRET || "nws_secure_otp_salt_2026";

function hashOtp(otp: string): string {
  return crypto
    .createHash("sha256")
    .update(`${otp}:${OTP_SECRET_SALT}`)
    .digest("hex");
}

function verifyOtpHash(providedOtp: string, expectedHash: string): boolean {
  const providedHash = hashOtp(providedOtp);
  const bufA = Buffer.from(providedHash, "hex");
  const bufB = Buffer.from(expectedHash, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const passwordRecoveryService = {
  async requestPasswordResetOtp(rawPhone: string): Promise<{
    success: boolean;
    message: string;
    resendCooldownSeconds: number;
  }> {
    const phone = normalizePhoneNumber(rawPhone);
    if (!phone) {
      throw AppError.badRequest("Enter a valid phone number with country code.");
    }

    // Truthful availability check: if WhatsApp is unconfigured, fail explicitly
    if (!whatsappService.isConfigured()) {
      throw AppError.serviceUnavailable(
        "WhatsApp password recovery is currently unavailable. WhatsApp Business provider credentials are not configured."
      );
    }

    const now = new Date();

    // Check account existence without leaking
    const user = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, status: true, role: true },
    });

    if (!user || user.status === "SUSPENDED") {
      // Account-enumeration resistance: simulate hashing time
      hashOtp("000000");
      return {
        success: true,
        message: "If an account with this phone number exists, an OTP has been sent via WhatsApp.",
        resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
      };
    }

    // Check rate limit and cooldown for this phone
    const recentOtps = await prisma.passwordResetOtp.findMany({
      where: {
        phone,
        createdAt: {
          gte: new Date(now.getTime() - RATE_LIMIT_WINDOW_MINUTES * 60 * 1000),
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    if (recentOtps.length >= MAX_REQUESTS_PER_WINDOW) {
      throw AppError.tooManyRequests(
        `Too many password recovery attempts. Please try again after ${RATE_LIMIT_WINDOW_MINUTES} minutes.`
      );
    }

    const lastOtp = recentOtps[0];
    if (lastOtp && lastOtp.resendAvailableAt > now) {
      const waitSeconds = Math.ceil((lastOtp.resendAvailableAt.getTime() - now.getTime()) / 1000);
      throw AppError.tooManyRequests(
        `Please wait ${waitSeconds} seconds before requesting another code.`
      );
    }

    // Generate cryptographically secure 6-digit OTP
    const otpNumber = crypto.randomInt(100000, 1000000);
    const otp = otpNumber.toString();
    const otpHash = hashOtp(otp);

    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);
    const resendAvailableAt = new Date(now.getTime() + RESEND_COOLDOWN_SECONDS * 1000);

    // Invalidate prior unused active OTPs for this user
    await prisma.passwordResetOtp.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    // Persist new OTP record
    await prisma.passwordResetOtp.create({
      data: {
        userId: user.id,
        phone,
        otpHash,
        expiresAt,
        resendAvailableAt,
        maxAttempts: MAX_VERIFICATION_ATTEMPTS,
      },
    });

    // Deliver via WhatsApp service (never logs OTP)
    await whatsappService.sendOtp(phone, otp);

    logger.info(`[PasswordRecovery] OTP dispatched via WhatsApp to user ${user.id}`);

    return {
      success: true,
      message: "If an account with this phone number exists, an OTP has been sent via WhatsApp.",
      resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
    };
  },

  async resetPasswordWithOtp(input: {
    phone: string;
    otp: string;
    newPassword: string;
  }): Promise<{ success: boolean; message: string }> {
    const phone = normalizePhoneNumber(input.phone);
    if (!phone) {
      throw AppError.badRequest("Enter a valid phone number with country code.");
    }

    const cleanOtp = input.otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      throw AppError.badRequest("Verification code must be exactly 6 digits.");
    }

    const now = new Date();

    // Look for active OTP record
    const otpRecord = await prisma.passwordResetOtp.findFirst({
      where: {
        phone,
        usedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, status: true, tokenVersion: true } },
      },
    });

    if (!otpRecord) {
      throw AppError.badRequest("Invalid or expired verification code. Please request a new OTP.");
    }

    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      await prisma.passwordResetOtp.update({
        where: { id: otpRecord.id },
        data: { usedAt: now },
      });
      throw AppError.badRequest("Too many failed attempts. This code is now invalid. Please request a new OTP.");
    }

    // Verify hash
    const isValid = verifyOtpHash(cleanOtp, otpRecord.otpHash);

    if (!isValid) {
      const updatedAttempts = otpRecord.attempts + 1;
      const remainingAttempts = Math.max(0, otpRecord.maxAttempts - updatedAttempts);

      await prisma.passwordResetOtp.update({
        where: { id: otpRecord.id },
        data: {
          attempts: updatedAttempts,
          ...(remainingAttempts === 0 ? { usedAt: now } : {}),
        },
      });

      if (remainingAttempts === 0) {
        throw AppError.badRequest("Too many failed attempts. This code is now invalid. Please request a new OTP.");
      }

      throw AppError.badRequest(
        `Invalid verification code. You have ${remainingAttempts} attempt(s) remaining.`
      );
    }

    // Mark OTP used
    await prisma.passwordResetOtp.update({
      where: { id: otpRecord.id },
      data: { usedAt: now },
    });

    // Hash new password using existing password hasher
    const passwordHash = await hashPassword(input.newPassword);

    // Atomically update password and increment tokenVersion to invalidate all existing sessions
    await prisma.user.update({
      where: { id: otpRecord.userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    });

    logger.info(`[PasswordRecovery] Password successfully reset for user ${otpRecord.userId}; sessions invalidated.`);

    return {
      success: true,
      message: "Password has been successfully reset. Please log in with your new password.",
    };
  },
};
