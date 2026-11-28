# Progress

Updated: 2026-10-14

## Completed

- Verified the workspace and inspected the reference project read-only. Copied the application, migrations, tests, and safe documentation while excluding environment files, dependencies, build artifacts, and prior QA output.
- Initialized Git in JalSeva. Staging was attempted for a checkpoint commit but Windows denied writes to `.git/index` because the supplied filesystem policy exposes `.git` as read-only; no commit has been created.
- Wrote the feature inventory, architecture/decisions, database/API/security/scalability/test/deployment/operations/known-issues documentation.
- Rebranded the site header, footer, and metadata to JalSeva; upgraded Next.js to 15.5.24; added lint configuration, Vercel frontend configuration, a Vercel Functions Express entry, and Railway container config for possible later use.
- Replaced the copied default Docker Compose config that referenced the reference project's external network with an isolated JalSeva-only PostgreSQL stack. Current validation uses a distinct Compose project and ports 4101/3101; the reference containers/database were not modified.
- Verified `vercel whoami` in the authorized execution context: `nikhilji7974-2730` (Vercel CLI 63.1.2). Team/project listing failed because the environment proxy returned `ECONNREFUSED 127.0.0.1:9`; team-scoped deployments nevertheless succeeded.
- Created Vercel projects `web` and `backend` under the active Hobby team. At the initial deployment, `/api/health` failed because the database URL was absent; the final verified deployment status is recorded below.
- Added `NODE_ENV`, exact frontend `CLIENT_ORIGIN`, and separate generated JWT secrets to backend Production. Added the frontend API URL. These values were configured without printing secret values; the database and migrations were completed in the final follow-up below.
- Redeployed the frontend to production after configuring the API URL. The stable alias remains `https://web-five-amber-51.vercel.app`; the new build generated 19 routes and `/register` returned HTTPS 200. The deployed JavaScript now points to the deployed API rather than localhost.
- At this initial stage, public API `/api/health` returned `FUNCTION_INVOCATION_FAILED` (500) without `DATABASE_URL`; signup and booking were not functional. This was resolved and verified in the final follow-up below.
- The initial Neon provisioning attempt required account-owner Marketplace terms acceptance. The owner later accepted and Neon was provisioned on the free plan, as recorded below.
- Vercel's deployment output lists `vercel_authentication` protection, but an unauthenticated HTTPS GET of the frontend alias returned 200. Public page content and API connectivity still need browser/API verification after environment configuration.
- Gemini review was attempted, timed out after more than three minutes, and was cancelled. No Gemini review is claimed.

## Verified checks

- Backend Prisma generation and TypeScript build: PASS.
- Backend typecheck: PASS.
- Backend Jest: PASS, 10 suites / 203 tests.
- Backend dependency audit: PASS, zero advisories at the last `npm audit` check.
- Backend Jest rerun on 2026-10-14: PASS, 10 suites / 203 tests.
- Frontend typecheck: PASS.
- Frontend lint: PASS.
- Frontend typecheck, lint, and production build rerun on 2026-10-14: PASS; Vercel production build also passed after the API URL was configured.
- Frontend dependency audit: PASS, zero advisories at the last `npm audit` check.
- Docker production images: API and frontend build stages completed successfully (Next.js 15.5.24; 19 pages built). Initial container start hit port conflicts with reference services; the JalSeva stack moved to 4101/3101 without altering reference services.
- Isolated API and frontend checks: `/api/health` returned 200 and a database query succeeded; frontend `/` returned 200.
- Synthetic backend HTTP end-to-end workflow: PASS, 81 checks / 0 failed. Covered auth/RBAC, matching and 25 km exclusion, duplicate requests, accept race, lifecycle transitions, cancellation, expiry, 200 m completion validation, payment/COD state, reviews, and admin dashboard access. All data is in the isolated JalSeva test database.
- Browser checks in Chrome against JalSeva: public homepage and 390 px mobile overflow passed; full customer registration → supplier registration/approval → tanker → location → booking → delivery/payment browser flow passed; admin dashboard/management-page test passed. Four optional customer/supplier smoke tests were skipped because dedicated demo accounts were not configured. The first workflow attempt found a local CORS/URL port mismatch (fixed); the next found an ambiguous header/footer test selector (fixed). Browser diagnostics included expected unauthenticated refresh 401s and pending-supplier 403s, plus aborted navigations; no remaining blocker in the passing full workflow.
- Browser suite rerun on 2026-10-14 against the public frontend: 3 passed (homepage/login navigation, mobile layout, logged-out role guards), 5 skipped because dedicated role accounts are not configured. Full customer/supplier/admin workflow against the isolated local stack passed on retry; the first attempt hit a transient Prisma transaction timeout during supplier registration.
- HTTP API workflow rerun on 2026-10-14 against the isolated local database: PASS, 81 checks / 0 failed. Covered registration, RBAC, 25 km matching, duplicate prevention, concurrent acceptance, status transitions, cancellation, expiry, payment/COD, and admin restrictions.
- Safe local load smoke: 10 simulated VUs for 20 seconds against `GET /api/health` (DB `SELECT 1`): 5,592 requests, 279.6 req/s, p50 30.20 ms, p95 75.61 ms, p99 114.30 ms, 0 errors. This is not a booking benchmark or proof of 10k-user capacity.
- Direct `npm run build` and Playwright invocation inside the sandbox hit process `spawn EPERM`. The Docker production build succeeded for both app services; Playwright succeeded outside the process sandbox because the browser worker could not start inside it.
- Initial Vercel frontend production build: PASS (Next.js 15.5.24; 19 routes generated). Initial API function build: PASS, but runtime health failed until the production database was configured; see final verification below.
- Initial frontend alias and `/register`: HTTPS 200. Initial API health: `FUNCTION_INVOCATION_FAILED` until database provisioning; see final verification below.
- The API's production dependency audit is PASS (0 advisories); Vercel's install audit reported 42 total advisories across development and production dependencies, a discrepancy requiring a complete lockfile audit review before declaring the deployment security review clean.

