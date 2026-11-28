# Water Tanker Platform - Setup Fixes

This archive includes fixes for the first-run Docker setup:

- Backend uses `bcryptjs` instead of native `bcrypt`, avoiding the Windows/Node native-build problem.
- Prisma initial migration is included under `backend/prisma/migrations/`.
- Docker entrypoint checks that migrations exist before running `prisma migrate deploy`.
- Backend Docker build uses `npm install` instead of `npm ci`, because the package lock may need to be refreshed after the bcryptjs dependency change.
- Removed the obsolete Compose `version` field.

## First run

```powershell
copy .env.example .env
docker compose up --build
```

Wait until the backend and database are running. In another PowerShell window:

```powershell
docker compose exec backend npx prisma db seed
docker compose exec backend npm run create-admin -- --email=admin@example.com --password=YourStrongPassword123
```

Then open `http://localhost:3000`.


## Existing database setup
This consolidated build is configured to use the existing PostgreSQL container/network from the supplier-navigation test environment. Start that PostgreSQL container before running this project:

```powershell
docker start water-tanker-platform-supplier-navigation-fixed-postgres-1
```

Then run:

```powershell
docker compose up -d --build
```

The consolidated compose file intentionally does not start a second PostgreSQL container or expose host port 5432. It uses the existing `water-tanker-platform-supplier-navigation-fixed_default` Docker network and the `postgres` DNS alias. Do not run `docker compose down -v` when preserving the existing test database.
