import { UserRole } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { hashPassword, comparePassword } from "../utils/password";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  AccessTokenPayload,
} from "../utils/jwt";
import {
  RegisterInput,
  LoginInput,
  UpdatePhoneInput,
  ChangePasswordInput,
  UpdateProfileInput,
} from "../validators/auth.validators";
import { normalizePhoneNumber } from "../utils/phone";
import { uploadImage, deleteImage } from "./image.service";

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

// Never return the passwordHash (or anything else sensitive) to the client.
// This shape is what every auth response exposes about the user.
export interface SafeUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  avatarUrl?: string | null;
  name?: string | null;
  businessName?: string | null;
  verificationStatus?: string | null;
}

function toSafeUser(user: {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  avatarUrl?: string | null;
  customerProfile?: { name: string } | null;
  supplierProfile?: { businessName: string; verificationStatus?: string | null } | null;
}): SafeUser {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    name: user.customerProfile?.name ?? null,
    businessName: user.supplierProfile?.businessName ?? null,
    verificationStatus: user.supplierProfile?.verificationStatus ?? null,
  };
}

function issueTokens(payload: AccessTokenPayload): AuthTokens {
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken(payload),
  };
}

export async function registerUser(
  input: RegisterInput
): Promise<{ user: SafeUser } & AuthTokens> {
  const phone = normalizePhoneNumber(input.phone);
  if (!phone) throw AppError.badRequest("Enter a valid phone number with country code.");
  const email = input.email?.trim() ? input.email.trim().toLowerCase() : null;
  const existingPhone = await prisma.user.findUnique({ where: { phone } });
  if (existingPhone) throw AppError.conflict("An account with this phone number already exists.");
  if (email && await prisma.user.findUnique({ where: { email } })) throw AppError.conflict("An account with this email already exists.");

  const passwordHash = await hashPassword(input.password);

  // User + role-specific profile are created together atomically: either
  // both succeed or neither does. Without this, a crash between the two
  // writes could leave a User with no CustomerProfile/SupplierProfile.
  let user: Awaited<ReturnType<typeof prisma.user.findUnique>>;
  try {
    user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        email,
        phone,
        passwordHash,
        role: input.role,
      },
    });

    if (input.role === "CUSTOMER") {
      await tx.customerProfile.create({
        data: { userId: createdUser.id, name: input.name },
      });
    } else {
      await tx.supplierProfile.create({
        data: { userId: createdUser.id, businessName: input.name },
      });
    }

    return createdUser;
    }, { maxWait: 5000, timeout: 15000 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw AppError.conflict("An account with this phone number or email already exists.");
    }
    throw error;
  }

  const tokens = issueTokens({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
  return { user: toSafeUser(user), ...tokens };
}

export async function loginUser(input: LoginInput): Promise<{ user: SafeUser } & AuthTokens> {
  const identifier = input.identifier ?? input.phone ?? input.email ?? "";
  const phone = normalizePhoneNumber(identifier);
  const isEmail = !phone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier);
  let user = phone
    ? await prisma.user.findUnique({ where: { phone } })
    : isEmail
      ? await prisma.user.findUnique({ where: { email: identifier.toLowerCase() } })
      : null;
  // Email sign-in is a transition path only for legacy accounts that have
  // not yet supplied a phone number. New accounts sign in by phone.
  if (isEmail && user?.phone) user = null;

  // Deliberately the SAME error whether the email doesn't exist or the
  // password is wrong. A different message for each would let an attacker
  // enumerate which emails are registered.
  if (!user) {
    throw AppError.unauthorized("Invalid phone number or password.");
  }

  const passwordMatches = await comparePassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw AppError.unauthorized("Invalid phone number or password.");
  }

  if (user.status === "SUSPENDED") {
    throw AppError.forbidden("This account has been suspended. Please contact support.");
  }

  const tokens = issueTokens({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
  return { user: toSafeUser(user), ...tokens };
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      customerProfile: { select: { name: true } },
      supplierProfile: { select: { businessName: true, verificationStatus: true, isAvailable: true } },
    },
  });
  if (!user) {
    throw AppError.unauthorized("Account no longer exists.");
  }
  return toSafeUser(user);
}

export async function changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.unauthorized("Account no longer exists.");
  if (user.status === "SUSPENDED") throw AppError.forbidden("This account has been suspended. Please contact support.");
  if (!(await comparePassword(input.currentPassword, user.passwordHash))) {
    throw AppError.unauthorized("Current password is incorrect.");
  }
  if (input.currentPassword === input.newPassword) {
    throw AppError.badRequest("New password must be different from current password.");
  }
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      tokenVersion: { increment: 1 },
    },
  });
}

export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<SafeUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { customerProfile: true, supplierProfile: true },
  });
  if (!user) throw AppError.unauthorized("Account no longer exists.");
  if (user.status === "SUSPENDED") throw AppError.forbidden("This account has been suspended. Please contact support.");

  if (user.role === "CUSTOMER" && input.name) {
    await prisma.customerProfile.update({
      where: { userId },
      data: { name: input.name.trim() },
    });
  } else if (user.role === "SUPPLIER" && input.businessName) {
    await prisma.supplierProfile.update({
      where: { userId },
      data: { businessName: input.businessName.trim() },
    });
  }

  return getCurrentUser(userId);
}

export async function updateAvatar(userId: string, buffer: Buffer): Promise<SafeUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.unauthorized("Account no longer exists.");
  if (user.status === "SUSPENDED") throw AppError.forbidden("This account has been suspended. Please contact support.");

  const uploaded = await uploadImage(buffer, "avatars");

  try {
    await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: uploaded.url, avatarPublicId: uploaded.publicId },
    });
  } catch (dbError) {
    try {
      await deleteImage(uploaded.publicId);
    } catch {
      // non-fatal
    }
    throw dbError;
  }

  if (user.avatarPublicId) {
    try {
      await deleteImage(user.avatarPublicId);
    } catch {
      // non-fatal
    }
  }

  return getCurrentUser(userId);
}

export async function updatePhoneNumber(userId: string, input: UpdatePhoneInput): Promise<SafeUser> {
  const phone = normalizePhoneNumber(input.phone);
  if (!phone) throw AppError.badRequest("Enter a valid phone number with country code.");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.unauthorized("Account no longer exists.");
  if (user.status === "SUSPENDED") throw AppError.forbidden("This account has been suspended. Please contact support.");
  if (!(await comparePassword(input.currentPassword, user.passwordHash))) {
    throw AppError.unauthorized("Current password is incorrect.");
  }

  try {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { phone },
      include: {
        customerProfile: { select: { name: true } },
        supplierProfile: { select: { businessName: true, verificationStatus: true, isAvailable: true } },
      },
    });
    return toSafeUser(updated);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw AppError.conflict("An account with this phone number already exists.");
    }
    throw error;
  }
}

export async function refreshAuthTokens(oldRefreshToken: string): Promise<AuthTokens> {
  let payload: AccessTokenPayload;
  try {
    payload = verifyRefreshToken(oldRefreshToken);
  } catch {
    throw AppError.unauthorized("Invalid or expired refresh token.");
  }

  // Re-check the user still exists, isn't suspended, and that tokenVersion matches
  // (invalidates previous sessions if the user changed their password)
  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || user.status === "SUSPENDED" || (user.tokenVersion ?? 0) !== (payload.tokenVersion ?? 0)) {
    throw AppError.unauthorized("Invalid or expired refresh token.");
  }

  // Rotate on every refresh: issuing a brand new refresh token (not reusing
  // the old one) limits how long a stolen refresh token stays useful.
  return issueTokens({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
}
