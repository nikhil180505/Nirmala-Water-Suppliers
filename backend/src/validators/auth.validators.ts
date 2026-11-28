import { z } from "zod";
import { normalizePhoneNumber } from "../utils/phone";

// Public registration is intentionally limited to CUSTOMER and SUPPLIER.
// Admin accounts are never self-service — they're created directly in the
// database/by another admin, never through this endpoint.
export const registerSchema = z.object({
  body: z.object({
    email: z.string().trim().email("Enter a valid email address").max(254).transform((value) => value.toLowerCase()).optional().or(z.literal("")),
    phone: z.string().trim().min(1, "Phone number is required").transform((value, context) => {
      const normalized = normalizePhoneNumber(value);
      if (!normalized) context.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid phone number with country code (for example, +91 98765 43210)." });
      return normalized ?? z.NEVER;
    }),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be under 72 characters"), // bcrypt's practical limit
    role: z.enum(["CUSTOMER", "SUPPLIER"]),
    name: z
      .string()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be under 100 characters"),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    identifier: z.string().trim().min(1).refine((value) => Boolean(normalizePhoneNumber(value)) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Enter a valid phone number or legacy email address.").optional(),
    phone: z.string().trim().min(1).refine((value) => Boolean(normalizePhoneNumber(value)), "Enter a valid phone number.").optional(),
    email: z.string().trim().email("Enter a valid phone number or email address").optional(),
    password: z.string().min(1, "Password is required"),
  }).refine((body) => Boolean(body.identifier?.trim() || body.phone?.trim() || body.email?.trim()), { path: ["identifier"], message: "Enter your phone number or legacy email address." })
    .transform((body) => ({ identifier: body.identifier?.trim() || body.phone?.trim() || body.email!.trim(), password: body.password })),
});

export const updatePhoneSchema = z.object({
  body: z.object({
    phone: z.string().trim().min(1, "Phone number is required").transform((value, context) => {
      const normalized = normalizePhoneNumber(value);
      if (!normalized) context.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid phone number with country code (for example, +91 98765 43210)." });
      return normalized ?? z.NEVER;
    }),
    currentPassword: z.string().min(1, "Current password is required"),
  }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters")
      .max(72, "New password must be under 72 characters")
      .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
      .regex(/[a-z]/, "Password must contain at least one lowercase letter")
      .regex(/[0-9]/, "Password must contain at least one number")
      .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character"),
  }),
});

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(100).optional(),
    businessName: z.string().trim().min(2, "Business name must be at least 2 characters").max(100).optional(),
  }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    phone: z.string().trim().min(1, "Phone number is required").transform((value, context) => {
      const normalized = normalizePhoneNumber(value);
      if (!normalized) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid phone number with country code (for example, +91 98765 43210).",
        });
      }
      return normalized ?? z.NEVER;
    }),
  }),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    phone: z.string().trim().min(1, "Phone number is required").transform((value, context) => {
      const normalized = normalizePhoneNumber(value);
      if (!normalized) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid phone number with country code (for example, +91 98765 43210).",
        });
      }
      return normalized ?? z.NEVER;
    }),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Verification code must be exactly 6 digits"),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters")
      .max(72, "New password must be under 72 characters")
      .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
      .regex(/[a-z]/, "Password must contain at least one lowercase letter")
      .regex(/[0-9]/, "Password must contain at least one number")
      .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character"),
  }),
});

export type RegisterInput = z.infer<typeof registerSchema>["body"];
export type LoginInput = { identifier?: string; phone?: string; email?: string; password: string };
export type UpdatePhoneInput = z.infer<typeof updatePhoneSchema>["body"];
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>["body"];
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>["body"];
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>["body"];
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>["body"];
