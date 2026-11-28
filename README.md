# Nirmala Water Supplier (NWS)

Nirmala Water Supplier (NWS) is a water tanker marketplace for customers, suppliers, and administrators. It uses Next.js 15.5.24/React 18, an Express/TypeScript REST API, Prisma, and PostgreSQL.

## Project status

Production is deployed on Vercel with Neon PostgreSQL. Frontend: https://web-five-amber-51.vercel.app. API health: https://backend-xi-two-99.vercel.app/api/health. The latest deployment includes a location-first booking flow and server-calculated delivery-window confirmation, and production now targets the clean `nws_prod_20261019` database. That database has the current schema and one admin, but no pricing rules or tankers yet; an admin must configure pricing and suppliers must add fleet before bookings can be placed. The prior production database URL remains configured as a rollback fallback. Tanker photo uploads need owner-configured Cloudinary credentials. Vercel Hobby is for personal/non-commercial use only, and dependency security advisories remain unresolved. See [docs/PROGRESS.md](docs/PROGRESS.md) for test evidence and limits.

## Features

- Customer and supplier registration/login, refreshable cookie sessions, profiles, and role-protected dashboards.
- Saved delivery addresses (maximum three), map pin selection, optional browser GPS, service-location matching, tanker browsing and direct booking.
- Nearby requests match approved/active suppliers and eligible tankers inside 6 km. Customer choices start at 6,000 L and drinking water; other active choices require approved tanker inventory. Supplier acceptance is transactional with one winner.
- Supplier order lifecycle, GPS-checked delivery completion, customer cancellation of eligible orders, status history, and opt-in foreground GPS sharing for active deliveries.
- Cash/Online method tracking. There is no payment gateway: payment remains pending until the assigned supplier confirms receipt.
- Admin review of suppliers and tankers, management views, lookups, and operational statistics.
- Ratings, in-app notifications, tanker photos (Cloudinary configuration required), health checks, rate limits, and audit history. Map tiles use OpenStreetMap with attribution; there is no geocoder or place search.

## Requirements

- Node.js 20+ and npm.
- PostgreSQL 16+ or Docker Desktop with a working Docker Engine.
- PowerShell on Windows for the documented commands.

## Local setup (isolated database)

Copy `.env.example` to `.env` and provide distinct random JWT secrets and a strong PostgreSQL password. Do not commit `.env`.

```powershell
Copy-Item .env.example .env
# Edit .env and replace the placeholder credentials/secrets.
docker compose -f docker-compose.standalone.yml up -d --build
docker compose -f docker-compose.standalone.yml exec backend npm run prisma:seed
Invoke-RestMethod http://localhost:4000/api/health
```

Open http://localhost:3000. The standalone Compose project provisions its own named database volume. Never run database reset commands against data you care about.

Create a local admin only when needed for admin workflow testing, using locally managed environment variables and the bootstrap script in `backend/`. Production admin setup is documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#first-permanent-admin-account).

For local development without Docker, install backend and web dependencies with `npm ci`, configure `backend/.env` and `web/.env.local` from their `.env.example` files, then follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#local-development). Apply schema changes with `npm run prisma:deploy` against a disposable development database.

## Checks

```powershell
Push-Location backend
npm ci
npm run prisma:generate
npm run typecheck
npm test -- --runInBand
npm run build
Pop-Location

Push-Location web
npm ci
npm run typecheck
npm run build
Pop-Location

Push-Location e2e-playwright
npm ci
npm run test:raw
Pop-Location
```

Database migrations and full local browser journeys need the isolated local stack. See [docs/TEST_STRATEGY.md](docs/TEST_STRATEGY.md) for completed checks and what they do not prove.

## Documentation

- [Feature inventory](docs/FEATURE_INVENTORY.md) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/ARCHITECTURE_DECISIONS.md)
- [Database schema](docs/DATABASE_SCHEMA.md) · [API contracts](docs/API_CONTRACTS.md) · [Security](docs/SECURITY.md)
- [Scalability/capacity](docs/SCALABILITY_AND_CAPACITY.md) · [Test strategy](docs/TEST_STRATEGY.md)
- [Deployment](docs/DEPLOYMENT.md) · [Operations/rollback](docs/OPERATIONS_AND_ROLLBACK.md) · [Known issues](docs/KNOWN_ISSUES.md)
- [Progress](docs/PROGRESS.md)

