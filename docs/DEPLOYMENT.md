# Deployment

## Free-tier target

The requested target is Vercel Hobby for a non-commercial preview. The Next.js frontend and Express API can be separate Vercel projects, with the API hosted as a Vercel Function from `backend/src/index.ts`. A Neon free PostgreSQL database is the candidate database. Queue state is database-backed; request reads and supplier incoming-request polls trigger dispatch backfill without a persistent timer. `backend/src/runtime-server.ts` remains available for local/container operation.

Vercel's current Terms restrict Hobby use to personal or non-commercial use. This free deployment cannot be used for a commercial booking service. Vercel Hobby usage limits also apply; free resources can be paused/throttled when quotas are reached. Review [Hobby plan limits](https://vercel.com/docs/plans/hobby) and [Vercel Terms](https://vercel.com/legal/terms) before public use. A paid commercial deployment requires a plan change; no chargeable service has been created.

Neon `free_v3 (Free)` is provisioned through the Vercel Marketplace for `jalseva-db` at $0. Provider compute, storage, and transfer quotas still apply and can change. The provisioned database is in AWS `us-east-1`; the Vercel API function runs in `iad1`. This is a free-tier setup, not a capacity guarantee. Review [Neon's free-plan announcement](https://neon.com/blog/neon-free-plan-1-gb-per-project) and the provider dashboard before storing real customer data.

## Provider layout

The additive FIFO migration creates ETA notification-threshold state and a durable cursor for request-driven dispatch batches. It was applied to Production on 2026-10-14 after isolated database regression checks.

- Frontend: Vercel project `web`, built from `web/`; `web/vercel.json` configures Next.js build and security headers. Production alias `https://web-five-amber-51.vercel.app` returns HTTPS 200, and `/register` returns 200. Its API base variable is the backend origin without `/api` because API client paths include that prefix.
- API: Vercel project `backend`, built from `backend/`; the Express handler is exported from `src/index.ts`. `backend/vercel.json` installs dev dependencies for TypeScript builds, generates Prisma Client, and compiles the API. `NODE_ENV`, exact `CLIENT_ORIGIN`, separate JWT secrets, and Neon Marketplace variables are configured for Production. Alias `https://backend-xi-two-99.vercel.app` returns HTTPS 200 from `/api/health`, including a database query.
- Database: Neon PostgreSQL `free_v3 (Free)` Marketplace resource `jalseva-db`, connected to backend Production. The integration manages pooled `DATABASE_URL` for runtime and `DATABASE_URL_UNPOOLED` for migrations. Do not copy either value into source files or chat. No PostGIS is required; matching uses bounded candidate queries and Haversine distance in application logic.
- Database changes: Prisma migrations have been applied using the unpooled URL. Migrations apply pending schema changes without resetting the database. Do not point this deployment at the reference project's database.

The FIFO queue/availability migration `20261014230000_durable_fifo_availability` is additive and was applied to Production on 2026-10-14. It adds supplier availability, notification deduplication keys, and a queue lookup index. Existing suppliers defaulted to inactive after migration and must explicitly go active; this does not modify existing orders or payment rows. Requests remain in `SEARCHING` until accepted or customer-cancelled. Default service hours are daily 06:00Ã¢Â€Â“22:00 `Asia/Kolkata`, configurable with `SERVICE_TIME_ZONE`, `SERVICE_OPEN_HOUR`, and `SERVICE_CLOSE_HOUR`.

The lookup seed is additive/idempotent: it upserts only baseline `6000 L` and `Drinking/Potable` values and does not delete or deactivate existing rows. After deploying this version, run `cmd.exe /d /c "vercel env run -e production -- npm run prisma:seed"` from `backend/` to ensure those baseline values exist in Neon. Public options hide legacy lookup values until an approved active tanker supplies them; suppliers can use admin-configured active values to register a tanker.
- CORS: exact production frontend origin only. A changing preview deployment has a different origin and needs an explicitly configured preview API environment; do not use a broad `*.vercel.app` credentialed CORS rule. Production refresh cookies use `SameSite=None; Secure` to support browser fetches from the separate Vercel frontend/API subdomains; local HTTP development uses `SameSite=Lax`.

## Required environment variables

API Vercel project: `NODE_ENV=production`, `CLIENT_ORIGIN=https://<frontend>.vercel.app`, `DATABASE_URL=<Neon pooled URL>`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. The match radius defaults to 6 km; set `SEARCH_RADIUS_KM` only when intentionally changing the server-side service area (valid range greater than 0 through 100 km). Generate unrelated random secrets (at least 32 bytes) and enter them directly in provider settings. Optional controls are documented in `backend/.env.example`.

Frontend Vercel project: `NEXT_PUBLIC_API_URL=https://<api>.vercel.app` (no `/api` suffix). The production build fails if this is missing because a localhost fallback would direct visitors to their own devices. Never place server secrets in `NEXT_PUBLIC_*` variables.

The current source brand is Nirmala Water Supplier (NWS). Backend matching defaults to 6 km; set `SEARCH_RADIUS_KM` in the API project's Production environment only when intentionally changing the service radius. Do not configure a separate frontend radius; customer copy is location-based and dynamic availability reasons come from the backend.

## First permanent admin account

Admin identity is phone-primary, matching customer/supplier authentication. The supported local bootstrap CLI creates an ADMIN directly; public registration remains restricted to CUSTOMER and SUPPLIER. The CLI normalizes an Indian number to E.164 and stores no email (`email = null`). There is no phone OTP or ownership-verification implementation. Before running it, the owner must confirm the number is theirs and control the terminal; this confirmation is operational and must not be described as application OTP verification. The bootstrap action does not itself verify phone ownership.

From `backend/`, build the CLI and run it against the explicitly verified database. Supply these environment variables in a protected local process environment (do not put secrets in chat, source control, shell history, or a committed `.env` file):

- `DATABASE_URL` â€” connection string for the database being initialized; verify its Neon project/database identity before running.
- `BOOTSTRAP_ADMIN_PHONE` â€” owner's phone number (Indian 10-digit input or international format; normalized to E.164).
- `BOOTSTRAP_ADMIN_PASSWORD` â€” unique password, 8â€“72 characters.

```powershell
npm run build:admin
npm run create-admin
```

The CLI rejects invalid or already-registered phone numbers, hashes the password, sets the role to ADMIN, and does not log the phone or password. It is a privileged local operation, not a public endpoint. Then sign in with the phone number and password and verify ADMIN authorization; test customer/supplier sessions remain forbidden from admin APIs. Legacy email login remains available only to existing accounts whose phone field is still null. No OTP is sent or claimed by this flow.

The older temporary `ADMIN_BOOTSTRAP_TOKEN` endpoint is also phone-primary and remains disabled unless that secret is deliberately configured. Do not enable it as a shortcut; the local CLI above is the documented bootstrap path. Historical deployment notes below this section are retained for audit context only.
## Cloudinary image uploads

Production image upload is inactive until the owner adds `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to the backend Vercel project's Environment Variables. Obtain these from the official Cloudinary console and enter them directly in Vercel; do not send them in chat or add them to `.env` in this repository. Select Production (and Preview only if needed), save, then redeploy the backend. Confirm a supplier can upload a JPEG/PNG/WebP image for their own tanker and that the saved image renders. API secrets stay server-side.

## OpenStreetMap usage

The app uses Leaflet and the public OpenStreetMap tile service with attribution. This community tile service has no SLA and is not a high-traffic commercial tile plan. Follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/), including attribution/cache rules. No public geocoder is called; free-form address text is a delivery landmark, not a search result. Supplier GPS sharing uses browser foreground location only and requires the supplier's explicit opt-in.

## Local CLI deployment sequence

1. Install the official CLI if needed: `npm install --global vercel`.
2. Authenticate with the official browser flow: `vercel login`; verify with `vercel whoami`.
3. In `web/`, deploy a preview with `vercel deploy`; configure the frontend environment variables, then deploy production with `vercel deploy --prod` only after the preview is verified.
4. In `backend/`, link a separate Vercel project, set the API environment variables in the Vercel dashboard, deploy, then run migrations and seed using the secure database URL stored in the local shell (never in chat or tracked files).
5. Update the frontend's `NEXT_PUBLIC_API_URL` to the API URL and redeploy it. Set the API `CLIENT_ORIGIN` to the frontend origin and redeploy the API.
6. Verify HTTPS frontend and `/api/health`, then smoke-test auth, booking, supplier workflow, and role checks using synthetic accounts.

Vercel CLI authentication and Neon authorization are verified. `jalseva-db` was provisioned with the `$0` Free plan and connected to backend Production. Existing migrations, production deployment, API health, and synthetic API/browser workflows have completed successfully. No database URL or password should be placed in this repository or shared in chat.

## Free-tier capacity and recovery

This setup is a preview, not a verified 10,000-concurrent-user production system. Vercel Function concurrency can scale, but the app's in-memory rate limiter is per warm function instance and is not globally coordinated; Prisma connection pooling and Neon free compute are practical bottlenecks. Keep the pooled Neon URL, constrain per-instance DB connections, and run only safe load tests against an isolated database. A production capacity claim needs measured load testing and likely managed pooled database capacity beyond free limits.

Rollback by promoting the previous Vercel deployment. Database migrations are additive; roll back application code first, then apply a forward corrective migration rather than deleting data. Take provider backups before any schema/data recovery operation.


### 2026-10-14 NWS deployment verification

Both Vercel production deployments completed Ready. Stable aliases: frontend https://web-five-amber-51.vercel.app; API https://backend-xi-two-99.vercel.app. Read-only live checks confirmed frontend routes and NWS favicon return 200, API health succeeds, and public options are limited to 6000 L and Drinking/Potable. Isolated backend/browser workflow results are recorded in `docs/PROGRESS.md`; these checks do not constitute production authenticated booking or a multi-instance load test.

## 2026-10-14 administrator bootstrap status

The corrected backend deployment `dpl_9LWREFo2Qt9rDYqK94z8PsYBY1T2` is Ready at `https://backend-xi-two-99.vercel.app`. Production currently has zero ADMIN-role accounts, and `ADMIN_BOOTSTRAP_TOKEN` is absent. The focused bootstrap tests (4/4) and backend build passed. The local masked credential prompt is awaiting owner input; no account creation has been attempted in this run. After credential entry, the temporary token removal and cleanup deployment must both succeed before claiming completion.


## Current production database target

Production now targets Neon database 
nws_prod_20261019 in project jalseva-db, on its main branch. The backend reads the pooled connection from the sensitive Production-only NWS_PRODUCTION_DATABASE_URL; the original Marketplace-managed DATABASE_URL remains the rollback target. Post-release checks on 2026-10-23 confirmed 19 users, 3 tankers, and all 18 repository migrations applied in this database. Never copy either connection URL into source files or chat.

## Early launch configuration & release hardening status

### 1. One tanker per supplier rule & production migration diagnostic
- **Product Rule:** One tanker per supplier account is strictly enforced across UI, API, and Database schema (`tankers_supplierId_key` UNIQUE constraint).
- **Future Fleet Architecture:** Documented in [docs/ARCHITECTURE_DECISIONS.md](file:///C:/Users/dell/Downloads/JalSeva/docs/ARCHITECTURE_DECISIONS.md). Multi-tanker fleet management will evolve to `Supplier Organization â†’ Drivers â†’ Tankers`, binding order dispatch, geolocation tracking, and operational permissions to individual driver-tanker assignments rather than the supplier user account.
- **Production Target Reconciliation:** The active backend uses the production-only `NWS_PRODUCTION_DATABASE_URL` override. Current read-only checks found no duplicate supplier groups in `nws_prod_20261019`; the separate Marketplace database `neondb` has duplicates and must not be used as the app migration target. Earlier production conflict notes were inconsistent with the current query and have been superseded.
- **Fail-Safe Migration Behavior:** Migration `20261020120000_one_tanker_per_supplier` includes a preflight validation block that inspects `tankers` for duplicate `supplierId`s. If any duplicates exist, it immediately raises an exception with exact diagnostic details (`supplierId <UUID> (<N> tankers)`) and aborts the transaction before applying the unique index.
- **Migration Safety:** Create a current recoverable backup and rehearse migrations on a clone of the exact app database before applying them. The checked-in migration runner now validates the target database name and rejects pooled endpoints.

### 2. Scheduled delivery processing launch dormancy
- **Feature Flag Disabled:** `ENABLE_SCHEDULED_DELIVERIES=false` (default). Scheduled delivery endpoints reject new schedule creation with HTTP 400 (`Scheduled delivery processing is currently disabled for launch. Please use on-demand booking.`). Background runner `processDueSchedules` immediately returns 0 processed occurrences without evaluating schedules.
- **No Cron Configuration:** No external cron provider or `INTERNAL_CRON_SECRET` is configured for launch.
- **UI Dormancy:** The marketing homepage, booking wizard, and customer orders screens do not advertise scheduled deliveries. The booking wizard locks delivery mode to "INSTANT", and the orders page displays a launch notice banner directing customers to on-demand bookings while preserving existing schedule history.

### 3. Booking latency status & environment distinctions
- **Booking Latency:** Under local 100 concurrent requests benchmark, client p95 is 3.47â€“5.60 seconds. The release performance gate of p95 < 2.0s is **NOT PASSED** and remains an acknowledged launch limitation.
- **Environment Clarification:** All benchmark and E2E regression tests were performed exclusively against the isolated local Docker stack (`water-tanker-standalone-*` at `http://localhost:3101` and `http://localhost:4101`). These local test results must not be conflated with cloud staging or production environments. Production database and Vercel environments were strictly read-only inspected without data alteration or code deployments.


## October 23, 2026 non-commercial demo release

The owner confirmed the application is currently a non-commercial demo. The existing Vercel Hobby projects were deployed without upgrading the plan or enabling scheduled deliveries.

- Neon `nws_prod_20261019`: applied the three pending additive migrations (`20261021200000_profiles_and_scheduling`, `20261022210000_user_token_version`, `20261023023000_customer_supplier_ux_improvements`). Post-check: 18/18 migrations applied; 19 users and 3 tankers remain; Prisma schema is up to date.
- A retained Neon rehearsal clone had the same pre-migration user/tanker counts and successfully applied all 18 migrations. This is clone-based rehearsal/recovery evidence, not a physical dump or completed restore drill.
- API deployment `dpl_2ySLztFaXWaRcwZTzTyucEi1URxG` is Ready at `https://backend-xi-two-99.vercel.app`.
- Web deployment `dpl_HJoQxgvvXuwawtsA7yKnFWV6jB8R` is Ready at `https://web-five-amber-51.vercel.app`.
- Read-only smoke checks returned HTTP 200 for the API health and public capacity/water-type endpoints and the web home, login, register, account, and orders routes. The deployed frontend bundles use the production API origin.
- Scheduled delivery processing remains dormant; no cron secret or scheduler was added. No production customer, booking, or order writes were made for smoke testing.
- `npm audit --omit=dev` reported zero production dependency vulnerabilities in both projects. Build logs still reported development/build dependency advisories, and the frontend emitted one existing `addressId` hook dependency warning.
- The local booking p95 at 100 concurrent requests remains a known accepted demo limitation (3.47â€“5.60 seconds). It was not tested in production.
