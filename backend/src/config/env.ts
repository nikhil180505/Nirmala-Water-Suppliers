// Loads and validates all required environment variables once, at startup.
// If anything required is missing/malformed, the process fails fast with a
// clear message instead of crashing unpredictably later mid-request.

import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  CLIENT_ORIGIN: z.string().url(),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  // Optional runtime override used for the NWS production database cutover;
  // DATABASE_URL remains configured as the rollback target.
  NWS_PRODUCTION_DATABASE_URL: z.string().optional().default(""),

  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  // Temporary, owner-operated bootstrap gate. Remove it from Vercel after use.
  ADMIN_BOOTSTRAP_TOKEN: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(32).optional()
  ),

  // Secret token for automated background scheduler / cron worker invocations.
  INTERNAL_CRON_SECRET: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(16).optional()
  ),

  // Feature flag for automated background delivery schedule processing.
  // Disabled by default for launch; scheduled deliveries must not be processed without a configured cron trigger.
  ENABLE_SCHEDULED_DELIVERIES: z.preprocess(
    (value) => value === "true" || value === true,
    z.boolean().default(false)
  ),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),

  // Per user (authenticated) or per IP (anonymous) — see middleware/rateLimiter.ts.
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(1500),
  // Register/login attempts per IP + email per 15 minutes.
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  REQUEST_OFFER_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),

  // Set when running behind a reverse proxy / load balancer that sets
  // X-Forwarded-For (e.g. "1" for one proxy hop). Leave unset for direct
  // Docker port publishing.
  TRUST_PROXY: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Intentionally logged directly (not via the app logger) since this runs
  // before the rest of the app — including the logger — is guaranteed ready.
  console.error("❌ Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
