// Centralized error handler (spec section 26 + rule 10).
//
// Rule: technical errors (Prisma errors, unexpected exceptions, etc) are
// NEVER shown to the client - only a generic message is. The real error is
// always logged server-side. Only AppError (explicitly thrown "operational"
// errors) get their message surfaced to the client.

import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { AppError } from "../utils/AppError";
import { logger } from "../utils/logger";
import { isProduction } from "../config/env";

const GENERIC_MESSAGE = "Something went wrong. Please try again.";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
) {
  // 1. Operational errors we threw on purpose — safe to expose.
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // 2. File upload errors from Multer — map to a clear 400, not a generic 500.
  if (err instanceof multer.MulterError) {
    const messages: Record<string, string> = {
      LIMIT_FILE_SIZE: "Each photo must be under 5MB.",
      LIMIT_FILE_COUNT: "You can upload at most 5 photos at once.",
      LIMIT_UNEXPECTED_FILE: "Unexpected file field in upload.",
    };
    return res.status(400).json({
      success: false,
      message: messages[err.code] ?? "There was a problem with the uploaded file(s).",
    });
  }

  // 3. Known Prisma errors — map a few common ones to sane HTTP codes,
  //    but still never leak the raw Prisma message to the client.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    logger.error("Prisma known error:", err.code, err.message);

    if (err.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "A record with these details already exists.",
      });
    }
    if (err.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Requested resource was not found.",
      });
    }

    return res.status(400).json({ success: false, message: GENERIC_MESSAGE });
  }

  // 4. Zod validation errors that slipped through (defensive; normally
  //    caught by the validate() middleware itself).
  if (err && typeof err === "object" && "issues" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid request data.",
    });
  }

  // 5. Anything else is unexpected — log it in full, never expose it.
  logger.error("Unexpected error:", err);

  return res.status(500).json({
    success: false,
    message: GENERIC_MESSAGE,
    // Stack traces only ever appear outside production, purely for local debugging.
    ...(isProduction ? {} : { debug: err instanceof Error ? err.stack : err }),
  });
}
