"use strict";
// A single shared PrismaClient instance for the whole app.
//
// Why a singleton: ts-node-dev / any hot-reload tool re-executes modules on
// every file change. Without this pattern, each reload would create a brand
// new PrismaClient (and a new DB connection pool), eventually exhausting
// Postgres's max connections. Caching the instance on `global` in dev avoids
// that, while production just creates one instance normally.
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const client_1 = require("@prisma/client");
const env_1 = require("./env");
exports.prisma = global.__prisma__ ??
    new client_1.PrismaClient({
        log: env_1.isProduction ? ["error", "warn"] : ["error", "warn", "query"],
    });
if (!env_1.isProduction) {
    global.__prisma__ = exports.prisma;
}