## Remaining work

- Review and preserve browser/load-test artifacts and their limitations in docs.
- Review and preserve the production E2E artifacts and their limitations.
- Continue monitoring Vercel/Neon free-tier quotas; request no paid upgrades without explicit approval.
- No 10,000-concurrent-user capacity has been proven; the completed load test covered only a lightweight health/read query.
- Review final Git status, keep environment files out, and create a local checkpoint commit.

## Known deployment limits and manual actions

- No pending provider authorization. The account owner accepted Neon Marketplace terms and Vercel provisioned the database using the explicitly listed `free_v3 (Free)` plan.
- Vercel Hobby is free but Vercel terms restrict its use to personal/non-commercial projects. Do not use this free deployment for a commercial booking service.
- Neon project `jalseva-db` is provisioned and connected to the backend Production environment. The pooled and unpooled DB variables are set through the Vercel Marketplace integration; no credentials are stored in this repository.
- Maps/geocoding, live GPS tracking, payment gateway, email/SMS notifications, and Cloudinary uploads remain unconfigured; the UI/API must not claim those external integrations are active.
- Synthetic local E2E records remain in the dedicated JalSeva validation database. Production E2E records were created with unique synthetic run markers and removed after verification. The reference project and database were not touched.

## 2026-10-14 follow-up: signup report, browser workflow, and redeploy

