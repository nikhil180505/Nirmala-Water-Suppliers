import path from "path";
import dotenv from "dotenv";

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.join(__dirname, "../.env") });
}

// Jest runs before any .env is loaded, and src/config/env.ts validates the
// environment at import time (exiting the process if anything required is
// missing). Provide safe, test-only values so service modules can be
// imported. Real values set in the shell still take precedence.
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/water_tanker?schema=public";
process.env.JWT_ACCESS_SECRET = "test-access-secret-at-least-16";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-at-least-16";
process.env.ENABLE_MOCK_WHATSAPP = process.env.ENABLE_MOCK_WHATSAPP ?? "true";
