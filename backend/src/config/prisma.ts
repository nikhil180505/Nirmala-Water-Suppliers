// A single shared PrismaClient instance for the whole app.
//
// Why a singleton: ts-node-dev / any hot-reload tool re-executes modules on
// every file change. Without this pattern, each reload would create a brand
// new PrismaClient (and a new DB connection pool), eventually exhausting
// Postgres's max connections. Caching the instance on `global` in dev avoids
// that, while production just creates one instance normally.

import { PrismaClient } from "@prisma/client";
import { env, isProduction } from "./env";

declare global {
  // eslint-disable-next-line no-var
  var __prisma__: PrismaClient | undefined;
}

function getDatabaseUrl(): string {
  const rawUrl = env.NWS_PRODUCTION_DATABASE_URL || env.DATABASE_URL;
  if (!rawUrl) return rawUrl;
  if (!rawUrl.includes("connection_limit=")) {
    const separator = rawUrl.includes("?") ? "&" : "?";
    return `${rawUrl}${separator}connection_limit=70`;
  }
  return rawUrl;
}

export const prisma =
  global.__prisma__ ??
  new PrismaClient({
    datasources: { db: { url: getDatabaseUrl() } },
    log: process.env.ENABLE_PRISMA_QUERY_LOGS === "true" ? ["error", "warn", "query"] : ["error", "warn"],
  });

if (!isProduction) {
  global.__prisma__ = prisma;
}
