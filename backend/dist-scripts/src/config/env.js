"use strict";
// Loads and validates all required environment variables once, at startup.
// If anything required is missing/malformed, the process fails fast with a
// clear message instead of crashing unpredictably later mid-request.
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isProduction = exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
dotenv_1.default.config();
const envSchema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(["development", "test", "production"]).default("development"),
    PORT: zod_1.z.coerce.number().default(4000),
    CLIENT_ORIGIN: zod_1.z.string().url(),
    DATABASE_URL: zod_1.z.string().min(1, "DATABASE_URL is required"),
    JWT_ACCESS_SECRET: zod_1.z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
    JWT_ACCESS_EXPIRES_IN: zod_1.z.string().default("15m"),
    JWT_REFRESH_SECRET: zod_1.z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
    JWT_REFRESH_EXPIRES_IN: zod_1.z.string().default("7d"),
    // Temporary, owner-operated bootstrap gate. Remove it from Vercel after use.
    ADMIN_BOOTSTRAP_TOKEN: zod_1.z.preprocess((value) => value === "" ? undefined : value, zod_1.z.string().min(32).optional()),
    CLOUDINARY_CLOUD_NAME: zod_1.z.string().optional().default(""),
    CLOUDINARY_API_KEY: zod_1.z.string().optional().default(""),
    CLOUDINARY_API_SECRET: zod_1.z.string().optional().default(""),
    // Per user (authenticated) or per IP (anonymous) — see middleware/rateLimiter.ts.
    RATE_LIMIT_WINDOW_MS: zod_1.z.coerce.number().int().positive().default(900000),
    RATE_LIMIT_MAX_REQUESTS: zod_1.z.coerce.number().int().positive().default(1500),
    // Register/login attempts per IP + email per 15 minutes.
    AUTH_RATE_LIMIT_MAX: zod_1.z.coerce.number().int().positive().default(10),
    // Set when running behind a reverse proxy / load balancer that sets
    // X-Forwarded-For (e.g. "1" for one proxy hop). Leave unset for direct
    // Docker port publishing.
    TRUST_PROXY: zod_1.z.string().optional(),
});
const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
    // Intentionally logged directly (not via the app logger) since this runs
    // before the rest of the app — including the logger — is guaranteed ready.
    console.error("❌ Invalid environment configuration:");
    console.error(parsed.error.flatten().fieldErrors);
    process.exit(1);
}
exports.env = parsed.data;
exports.isProduction = exports.env.NODE_ENV === "production";
