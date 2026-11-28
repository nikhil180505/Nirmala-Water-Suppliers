import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";

import { env, isProduction } from "./config/env";
import { apiRouter } from "./routes";
import { globalRateLimiter } from "./middleware/rateLimiter";
import { notFoundHandler } from "./middleware/notFoundHandler";
import { errorHandler } from "./middleware/errorHandler";

export function createApp() {
  const app = express();

  if (env.TRUST_PROXY) {
    // Numeric hop count ("1") or a trust value Express understands.
    const hops = Number(env.TRUST_PROXY);
    app.set("trust proxy", Number.isInteger(hops) ? hops : env.TRUST_PROXY);
  }

  // --- Security & parsing middleware ---
  app.use(helmet()); // secure HTTP headers
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  // The frontend is client-routed and may be restored from browser history.
  // Do not let authenticated account, location, booking, or financial API
  // responses be reused from an HTTP cache after logout.
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    next();
  });
  app.use(globalRateLimiter);

  // --- Logging ---
  app.use(morgan(isProduction ? "combined" : "dev", {
    skip: (req) => req.path === "/api/health" || req.path === "/health",
  }));

  // --- Routes ---
  app.use("/api", apiRouter);

  // --- 404 + centralized error handling (must be registered last) ---
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
