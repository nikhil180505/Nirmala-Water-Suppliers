# Architecture

## Runtime layout

```text
Browser -- HTTPS --> Next.js 15.5.24 / React 18 frontend
   |                   |
   +-- HTTPS API ------+--> Express / TypeScript REST API
                                | Prisma
                                +--> PostgreSQL 16
```

The frontend uses the Next.js App Router, React, TypeScript, Tailwind, and feature-oriented components. The API uses Express, TypeScript, Zod validation, JWT/cookie authentication, role middleware, controller/service/repository layers, and Prisma. PostgreSQL stores users, suppliers, tankers, requests, orders, payment state, notifications, and audit history.

## Deployable entry points

- `web/` is a separate Next.js project. Vercel builds the standard Next output; the Docker image uses Next standalone output.
- `backend/src/runtime-server.ts` starts the persistent Express process used by local/container hosting. Queue state is persisted in PostgreSQL and correctness does not depend on an in-process timer.
- `backend/src/index.ts` exports the same Express app for Vercel Functions. The request path does not depend on a persistent process: customer request reads expire overdue requests, supplier incoming-offer queries hide overdue requests, and acceptance validates `expiresAt` inside the order transaction.
- PostgreSQL is isolated in the standalone local Compose stack. For the free deployment target, a managed pooled PostgreSQL service is required; provider capacity and persistence limits must be reviewed before relying on it.

## Request flow and trust boundaries

Browser inputs are validated by UI controls and again by API Zod schemas. Authentication middleware validates access tokens; role checks protect routes; services enforce ownership and workflow rules; repositories perform Prisma queries. The database enforces unique keys, foreign keys, indexes, and transactional state changes. Browser state is never authorization evidence.

The frontend calls the REST API directly. `NEXT_PUBLIC_API_URL` is embedded at build time; CORS allows the exact configured browser origin and refresh uses secure HTTP-only cookies in production. Production origins must use HTTPS. Do not use broad credentialed CORS patterns for arbitrary preview deployments.

Customer location-selection context (pin, capacity, water type, landmark) is kept in tab-scoped `sessionStorage` across the login redirect and request page refresh. Coordinates are not put into the URL. Active-order GPS is stored in a separate `OrderLiveLocation` row and only returned to the order's customer and assigned supplier; terminal order transitions disable and clear coordinates. Supplier GPS is foreground-only and client updates are throttled. In-app notifications are persisted and read only by their owning user.

## State and capacity

The deployed API is stateless apart from per-invocation in-memory rate-limit buckets. These buckets are not globally coordinated across Vercel instances; a shared limiter would be needed for abuse protection at scale. Prisma should use the database provider's pooled connection endpoint and a conservative per-instance connection limit. Current nearby matching filters eligible capacity/type/supplier candidates and computes Haversine distance in the application; a PostGIS radius query is a future optimization if the candidate set grows.

Vercel Hobby and free database tiers are suitable only for a non-commercial preview and have quotas, sleep/compute/connection limitations depending on the selected database. No 10,000-concurrent-user capacity claim is established. See [SCALABILITY_AND_CAPACITY.md](SCALABILITY_AND_CAPACITY.md).

## Operations

Health endpoint: `GET /api/health` checks PostgreSQL connectivity. Security headers, request logging, rate limits, structured application errors, and audit records are configured in the API. There is no configured payment gateway, map/geocoding provider, external notifications, or production error-monitoring service. See [SECURITY.md](SECURITY.md), [DEPLOYMENT.md](DEPLOYMENT.md), and [OPERATIONS_AND_ROLLBACK.md](OPERATIONS_AND_ROLLBACK.md).
