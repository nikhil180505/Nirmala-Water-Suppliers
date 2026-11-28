import { Request, Response } from "express";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../utils/asyncHandler";

let lastDbCheck = 0;
let lastDbCheckPromise: Promise<void> | null = null;
const DB_CHECK_CACHE_MS = 1000;

// GET /api/health
// Verifies the API process is up AND can reach the database — useful for
// deployment health checks (and for confirming Step 3 works end to end).
export const getHealth = asyncHandler(async (_req: Request, res: Response) => {
  const now = Date.now();
  if (now - lastDbCheck > DB_CHECK_CACHE_MS) {
    if (!lastDbCheckPromise) {
      lastDbCheckPromise = (async () => {
        try {
          await prisma.$queryRaw`SELECT 1`;
          lastDbCheck = Date.now();
        } finally {
          lastDbCheckPromise = null;
        }
      })();
    }
    await lastDbCheckPromise;
  }

  res.status(200).json({
    success: true,
    message: "API is healthy.",
    timestamp: new Date().toISOString(),
  });
});
