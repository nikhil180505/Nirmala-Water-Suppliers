# Consolidated Project – Updated Fixes

This package includes the validated fixes selected from the repository review.

## Included
- Prisma mappings for `tanker_requests` and `tanker_request_offers`.
- Dedicated `offerIdParamSchema` for supplier accept/reject routes.
- Batch expiry of a customer's expired SEARCHING requests with one `updateMany`.
- Finite/range coordinate validation without incorrectly rejecting zero coordinates.
- Review creation handles Prisma `P2002` as a friendly duplicate-review conflict.
- Request-status polling backs off from 3s to 6s to 10s.
- Global rate-limit default increased to 1000 requests / 15 minutes to accommodate authenticated polling.
- Secure-context checks added to browser geolocation flows.
- Cloudinary Next.js `remotePatterns` retained.
- Existing request matching and atomic first-accept workflow retained.

## Database setup for the current test environment
The Docker Compose file intentionally does NOT start a second PostgreSQL container.
It connects the backend to the existing PostgreSQL container through:

`water-tanker-platform-supplier-navigation-fixed_default`

The existing PostgreSQL container must be running and must expose the `postgres` network alias.

Start it with:

```powershell
docker start water-tanker-platform-supplier-navigation-fixed-postgres-1
```

Then from this project:

```powershell
docker compose up -d --build
```

Do NOT run `docker compose down -v` if you want to preserve the existing test database.
