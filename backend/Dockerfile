# syntax=docker/dockerfile:1

# ---- deps: install all dependencies (incl. dev, needed to build) ----
FROM node:20-alpine AS deps
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- builder: generate the Prisma client and compile TypeScript ----
FROM node:20-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build && npx tsc -p tsconfig.seed.json && npx tsc -p tsconfig.admin.json

# ---- prod-deps: production-only dependencies (smaller than deps stage) ----
FROM node:20-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---- runner: the actual image that ships ----
FROM node:20-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001

COPY --from=prod-deps /app/node_modules ./node_modules
# The generated Prisma client (including its query engine binary) lives
# outside prod-deps' node_modules since prod-deps never ran `prisma
# generate` — copied here from the builder stage instead, layered on top.
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-seed ./dist-seed
COPY --from=builder /app/dist-scripts ./dist-scripts
COPY --from=builder /app/prisma ./prisma
COPY package.json ./
COPY docker-entrypoint.sh ./

RUN chmod +x docker-entrypoint.sh && chown -R nodejs:nodejs /app

USER 1001:1001

EXPOSE 4000

# Uses the health check endpoint built in backend Step 3 — verifies both
# the process AND the database connection are up, not just that the port
# is open.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "require('http').get('http://localhost:4000/api/health',(r)=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/runtime-server.js"]
