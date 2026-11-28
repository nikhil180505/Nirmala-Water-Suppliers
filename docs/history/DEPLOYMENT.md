# Deployment Guide

This covers running the whole platform (PostgreSQL + backend API + web app,
which serves the customer, supplier, and admin experiences) with Docker
Compose.

## Project layout expected

```
your-project/
├── docker-compose.yml   (this file)
├── .env                 (copy from .env.example, fill in real values)
├── backend/              (contents of backend.zip)
└── web/                  (contents of web.zip)
```

Unzip `backend.zip` and `web.zip` into `backend/` and `web/` as siblings of
`docker-compose.yml`.

## Database migrations

The initial Prisma migration is included in this archive under `backend/prisma/migrations/`. You do not need to create a PostgreSQL account or generate the migration manually. Docker Compose creates the local PostgreSQL database and the backend applies the committed migration automatically on startup.

## Running it

```bash
cp .env.example .env
# edit .env: set POSTGRES_PASSWORD, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET,
# and your Cloudinary credentials (see backend/.env.example for where
# to find these — Cloudinary's free tier is enough for development)

docker compose up --build
```

- Web app: http://localhost:3000
- Backend API: http://localhost:4000
- Postgres: localhost:5432 (exposed for convenience; see the comment in
  docker-compose.yml about removing this in a hardened deployment)

## One-time setup after the first successful start

**Seed the lookup tables** (tanker capacities, water types — see
`backend/prisma/seed.ts`, built in backend Step 2):

```bash
docker compose exec backend npx prisma db seed
```

Without this, the supplier "add tanker" form and customer search filters
have no capacity/water-type options to choose from.

**Create the first admin account.** Admin accounts are deliberately not
available through public registration (see
`backend/src/validators/auth.validators.ts` — only `CUSTOMER`/`SUPPLIER`
self-register), so use the CLI script instead:

```bash
docker compose exec backend npm run create-admin -- --email=admin@example.com --password=aStrongPassword123
```

## Health checks

Both `backend` and `web` containers have Docker `HEALTHCHECK`s configured:
- Backend: hits `GET /api/health`, which also verifies the database
  connection (built in backend Step 3) — not just that the process is
  alive.
- Web: hits `/` and checks for a non-5xx response.

## What's NOT covered here

- **TLS/HTTPS termination** — put this behind a reverse proxy (nginx,
  Caddy, Traefik, or your cloud provider's load balancer) in production.
  Cookies from the backend's refresh-token flow are `secure` in production
  mode (`NODE_ENV=production`), so HTTPS is required for login to work at
  all outside local development.
- **A CI/CD pipeline** — this guide covers running the containers, not
  automating builds/deploys on every push.
- **Horizontal scaling / orchestration** (Kubernetes, ECS, etc.) — this
  compose file is for a single-host deployment or local evaluation.
- **Backups** — the `postgres_data` volume is durable across container
  restarts but isn't backed up anywhere by this setup.