- The public signup page itself returns HTTP 200, but production signup is still blocked by the backend's missing database. Verified again after deployment: the frontend root and `/register` return HTTPS 200; `https://backend-xi-two-99.vercel.app/api/health` still returns HTTP 500. This is not an end-to-end production service yet.
- Fixed a request form initialization race in `web/app/request-tanker/page.tsx`: the customer form now waits until capacities, water types, and saved addresses finish loading, and a stale async response cannot overwrite address state after unmount.
- Repeated the customer/supplier workflow in visible Chrome with separate browser contexts and different geolocations (supplier initially about 700 m from the customer's location). Full registration, supplier approval, tanker, saved locations, direct booking, delivery/payment, nearby request, and cancellation workflow: PASS (1 test).
- Browser audit against local isolated services: public home, mobile width, and logged-out route guards PASS (3); six credential-based cases SKIPPED because this checkout has no dedicated E2E customer/supplier credentials. The full-workflow test creates synthetic customer/supplier accounts and ran with the local synthetic admin.
- Frontend `typecheck`, `lint`, and production build: PASS. Backend `typecheck` and production build: PASS. Backend Jest: PASS, 10 suites / 203 tests. An initial in-sandbox Jest invocation hit process spawn `EPERM`; rerunning with the approved local process execution succeeded.
- Redeployed the tested frontend to Vercel production. Production build completed (19 routes); the deployment alias returned by Vercel was `https://web-qx4xlider-nikhil-choudharys-projects-cd5afb77.vercel.app`. Stable frontend URLs `https://web-five-amber-51.vercel.app/` and `/register` both returned HTTPS 200 after deploy. The Vercel CLI stopped responding after reporting deployment completed/build cache upload, so the CLI command itself was interrupted; live stable URLs were independently checked afterward.
- Public API health was checked after redeploy and remains HTTP 500. No production registration, booking, or database workflow was claimed or tested.
- Vercel install audit during this deploy reported 12 advisories (3 moderate, 9 high) in the frontend install. This differs from the prior local audit and needs dependency-level review; do not describe the deployed dependency set as security-clean.

## 2026-10-14 follow-up: Neon provisioning and live production verification

- Verified Vercel CLI authentication as `nikhilji7974-2730`; verified the Neon integration installation is authorized on the active team. Provisioned `jalseva-db` with the Marketplace plan identified as `free_v3 (Free)`, connected to backend Production. No paid plan/resource was selected. Neon connection values are Vercel-managed environment configuration and were not printed or committed.
- Production DB host reports AWS `us-east-1`. The app's Vercel function runs in the default `iad1` region. This is operationally close to the DB but adds transcontinental latency for users in India; a closer-region migration can be considered later if available within free quotas.
- Pulled the unpooled DB URL into a temporary file outside the workspace, applied all three existing migrations with `prisma migrate deploy`, and removed the temporary file. No reset/drop or destructive migration was run. Safely upserted the default capacity and water-type lookup rows.
- Backend deployment initially exposed two issues: Vercel production install omitted TypeScript dev dependencies, then entrypoint auto-detection selected `src/app.ts`. Fixed the deployment install/build configuration, renamed the internal Express factory and persistent server files to avoid recognized Vercel entrypoint names, and made the serverless entry directly import/export an Express app. The final backend Production deployment is READY and its stable alias is `https://backend-xi-two-99.vercel.app`.
- Corrected frontend Production `NEXT_PUBLIC_API_URL` to the backend origin without a trailing `/api`. The client already adds `/api`; the previous value caused `/api/api/...` 404s. Redeployed the frontend to `https://web-five-amber-51.vercel.app`.
- Production browser testing uncovered a cross-subdomain session issue. Changed production refresh cookies to `SameSite=None; Secure` (local remains `Lax`) and redeployed. The final headed Chrome workflow then passed and restored sessions across page navigations.
- Public verification after the final deployment: frontend `/` and `/register` return HTTPS 200; backend `/api/health` returns HTTP 200 after executing `SELECT 1` against Neon.
- Production API E2E: 78 checks passed, 0 failed. The 60-second request-expiry wait was intentionally skipped; all other registered tests ran, including customer/supplier signup and login, supplier and tanker approval, 25 km matching, booking, concurrent acceptance, status transitions, payment state, cancellation, and role authorization.
- Production headed Chrome E2E: 1 complete workflow passed, 0 application findings. Customer and supplier ran in separate Chrome contexts with separate delivery/service coordinates; the workflow completed registration, approval, booking, delivery/payment, nearby request, and cancellation flows. Temporary admin, customer, supplier accounts, and related test rows were removed using the exact per-run marker. No pre-existing production data was removed.
- No permanent production admin was created; only the random-password test admin was used and then removed. The current secure local bootstrap path is `npm run build:admin` followed by `npm run create-admin` with `DATABASE_URL`, `BOOTSTRAP_ADMIN_PHONE`, and `BOOTSTRAP_ADMIN_PASSWORD` set in a protected local process environment. Phone is primary; legacy email login remains for existing users without a phone. See `docs/DEPLOYMENT.md` for the current procedure and OTP limitation.
- Backend Jest after deployment changes: PASS, 10 suites / 203 tests. Backend typecheck and build: PASS. Final Vercel backend build: PASS. Frontend production Vercel build: PASS (19 routes).
- Reviewed recent Vercel API invocation logs. The final workflow's core API calls completed; expected unauthenticated refresh 401s and the pending supplier's pre-approval 403 were observed. Older logs retain the already-fixed `/api/api` 404 and failed backend deployment attempts. No final deployment startup or database health failure remains.
- Vercel build audit reported 42 backend dependency advisories (9 moderate, 31 high, 2 critical) and 12 frontend advisories (3 moderate, 9 high). These have not been audited to determine reachability or fixed; do not describe the dependency set as security-clean.
- Free-plan implication: the Vercel Marketplace resource uses Neon `free_v3`, with provider quotas and possible throttling/pausing; there is no paid upgrade or custom domain configured. Vercel Hobby is restricted to personal/non-commercial use per provider terms. Do not use the current free deployment for commercial business operation.

## Remaining work / limits

- Map search/geocoding, external email/SMS, Cloudinary uploads, live GPS tracking, and a payment gateway are still unconfigured. COD and supplier-confirmed payment status work; no online card/UPI payment was processed.
- The production API flow used synthetic accounts and records, then removed all run-tagged accounts/related rows. Lookup seed rows (capacity/water types) remain as required application data.
- Initial administrator ownership is a security-sensitive manual action documented in `docs/DEPLOYMENT.md`; no owner password was generated, disclosed, or persisted by this run.
- The test covers measured workflow behavior, not 10,000 concurrent users. Free Vercel/Neon capacity is not validated for that target.
- Review and remediate deployment dependency advisories, configure monitoring/backups as appropriate, and avoid storing real customer data until security review and business hosting requirements are addressed.

## 2026-10-14 finalization: workflow repair and redeployment

- Fixed homepage → request-tanker state handling: the selected map location, address landmark, capacity, and water type persist in tab-scoped session storage across navigation, auth redirect, and refresh. Precise coordinates are not placed in the URL. Address/map edits are reflected in the submitted request.
- A real Chrome run caught a further defect: the homepage showed pin confirmation only for GPS, even when a user selected the map. Fixed the condition to show confirmation whenever coordinates exist. The focused production Chrome regression then passed (1/1); it verified filter/coordinate persistence, redirect to login, and no coordinates in the URL.
- Added/verified Leaflet and OpenStreetMap location selection, attributed tiles, customer order tracking map, and supplier service-location map. Supplier GPS is opt-in and foreground-only, with throttled updates and stale-location indication. Terminal transitions clear coordinates. Free-form address text is a landmark; no geocoder is configured.
- Added in-app notifications for order/status/payment/approval activity, notification ownership and read state, and transaction-coupled event creation. No browser push, email, SMS, or paid payment gateway is configured.
- Upload validation now checks JPEG/PNG/WebP file signatures in addition to declared MIME type. Cloudinary remains server-only and requires owner-supplied Vercel environment values before production uploads can be tested.
- Safely applied the additive production migration for `OrderLiveLocation`; no resets/deletions were used. Neon continues to use pooled runtime connections and unpooled migrations.
- Checks on current source: backend Jest 11 suites / 209 tests PASS; backend typecheck and build PASS; frontend typecheck and lint PASS; frontend optimized production build PASS (20 routes). The first newly added Chrome regression failed because of the pin-confirmation defect; that defect was corrected, then the same production regression passed.
- Production backend deployment is READY at `https://backend-xi-two-99.vercel.app`; authenticated Vercel CLI health check returned `success: true` from `/api/health` after the redeploy. Production frontend deployment is READY at `https://web-five-amber-51.vercel.app`; Vercel build passed and the final focused Chrome workflow passed against that URL.
- Final public HTTPS smoke returned 200 for `/`, `/register`, and direct `/request-tanker` route loads. The production health response returned `{"success":true,"message":"API is healthy."}` through the authenticated Vercel CLI.
- Vercel install audits still report 42 backend advisories (9 moderate, 31 high, 2 critical) and 12 frontend advisories (3 moderate, 9 high). Per instruction, no broad dependency upgrade/audit remediation was attempted. Do not characterize this as security-clean.
- No load test was run against production; the existing local 10-VU health-only smoke is the only performance measurement and does not demonstrate booking capacity or 10,000-user readiness. Docker/test service is not used for a fresh staged workload in this finalization.
- Remaining owner actions: create the permanent production admin using the secure steps below; configure Cloudinary's three server-side environment values in Vercel if tanker image uploads are needed. No password or API secret was entered into chat.
- Git commit remains unavailable because `.git` is read-only under the workspace filesystem policy. The reference project remains untouched.

### Production administrator bootstrap

The phone-first bootstrap instructions are maintained in `docs/DEPLOYMENT.md`. Required variables are `DATABASE_URL`, `BOOTSTRAP_ADMIN_PHONE`, and `BOOTSTRAP_ADMIN_PASSWORD`; do not use the historical email-based procedure. After an owner runs the CLI, sign in with phone and password, verify `/admin`, then verify customer/supplier sessions receive forbidden responses from admin API routes. The CLI is operator-run and no public admin signup route exists. Phone OTP/ownership verification is not implemented; do not claim it is.

## 2026-10-14 business-rule update: radius and available tanker choices

- Per the latest user instruction, supplier matching now uses a 6 km server-side Haversine radius. The 25 km value recorded by earlier tests is historical and superseded.
- Customer capacity/water lookup results now return baseline 6,000 L and Drinking/Potable plus options supported by at least one ACTIVE tanker with an APPROVED supplier and ACTIVE account. Supplier lookup calls still expose configured active options so a supplier can register newly configured inventory; the new choice becomes public when the tanker is approved and active. Admin-configured historical lookup rows were not deleted or deactivated.
- Request creation validates non-baseline options against that same approved-inventory rule, not just the dropdown, preventing forged requests for unsupported lookup values.
- Changed the seed to idempotently upsert/reactivate only 6,000 L and Drinking/Potable. Production seed executed through Vercel env run and reported complete. It did not delete any rows. Public API verification after seeding returned exactly one capacity (`6000 L`) and one water type (`Drinking/Potable`) in current inventory.
- Current source verification: full backend Jest PASS, 12 suites / 216 tests. Distance regression includes a 5.99 km supplier (eligible), 6.01 km (excluded), and 25 km (excluded). Expanded API E2E fixture now also includes ~6.7 km and ~25 km suppliers, but that database/browser E2E script was not run in this update.
- Backend typecheck/build PASS (build also compiles the seed); frontend typecheck/lint PASS; Vercel production builds PASS. Production Chrome homepage selection/navigation test PASS (1/1) after deployment.
- Both production Vercel deployments are READY: web alias `https://web-five-amber-51.vercel.app`, API alias `https://backend-xi-two-99.vercel.app`. `/api/health` succeeded after deployment and the public capacity/water lookup endpoints returned the requested baseline choices.
- Agy/Gemini review tools were present, but both focused review attempts stalled and were terminated; no external review is claimed. Local unit tests, builds, and live read-only checks were used instead.
- WhatsApp Business Platform and commercial SMS are not integrated: automatic order updates do not have a trustworthy free tier. Keep in-app notifications as the free channel; see `KNOWN_ISSUES.md` for official pricing/regulatory references.

## 2026-10-14 production admin-bootstrap diagnosis (paused)

- **Current task:** Diagnose the failed production admin bootstrap safely; verify deployment readiness and endpoint disablement, inspect function logs, check whether an ADMIN account exists without exposing account data, identify the failure, and document the recovery path. No account creation or production deployment was performed during this diagnosis.
- **Latest failure:** The temporary `ADMIN_BOOTSTRAP_TOKEN` was present for the earlier Ready deployment. A POST to `/api/admin-bootstrap` returned the generic application message `{"success":false,"message":"Something went wrong. Please try again."}`. Production function logs recorded HTTP 400 and Prisma `P2010: Failed to deserialize column of type 'void'` from the advisory-lock `queryRaw` call. PostgreSQL returned `void`, which Prisma could not deserialize. The request failed before creating an account.
- **Production verification:** The cleanup deployment `dpl_2Re58Ai1EJAGcxHtAMjmF8Psih1D` is **Ready** at `https://backend-j9v29913w-nikhil-choudharys-projects-cd5afb77.vercel.app`; stable production alias: `https://backend-xi-two-99.vercel.app`. Production environment variable listing did not include `ADMIN_BOOTSTRAP_TOKEN`, so the temporary endpoint is disabled. A read-only count query returned `ADMIN_COUNT=0`; the supplied admin email was not logged or displayed. Account creation remains unconfirmed; current evidence says no ADMIN-role account exists.
- **Deployment Protection:** Logs show the POST reached the Express application route and failed at the Prisma advisory lock. Deployment Protection did not block or rewrite this request.
- **Local fix and docs:** `backend/src/routes/bootstrap.routes.ts` now selects an integer scalar while acquiring the same transaction-scoped advisory lock. `backend/src/config/env.ts` validates the optional bootstrap token. `backend/tests/routes/admin-bootstrap.test.ts` covers the bootstrap route. `docs/DEPLOYMENT.md` documents the diagnosis and a PowerShell recovery procedure that prompts for the owner password securely and removes the temporary token/deploys cleanup in `finally`. The code fix is local and has not been production-deployed.
- **Checks recorded:** `npm run build` PASS; focused Jest bootstrap suite PASS, 4/4. These do not create production accounts. No bootstrap retry occurred. No unresolved production error remains beyond the diagnosed Prisma `void` deserialization failure; the fixed code has not yet been exercised in production.
- **Commands/actions recorded:** Inspected `docs/DEPLOYMENT.md`, bootstrap route, environment validation, Vercel configuration and function logs; `vercel ls` and `vercel inspect` verified deployment states; `vercel env ls production` checked variable names/types (no secret values retained here); temporary environment pull plus a count-only Prisma query returned `ADMIN_COUNT=0`, and temporary files were removed. Local verification ran `npm run build` and focused Jest tests. Final workspace check ran `git status --short` and searched the deployment docs and bootstrap source for relevant terms. Do not rerun bootstrap or deploy as part of this paused checkpoint.
- **Files changed in this task:** `backend/src/config/env.ts`, `backend/src/routes/bootstrap.routes.ts`, `backend/tests/routes/admin-bootstrap.test.ts`, and `docs/DEPLOYMENT.md`. This checkout's `git status --short` reports project files as untracked (including these paths and `docs/PROGRESS.md`); there is no committed checkpoint. Earlier repository note says `.git` index writes were denied, so do not infer a commit exists.
- **Next step before any creation attempt:** Inspect the latest production function logs, verify whether the admin account exists, and confirm the temporary bootstrap endpoint is disabled. Only after those checks, the owner can decide whether to run the documented recovery procedure against the corrected code. Account creation is still unconfirmed.

### RESUME TOMORROW

First action: repeat read-only checks against the current production state: inspect latest deployment status, inspect `/api/admin-bootstrap` function logs with sensitive fields suppressed, count ADMIN-role accounts without returning email/hash/profile data, and confirm `ADMIN_BOOTSTRAP_TOKEN` is absent. Do not run the bootstrap POST or deploy until those checks are complete. Relevant files: `docs/PROGRESS.md`, `docs/DEPLOYMENT.md`, `backend/src/routes/bootstrap.routes.ts`, `backend/src/config/env.ts`, and `backend/tests/routes/admin-bootstrap.test.ts`.
# 2026-10-14 — durable FIFO queue and supplier availability

- Replaced the 60-second request expiration behavior with durable `SEARCHING` queue entries, stable `(createdAt, id)` priority, customer cancellation while searching, and request-driven offer backfill.
- Assignment uses a transaction-scoped PostgreSQL advisory lock across serverless instances, a tanker row lock, an active-order occupancy check, FIFO compatibility/radius checks, and transactional order/payment/notification writes. Direct booking and eligibility changes share the assignment lock.
- Added an additive, unapplied migration for supplier `isAvailable` (default false), notification deduplication/ETA state, a queue index, and a persisted dispatch cursor. Existing suppliers will need to explicitly activate after migration; active deliveries remain intact.
- Added customer queue position, 90-minute fallback delivery window, a per-capacity/water-type completed-order median after five observations, availability reasons, and default daily 06:00–22:00 Asia/Kolkata service hours. The estimate does not model traffic, filling time, or busy-tanker remaining duration.
- Updated request matching to the task's explicit 25 km rule. Existing source/docs showed 6 km, so customer-facing radius has changed and should be called out during rollout.
- Supplier dashboard now requires explicit active/inactive control; login does not change availability. In-app notifications cover queue creation, meaningful ETA/availability-reason changes (30-minute threshold), assignment, cancellation, order transitions, and payment; deduplication is database-backed. Email and browser push remain recommendations, not integrations.
- `agy` returned an independent design/edge-case review. It highlighted timestamp tie ordering, truncated FIFO scans, and late-activation offer backfill; these findings informed the current design.
- Supplier-triggered dispatch scans rotate through 200-request batches with a persisted PostgreSQL cursor, so requests beyond the first page are eventually examined after restarts. Customer request-detail reads also backfill their specific queued request.
- Backend Jest passed (16 suites / 226 tests), backend and frontend typechecks passed, frontend lint passed, Prisma schema validation passed, and both frontend/backend production builds passed. Queue-cursor, notification-threshold, service-hours, and 25 km tests are included. An isolated database concurrency suite and browser workflow were not run; the additive production migration and deployments remain pending.

## 2026-10-14 NWS product change (current source state)

- Rebranded the current web interface to Nirmala Water Supplier (NWS), with a blue water-drop NWS logo, SVG favicon, blue color tokens, responsive header/footer, and reduced-motion-aware hero motion. Historical JalSeva entries above describe former product state.
- Set server-side Haversine matching to validated `SEARCH_RADIUS_KM`, default 6 km and accepted range `(0, 100]`. Request selection, queue estimates, dispatch revalidation, and offer acceptance use the shared backend value; boundary comparisons tolerate only floating-point noise. Customer copy describes the configured service area.
- Public capacity/water type options and request validation require an active lookup plus an approved, explicitly available supplier and active compatible tanker with valid coordinates and no incompatible active order. Baseline 6000 L and Drinking/Potable options cannot be deactivated through admin lookup updates. No historical rows or orders were removed.
- Login/registration now select role-specific destinations; restored supplier/admin sessions visiting `/` route to their dashboard. Supplier availability stays opt-in and dashboard copy explains inactive and pending states.
- Offer dispatch rechecks request/tanker/supplier eligibility, coordinates, compatibility, busy state, and radius inside the shared advisory-lock transaction. Cancellation also uses the queue lock. Notifications are committed only with eligible offers.
- Gemini agent `agy` returned focused findings. Its stale-offer race finding was addressed. It also highlighted queue scan cost, global lock contention, configurable timezone DST assumptions, baseline lookup provisioning, and tanker selection preference; those remain review items.
- Current source checks: backend Jest PASS, 18 suites / 233 tests; backend typecheck and production build PASS. Frontend typecheck and ESLint PASS; optimized Next.js build PASS (24 routes). Radius tests cover 5.99 km, the 6 km boundary, and 6.01 km; config tests cover default, valid override, and invalid values.
- Backend regression: **18 suites / 233 tests passed**. Backend typecheck/build and Prisma schema validation passed. Frontend typecheck, lint, and optimized production build passed.
- Isolated PostgreSQL API E2E: **98 passed / 0 failed**; queue backfill beyond the 200-request page limit: **4 passed / 0 failed**. Browser role/mobile audit: **8 passed / 4 skipped** (credential-fixture cases); complete local customer/supplier/admin workflow: **1 passed**.
- Verified radius boundaries, baseline-only default choices, approval-gated options, supplier opt-in availability, role routing, FIFO/compatibility, cancellation, lifecycle/payment, ownership, and notification deduplication. Synthetic records were confined to the isolated test DB.
- Additive migration `20261014230000_durable_fifo_availability` was applied to Production on 2026-10-14. Backend and frontend Vercel deployments are Ready. Live checks returned frontend/login/register/favicon 200, API health success, only `6000 L` plus `Drinking/Potable` as public choices; frontend bundles target the production API and contain no localhost API URL.
- Production authenticated booking was not replayed against real customer data. Concurrent request/acceptance and 201-request backfill were exercised against isolated PostgreSQL; this is not a Vercel multi-instance load test.
- Vercel build audits reported 42 backend advisories (9 moderate, 31 high, 2 critical) and 12 frontend advisories (3 moderate, 9 high). These were not triaged or fixed; see `KNOWN_ISSUES.md`.

## 2026-10-14 NWS production administrator bootstrap (in progress)

- Production backend `dpl_9LWREFo2Qt9rDYqK94z8PsYBY1T2` is Ready and serves the stable `https://backend-xi-two-99.vercel.app` alias. The corrected integer-scalar advisory-lock route is included.
- Read-only production count returned `ADMIN_COUNT=0`; the Production environment variable list did not contain `ADMIN_BOOTSTRAP_TOKEN`.
- Focused bootstrap Jest: 1 suite / 4 tests passed. Backend build passed.
- Superseded bootstrap note: no credential prompt was opened and no account was created. The current phone-primary local CLI variables and procedure are in `docs/DEPLOYMENT.md`; no OTP/phone-ownership verification is implemented.
- `agy` reviewed the route. Its concerns about env-only gating and route-local rate limiting are noted; the route is only exposed during the documented temporary token window, which is removed and redeployed in `finally`. The advisory lock query throws if PostgreSQL cannot execute the lock.

## 2026-10-19 production deployment

- Read-only production preflight found no duplicate active supplier or tanker groups, one ADMIN account, and three active pricing rules.
- Applied the three pending additive migrations (`20261018100000_capacity_bulk_driver`, `20261018110000_independent_tanker_capacity`, and `20261018120000_phone_primary_auth`) using the unpooled production connection. Prisma then reported the production schema up to date.
- Deployed backend `dpl_FXwZ9xmkUnwxZsd1ZeVG1JxohaVs` and frontend `dpl_A6yvMELD2FWrS1nzKQvqBnbLNjbY` to Vercel Production. Both reached READY and stable aliases remained `https://backend-xi-two-99.vercel.app` and `https://web-five-amber-51.vercel.app`.
- Post-deploy GET checks returned HTTP 200 for `/`, `/register`, API health, capacity lookup, and water-type lookup. Health returned success; lookups returned three capacities and one water type.
- No browser workflow or authenticated order was replayed against production. Existing browser evidence was reused. Current Vercel builds reported 35 backend dependency advisories (5 moderate, 30 high) and 9 frontend advisories (2 moderate, 7 high); no dependency upgrade was attempted.
- Cloudinary uploads remain unavailable until credentials are added to the backend project. Payment confirmation remains manual. Vercel Hobby is restricted to personal/non-commercial use. This deployment is live, but those service/security limits remain relevant before commercial launch.

## 2026-10-19 live production browser workflow

- Visible Chrome customer/supplier workflow passed: **1 passed / 0 failed**. It covered customer and supplier registration/login, supplier pending gate and availability, customer address and direct booking, supplier accept/dispatch/arrival/payment/delivery completion, customer completed/paid status, cancellation, and supplier rejection. Public smoke checks passed **4/4**.
- The workflow also opened admin pages read-only using a temporary admin. To avoid permanent approval-audit rows tied to a temporary identity, only the synthetic supplier/tanker fixtures for this run were staged as approved directly in the DB; the admin approval actions were not tested.
- API log review found no 5xx responses and successful order/availability mutations. It also recorded expected unauthenticated 401s on public refresh/protected-list requests and one `GET /api/orders/:id` 401 during a UI flow; the workflow subsequently displayed the order completed and paid. This is a transient auth response worth monitoring, not evidence that every request was successful.
- Cleanup completed and was verified: the run's two synthetic customer/supplier accounts, temporary admin, orders, and tanker were removed. A post-cleanup API health request returned 200.
- No additional product code changed after the already-live deployment; this workflow exercised that deployed version, so no redundant deployment was made. Test-runner/cleanup helper updates are local tooling only.
- Delivery-window behavior: broadcast **Request a tanker** shows a provisional availability window and asks the customer to confirm submission; it does not promise arrival or reserve a tanker. Direct **Book Now** currently has no equivalent time-window confirmation.
- Existing limitations remain: Cloudinary credentials are required for photo uploads, dependency security advisories are unresolved, and Vercel Hobby is restricted to personal/non-commercial use.

## 2026-10-19 booking UX update and clean database cutover

- Customer request UI now separates location confirmation from water/capacity selection; the map is no longer side-by-side with product selection. The final review is a centered delivery-window dialog, with each requested delivery's server estimate, price, destination, and a clear provisional/no-reservation note.
- Marketplace options now report active local tankers separately from idle tankers. Busy fleet no longer appears as immediately available. Priced requests can still be queued when no active local tanker is available; the server estimate then shows a window when it can calculate one, or explains that a supplier must accept before timing is known.
- The server continues to calculate from active, approved, available supplier fleets, current busy-order start times, earlier searching requests, and the 90-minute cycle. Request estimates are recalculated at confirmation; changed estimates require review again.
- Targeted checks passed: 3 related backend suites / 38 tests; backend typecheck/build; frontend typecheck, request-page ESLint, and Next production build.
- Switched backend Production to Neon database `nws_prod_20261019` through sensitive `NWS_PRODUCTION_DATABASE_URL`; existing `DATABASE_URL` is retained as rollback fallback. Candidate schema matches all 13 current Prisma migrations. Production API health returned HTTP 200; live option lookup returned the candidate's one capacity, one water type, and zero priced pairs.
- Deployed backend `dpl_An1fZrWMBwGg36tUUt9dUCS8kFmg` and frontend `dpl_8f4wRdnyRikFnR4G5yqfNDMbv9mP` to READY. Stable production aliases remain unchanged. Live request page returned HTTP 200, and its served JavaScript contains the new location-first and centered-window UI.
- The new database currently has one admin, no pricing rules, and no tankers. Customer bookings will remain unavailable until an admin configures prices and suppliers add approved fleet. The old database has not been modified and remains available for rollback.
- This release did not run a production browser booking because the clean target has no price rules or fleet to fulfill requests. The verification above is limited to focused tests/builds plus live API/page smoke checks; it does not prove supplier/customer booking on the new database.
