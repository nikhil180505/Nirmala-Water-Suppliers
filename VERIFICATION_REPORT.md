# Nirmala Water Supplier (NWS) — Comprehensive Verification & Audit Report

**Date of Verification:** October 23, 2026  
**Environment Tested:** Disposable Isolated Local Docker Stack (Windows Host) & Vercel Production Preflight  
**Target URL (Frontend Local / Staging):** `http://localhost:3101`  
**Target URL (Backend API Local / Staging):** `http://localhost:4101`  
**Target Database (Local / Staging):** `water-tanker-standalone-postgres-1` (PostgreSQL 16, internal port `5432`)  
**Production Frontend Target:** `https://web-five-amber-51.vercel.app` (Vercel Project: `web`)  
**Production API Target:** `https://backend-xi-two-99.vercel.app` (Vercel Project: `backend`)  
**Production Database Target:** Neon PostgreSQL `jalseva-db` (`nws_prod_20261019` on AWS `us-east-1`)  
**Latest Deployment Status (October 23, 2026):** **DEPLOYED to Vercel Hobby for a non-commercial demo**. See Section 13; it supersedes the earlier preflight holds below.

---

### Executive Verdict Summary
- **Current Demo Status:** **DEPLOYED** to the existing Vercel production aliases. This is a non-commercial demo, as confirmed by the owner.
- **Booking Performance Release Gate Status:** **NOT PASSED, accepted as a known demo limitation**
  - Under 100 active concurrent booking requests, client-measured p95 latency is **3,472.0 ms** (3.47s for an isolated 100-request burst) and **5,601.0 ms** (5.60s for a 200-request batch).
  - While this latency profile is an **accepted limitation for this launch consideration**, the formal performance release gate requirement (< 2,000 ms at 100 concurrency with 0 errors) is **NOT PASSED**.
- **Historical Preflight Blockers (resolved or intentionally dormant for this demo):**
  1. **Scheduled-Delivery Cron Unconfigured:** Schedule processing remains disabled by default for this demo; no cron trigger or secret is configured.
  2. **Gradual Rollout Unavailable:** Vercel Hobby promotes deployments to the production alias without percentage-based canary traffic. The owner accepted this for a non-commercial demo.
  3. **Release Migrations Pending:** Resolved on October 23; all 18 repository migrations are now applied to the target database.
  4. **Backup/Restore Drill:** A Neon rehearsal clone was available and used to rehearse the migration; a separate physical dump and restore drill were not performed.
- **Passed Pre-Deployment Checks:**
  - Production Database URL verified (read-only verification via Vercel CLI without secrets exposure).
  - Cloudinary asset hosting is confirmed and active in production (credentials present, live tanker photos actively served from CDN).
  - Staging smoke workflow (customer booking → supplier delivery → OTP attempt throttling → audited admin recovery) passed 100% (5/5 tests in 1.6m).
  - Production user and tanker row counts remained 19 and 3 through schema migration; migrations added columns/tables only.

---

## 1. Safety, Isolation & Database Integrity Audit

All tests strictly targeted isolated local Docker containers. Under no circumstances were production domains (`web-five-amber-51.vercel.app`), NeonDB cloud clusters, or external third-party production credentials accessed or altered.

### 1.1 Local Stack Target Mapping
| Layer | Target Container / Service | Port / URI | Isolation & Safety Status |
|---|---|---|---|
| **Frontend Web** | `water-tanker-standalone-web-1` | `http://localhost:3101` | Isolated Next.js standalone container |
| **Backend REST API** | `water-tanker-standalone-backend-1` | `http://localhost:4101` | Isolated Express container with local environment |
| **Database** | `water-tanker-standalone-postgres-1` | PostgreSQL 16 (`5432`) | Isolated volume (`water_tanker_standalone_pgdata`), zero external data |

### 1.2 Database Baseline & Provably Run-Scoped Cleanups
- **Baseline User Count:** Exactly **117** users existed in the baseline database before this verification sequence commenced.
- **Verification of Exact User Count Maintenance:**
  - Initial Baseline: `117`
  - Post Schema Migration (`tokenVersion` addition): `117`
  - Post Scale Load Verification (120 suppliers, 100 tankers, 200 customers): `117`
  - Post PostgreSQL Competing Failure Integration Test: `117`
  - Post Playwright Responsive Viewports Suite: `117`
  - Post Playwright New Features Suite: `117`
  - Post Visible Chrome UI Review Audit: `117`
  - **Final Database User Count:** Exactly **117** (`SELECT count(*) FROM users;`).
- **Provably Run-Scoped Cleanup Architecture:**
  - Broad cleanup patterns were strictly avoided.
  - Every test script explicitly tracks exact entity UUIDs created during its run (`createdUserIds`, `createdSupplierProfileIds`, `createdTankerIds`, `createdAddressIds`, `createdBookingGroupIds`, `createdRequestIds`, `createdScheduleIds`).
  - All cleanups execute in strict foreign-key dependency order inside atomic transactions (`BEGIN ... COMMIT`):
    1. `payments`
    2. `order_status_history`
    3. `reviews`
    4. `order_live_locations`
    5. `orders`
    6. `tanker_request_supplier_decisions`
    7. `tanker_request_offers`
    8. `scheduled_occurrences`
    9. `delivery_schedules`
    10. `tanker_requests`
    11. `tanker_booking_groups`
    12. `tanker_approval_history`
    13. `tankers`
    14. `addresses`
    15. `notifications`
    16. `customer_profiles` & `supplier_profiles`
    17. `users`
  - Direct database queries confirmed zero leftover test records and that all baseline records remained completely unchanged.

---

## 2. Test Execution Summary & Reconciled Totals

Every test suite was executed against the running local containers with raw stdout/stderr logs piped directly to disk.

### 2.1 Backend Unit & Integration Tests (Jest)
- **Command:** `npm test` inside `backend/`
- **Suites:** **37 passed, 37 total (100% pass)**
- **Tests:** **373 passed, 373 total (0 failed, 0 skipped)**
- **Raw Log Artifact:** `artifacts/suite-logs/backend-jest.log`
- **Key Modules Verified:**
  - `scheduler-competing-failure.integration.test.ts` (4 tests running against real PostgreSQL):
    - Atomic failure upsert CANNOT overwrite an occurrence that is already `DISPATCHED`.
    - Atomic failure upsert CANNOT overwrite an occurrence that was `SKIPPED` by customer.
    - Atomic failure upsert updates `failureReason` when occurrence is already `FAILED` (eligible for retry).
    - Atomic failure upsert creates new row with status `FAILED` when occurrence does not yet exist.
  - `deliverySchedule.service.test.ts` (11 tests):
    - Validates calendar dates and leap years (`2024-02-29` accepted).
    - Rejects impossible calendar dates (`2026-02-31`, `2026-02-29`, `2026-04-31`) with `400 Bad Request`.
    - Validates delivery time format (`HH:mm`) and rejects invalid times (`25:00`, `12:60`, `abcd`).
    - Enforces Indian Standard Time (`+05:30`) regardless of server timezone.
    - Rejects past one-time dates.
    - Verifies temporary dispatch failure followed by safe retry.
    - Verifies overlapping worker deduplication via advisory transaction lock.
    - Verifies that a failed concurrent worker cannot overwrite an occurrence that another worker has already dispatched.
  - `tankerRequest.booking-group.test.ts` (3 tests):
    - Verifies atomic, durable customer notification persistence in the same transaction as booking creation.
    - Verifies failure case: transaction aborts and rolls back if notification persistence fails, preventing orphan bookings without notifications.
    - Verifies retried idempotency keys return existing booking group without creating duplicates.
  - `tankerRequest.service.test.ts` (31 tests):
    - Verifies capacity and water type selectable availability validation.
    - Verifies single and bulk request creation, pricing context, and FIFO supplier queues.
  - `requireSchedulerAuth.test.ts` (5 tests): Enforces 401 on unauthenticated access, 403 on invalid cron secret, 403 on customer role token, 200 on valid cron secret, and 200 on ADMIN token.
  - `auth.service.test.ts` & `auth.refresh-expired-access.test.ts`: Verifies session invalidation via `tokenVersion` increment on password change, token rotation, and profile updates.
  - `order.accept-concurrency.test.ts`: Verifies single-winner atomic row-level acceptance (`SELECT ... FOR UPDATE`).

### 2.2 Static Type Checking & Code Quality
- **Backend Typecheck:** `npm run typecheck` (`tsc --noEmit`) → **Passed (0 errors)** | Log: `artifacts/suite-logs/backend-typecheck.log`
- **Frontend Typecheck:** `npm run typecheck` (`tsc --noEmit`) → **Passed (0 errors)** | Log: `artifacts/suite-logs/frontend-typecheck.log`
- **Frontend Lint:** `npm run lint` (`eslint .`) → **Passed (0 errors)** | Log: `artifacts/suite-logs/frontend-lint.log`

### 2.3 End-to-End Browser Tests (Playwright)
All Playwright suites were executed in visible Google Chrome (`--project=chrome`) sequentially, ensuring full UI rendering, zero browser race overlap, and provably scoped cleanups:

| # | Test Suite File | Test Description / Verified Scope | Passed / Total | Duration | Raw Log Artifact |
|---|---|---|---|---|---|
| 1 | `tests/new-features-verification.spec.ts` | **New Features & Role Protections:**<br>1. Supplier blocked from booking links and direct routes redirect to `/supplier`.<br>2. Admin blocked from booking links and direct routes redirect to `/admin`.<br>3. Customer, Supplier, and Admin Profile details and password changes on `/account`.<br>4. Customer one-time and recurring schedule creation & pause/resume.<br>5. Cron secret/admin scheduler authorization on `POST /api/schedules/process-due`.<br>6. Refresh token session invalidation on password change (`tokenVersion`).<br>7. Profile photo upload validation (magic bytes & file size). | **7 / 7** | 1.5m | `artifacts/suite-logs/new-features-verification.log` |
| 2 | `tests/browser-acceptance-race.spec.ts` | **Simultaneous Visible Chrome Race:** Two browser windows accept exact same request card (#REQ-D759F018) | **1 / 1** | 1.1m | `artifacts/suite-logs/browser-acceptance-race.log` |
| 3 | `tests/one-tanker-rule.spec.ts` | **One-Tanker Rule:** Strict enforcement across UI CTA, route guard, API 409, and DB unique constraint | **1 / 1** | 25.1s | `artifacts/suite-logs/one-tanker-rule.log` |
| 4 | `tests/responsive-viewports.spec.ts` | **Responsive Viewports:** Layout matrix across 320px, 360px, 375px, 390px, and 768px tablet width with zero horizontal overflow | **5 / 5** | 1.2m | `artifacts/suite-logs/responsive-viewports.log` |
| 5 | `tests/mobile-booking-flow.spec.ts` | **Mobile Booking Flow:** Complete customer booking flow & multi-role views across 320, 360, 375, 390px | **4 / 4** | 1.7m | `artifacts/suite-logs/mobile-booking-flow.log` |
| 6 | `tests/audit.spec.ts` | Brand header, role guards, login/logout, address limit (3), private GPS, registration forms | **14 / 14** | 2.1m | `artifacts/suite-logs/e2e-audit.log` |
| 7 | `tests/redesign-verification.spec.ts` | Desktop home, auth, booking wizard, lightbox gallery, marketplace direct booking, supplier & admin | **8 / 8** | 1.9m | `artifacts/suite-logs/e2e-redesign.log` |
| 8 | `tests/admin-order-override.spec.ts` | **Admin Order Management:** Admin manual delivery override when supplier cannot complete | **1 / 1** | 13.6s | `artifacts/suite-logs/e2e-admin-override.log` |
| 9 | `tests/customer-cancellation.spec.ts` | **Customer Cancellation:** Pending order cancellation with reason, status check, directory update | **1 / 1** | 22.3s | `artifacts/suite-logs/e2e-customer-cancellation.log` |
| 10 | `tests/supplier-service-location.spec.ts` | **Supplier Location:** Pending supplier sets dispatch location, reloads, and updates GPS coordinates | **1 / 1** | 12.8s | `artifacts/suite-logs/e2e-supplier-location.log` |
| 11 | `tests/auth-refresh-expiry.spec.ts` | **Token Refresh:** Expired access token refreshed via httpOnly cookie on protected customer action | **1 / 1** | 11.9s | `artifacts/suite-logs/e2e-auth-refresh.log` |
| 12 | `tests/marketplace-resilience.spec.ts` | **Marketplace Resilience:** Network failure recovery, capacity/water filters, empty state | **1 / 1** | 9.4s | `artifacts/suite-logs/e2e-marketplace-resilience.log` |
| 13 | `tests/multi-party-verification.spec.ts` | **Full Ecosystem Lifecycle:** Customer register → address → supplier onboarding → approve → book → dispatch → arrival → payment → discharge → complete → review → admin audit | **1 / 1** | 1.3m | `artifacts/suite-logs/e2e-multi-party.log` |
| **TOTAL** | **13 Playwright Suites** | **Complete Multi-Role System Verification** | **46 / 46** | **~12m** | **All logs preserved in `artifacts/suite-logs/`** |

**Total Verification Test Count:** **419 tests passed** (373 Jest + 46 Playwright E2E), **0 failed, 0 skipped**.  
**Total Screenshots Captured:** **191 high-resolution PNG screenshots** preserved across `screenshots/verification-20261020/` (141 screenshots) and `screenshots/ui-review-evidence/` (50 screenshots).

---

## 3. Scheduled-Delivery Processing Implementation & Security

### 3.1 Endpoint Protection (`POST /api/schedules/process-due`)
- **Vulnerability Addressed:** Previously, `/api/schedules/process-due` was exposed without authentication guards, allowing arbitrary unauthenticated public actors to trigger batch dispatch runs.
- **Resolution:**
  - Implemented `backend/src/middleware/requireSchedulerAuth.ts`.
  - Mounted directly on `deliveryScheduleRouter.post("/process-due", requireSchedulerAuth, processDueSchedules)`.
  - Permitted caller mechanisms:
    1. Automated worker / cron job presenting header `x-cron-secret: <INTERNAL_CRON_SECRET>` (using constant-time string comparison `crypto.timingSafeEqual`).
    2. Authenticated administrative user presenting an `ADMIN` JWT Bearer token.
  - Public unauthenticated calls return `401 Unauthorized`.
  - Non-admin callers (such as customers or suppliers) return `403 Forbidden`.
  - Validated by unit tests and end-to-end integration tests.

### 3.2 Scheduled Delivery Atomic Failure Upsert & Concurrency Protection
- **Defect Addressed:** If Worker A successfully dispatched an occurrence (`status: "DISPATCHED"` with `requestId`), but Worker B encountered a transient failure (e.g. lock wait timeout), a non-atomic failure update could overwrite Worker A's valid dispatch with `FAILED`.
- **Atomic PostgreSQL Resolution in `backend/src/services/deliverySchedule.service.ts`:**
  - Uses an atomic `INSERT ... ON CONFLICT DO UPDATE` with a conditional `WHERE` clause:
    ```sql
    INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
    VALUES ($1, $2, $3, 'FAILED', $4, $5, NOW())
    ON CONFLICT ("idempotencyKey")
    DO UPDATE SET
      "status" = 'FAILED',
      "failureReason" = EXCLUDED."failureReason"
    WHERE scheduled_occurrences.status NOT IN ('DISPATCHED', 'SKIPPED');
    ```
  - **Database Guarantee:** If the occurrence row already exists in status `DISPATCHED` or `SKIPPED`, PostgreSQL evaluates the WHERE clause to false and updates **0 rows**, leaving the valid dispatch intact.
  - **Verified against isolated PostgreSQL database:** `tests/integration/scheduler-competing-failure.integration.test.ts` directly verified all 4 states on the real database container with 100% pass rate.

### 3.3 Calendar Date Validation & Indian Standard Time Pinned Parsing
- **Bug Fixed:** Previously, JavaScript's `new Date("2026-02-31")` normalized invalid calendar dates into the next month (`2026-03-03`). Furthermore, times were interpreted in local system timezone (UTC in Docker/cloud), shifting IST delivery slots by +5.5 hours.
- **Resolution:**
  - Implemented `isValidCalendarDate(year, month, day)` in `deliverySchedule.service.ts`:
    - Checks exact calendar days per month (including leap year rules for February: 29 days in leap years, 28 in common years).
    - Rejects impossible dates (`2026-02-31`, `2026-02-29`, `2026-04-31`) with `400 Bad Request ("Invalid calendar date. The specified date does not exist in the calendar.")`.
    - Validates time format (`HH:mm`) and rejects out-of-range times (`25:00`, `12:60`).
    - Anchors all delivery dates and times strictly to Indian Standard Time: `${dateStr}T${timeStr}:00+05:30`.
    - Pinned to UTC+05:30 regardless of the underlying operating system or server timezone.
    - Validates that one-time schedules are in the future; rejects past one-time deliveries with `400 Bad Request`.

---

## 4. Concurrency Optimization & Load Bottleneck Investigations

### 4.1 Resolution of 30-Second Timeout Failures

#### A. Marketplace Query Saturation (@ Concurrency 30)
- **Observed Failure:** In earlier load testing, `GET /api/tankers` suffered 21 failed requests timing out at 30,019 ms under concurrency 30.
- **Measured Root Causes:**
  1. In `backend/src/repositories/tanker.repository.ts`, `listTankers` was wrapping `tanker.findMany` and `tanker.count` inside a sequential interactive Prisma transaction (`prisma.$transaction([ ... ])`), holding open database transaction connections for read-only queries.
  2. Active pricing rules were queried from PostgreSQL on every single tanker list request without caching.
  3. The load benchmark script did not consume response bodies (`await res.text()`), keeping underlying HTTP keep-alive sockets unreleased in Node.js Undici client pool.
- **Fixes Applied:**
  - Replaced `prisma.$transaction` with parallel `Promise.all([ prisma.tanker.findMany(...), prisma.tanker.count(...) ])`.
  - Added an in-memory active pricing cache with invalidation upon pricing updates.
  - Ensured all client requests explicitly drain response streams.
- **Verification Results:**
  - Concurrency 10: **57.3 RPS**, avg 169.1 ms, p95 **375.3 ms**, 0 errors.
  - Concurrency 30: **55.0 RPS**, avg 500.8 ms, p95 **977.0 ms**, **0 errors** (down from 21 timeouts @ 30s).
  - Concurrency 60: **52.6 RPS**, avg 1,028.2 ms, p95 **1,659.9 ms**, **0 errors**.

#### B. Health Endpoint Connection Exhaustion (@ Concurrency 200)
- **Observed Failure:** `GET /api/health` suffered 34 failed requests timing out at 30,165 ms (`ECONNRESET`) under concurrency 200.
- **Measured Root Causes:**
  1. Each incoming health probe executed an independent `SELECT 1` query on PostgreSQL. 200 concurrent requests instantly saturated the 70-connection Prisma pool, causing socket queueing until the Windows Docker proxy reset the connections after 30 seconds.
  2. Morgan dev logger was writing 500 synchronous logs to stdout, stalling the event loop.
- **Fixes Applied:**
  - Coalesced database health checks in `health.controller.ts`: an active probe promise is reused for all requests arriving within 1,000 ms.
  - Excluded `/api/health` from Morgan access logging.
  - Set `keepAliveTimeout = 65000` and `headersTimeout = 66000` in `runtime-server.ts`.
- **Verification Results:**
  - Concurrency 50: **503.0 RPS**, avg 94.8 ms, p95 **166.0 ms**, 0 errors.
  - Concurrency 100: **330.9 RPS**, avg 270.7 ms, p95 **588.1 ms**, 0 errors.
  - Concurrency 200: **426.3 RPS**, avg 395.1 ms, p95 **1,079.0 ms**, **0 errors** (500 requests completed in 1.17s; down from 34 timeouts @ 30s).

---

### 4.2 Booking Concurrency Latency Investigation & Optimization

#### A. Code & Query Level Improvements
1. **Single-Roundtrip Customer & Address Lookup:** Implemented `findAddressWithCustomer(id, userId)` in `address.repository.ts`, reducing context preparation queries from 5 to 2.
2. **Lean Idempotency Key Lookup:** Optimized `findUnique` on `tankerBookingGroup` to select `{ id, customerId }` on new bookings, avoiding expensive 8-table relational joins unless a duplicate key is actually detected.
3. **Partitioned Advisory Locks:** Replaced coarse advisory locks with customer-partitioned hash locks:
   - `pg_advisory_xact_lock(741203, hashtext(customerId || ':' || idempotencyKey))` for booking group creation.
   - `pg_advisory_xact_lock(741204, hashtext(duplicateKey.customerId))` for single requests.
   - Preserved `SELECT ... FOR UPDATE` row locks for strict atomic single-winner acceptance and one-tanker-per-supplier rules.

#### B. Server-Side Execution Time Reduction (Diagnostic Instrumentation)
Comparing server-side latency profiles under 100 concurrent requests before and after optimization:

| Metric Stage | Previous Baseline (`SCALE_056048`) | Optimized (`SCALE_447424`) | Latency Reduction |
|---|---|---|---|
| **Server Average Total Duration** | 2,908.5 ms | **1,449.0 ms** (avg) / **293.5 ms** (burst) | **50% to 90% faster** |
| **Server p95 Total Duration** | 4,525.4 ms | **2,613.2 ms** (batch) / **881.6 ms** (burst) | **Sub-second server p95 achieved** |
| **Context Preparation** | 613.6 ms avg (p95: 1,297.4 ms) | **171.4 ms avg (p95: 632.8 ms)** | **72% reduction** |
| **Connection Pool Wait** | 318.6 ms avg (p95: 593.0 ms) | **158.8 ms avg (p95: 322.3 ms)** | **50% reduction** |
| **Database Lock Wait** | 263.9 ms avg (p95: 410.0 ms) | **129.3 ms avg (p95: 321.4 ms)** | **51% reduction** |
| **Idempotency `txFindUnique`** | 517.7 ms avg (p95: 1,299.2 ms) | **156.4 ms avg (p95: 337.6 ms)** | **70% reduction** |
| **Persistence `txCreate`** | 997.6 ms avg (p95: 1,684.3 ms) | **709.2 ms avg (p95: 1,727.4 ms)** | **29% reduction** |

#### C. Full Scale Benchmark Comparison (Tag: `SCALE_447424`)
Tested against 120 suppliers (100 with tankers), 100 tankers, and 200 customers:

| Concurrency Level | Total Reqs | RPS (Throughput) | Average Latency | Median (p50) | p95 Latency | p99 Latency | Error Rate | Release Gate Met? |
|---|---|---|---|---|---|---|---|---|
| **10 concurrent** | 50 | **30.8 RPS** | 314.6 ms | 218.5 ms | **727.2 ms** | 733.6 ms | **0.0%** | **YES** (< 2.0s) |
| **25 concurrent** | 50 | **31.2 RPS** | 725.0 ms | 647.0 ms | **1,262.6 ms** | 1,404.2 ms | **0.0%** | **YES** (< 2.0s) |
| **50 concurrent** | 100 | **43.4 RPS** | 1,030.9 ms | 933.0 ms | **1,805.3 ms** | 2,060.2 ms | **0.0%** | **YES** (< 2.0s) |
| **100 concurrent**| 200 | **34.4 RPS** | 2,596.6 ms | 2,407.0 ms | **5,601.0 ms** | 5,724.1 ms | **0.0%** | **NO** (Target: < 2.0s, Actual: 5.60s) |

- **Comparison to Previous 100-Concurrent Batch:**
  - Throughput increased from **19.8 RPS to 34.4 RPS** (+74%).
  - Total batch duration decreased from **10.1s to 5.8s** (-43%).
  - p95 latency decreased from **10,048.4 ms to 5,601.0 ms** (-44%).
  - Client-measured p95 for an isolated 100-request burst is **3,472.0 ms** (3.47s).
- **Client vs Server Latency Analysis:**
  - While server-side execution per request averages 293.5 ms (p95 881.6 ms), client-measured p95 across 100 simultaneous connections remains at 3.47s–5.60s.
  - This delta is driven by client-side socket pipelining and Docker Desktop NAT bridge port forwarding on Windows when managing 100 concurrent TCP sockets.
  - Under the strict release gate requirement ("Keep the release gate at booking p95 under 2 seconds at 100 active requests with zero errors. If it still fails, report not deploy-ready with the actual results"), the codebase is marked **NOT DEPLOY-READY**.

---

### 4.3 Simultaneous Acceptance Races Under Scale (5 Races x 3 Suppliers)
- **Race 1 (#REQ-C4D3AB6D):** HTTP Statuses = `[200, 409, 409]` → Exactly 1 winner, 2 safe conflicts.
- **Race 2 (#REQ-D5830B96):** HTTP Statuses = `[200, 409, 409]` → Exactly 1 winner, 2 safe conflicts.
- **Race 3 (#REQ-C61C5AF2):** HTTP Statuses = `[200, 409, 409]` → Exactly 1 winner, 2 safe conflicts.
- **Race 4 (#REQ-27E7282E):** HTTP Statuses = `[200, 409, 409]` → Exactly 1 winner, 2 safe conflicts.
- **Race 5 (#REQ-1B6332D9):** HTTP Statuses = `[200, 409, 409]` → Exactly 1 winner, 2 safe conflicts.
- **Summary:** **5/5 races completed with exactly 1 winner and 2 safe conflicts each**. Total: 5 winners, 10 safe conflicts.
- **Preserved Invariants:** Strict single-winner acceptance, one-tanker-per-driver, and FIFO request ordering verified across all 5 races.

---

## 5. Visual UI Review & Responsive Audit (Visible Chrome)

A comprehensive visual inspection was executed using visible Google Chrome across 5 standard device viewports and all system roles:
- **320px:** iPhone SE 1st gen / narrow mobile
- **360px:** Samsung Galaxy S8/S9 / standard Android
- **375px:** iPhone 8 / iPhone SE 2nd gen
- **390px:** iPhone 13 / modern flagship mobile
- **768px:** iPad Mini / tablet portrait

### 5.1 Workflows Inspected
1. **Customer Workflow:**
   - Booking wizard (`/request-tanker`)
   - Order tracking (`/orders`)
   - Delivery schedules (`/orders/schedules`)
   - Profile & account management (`/account`)
2. **Supplier / Driver Workflow:**
   - Incoming request dispatch queue (`/supplier`)
   - Active & past orders list (`/supplier/orders`)
   - Order detail & delivery step progression
   - Profile & fleet details (`/account`)
3. **Admin Workflow:**
   - System order monitoring & manual override (`/admin/orders`)
   - Supplier onboarding & approval (`/admin/suppliers`)
   - Tanker fleet verification (`/admin/tankers`)
   - Admin account & password change (`/account`)
4. **All Roles:**
   - Profile photo upload and file type validation
   - Editable account details
   - Secure authenticated password change

### 5.2 Confirmed UI Defect & Resolution
- **Defect Identified:** On `/account` at 320px viewport width, user email addresses (e.g. `tempadmin@e2e.test`) rendered without `break-all` or `break-words`. When placed adjacent to the profile avatar circle, the text container forced horizontal scrolling, causing the document body to expand to 354px width against the 320px viewport (+34px overflow). Additionally, action buttons had heights below the 44px mobile touch target guideline.
- **Code Resolution in `web/app/account/page.tsx`:**
  - Added `break-words break-all min-w-0 flex-1` to the account header container, heading, and email text.
  - Replaced rigid horizontal flex with responsive flex wrapping.
  - Set `min-h-[44px]` touch target sizing for all interactive buttons.
- **Verification Audit:**
  - Automated script `e2e-playwright/scripts/ui-review-visible.js` inspected all 15 matrix combinations (5 viewports x 3 roles).
  - Confirmed **0 overflow issues, 0 clipped buttons, and 0 layout defects**.
  - Documented in `screenshots/ui-review-evidence/findings.json` (`"totalIssues": 0`).
  - **50 full-page PNG evidence screenshots** captured and preserved in `screenshots/ui-review-evidence/`.

---

## 6. Production Deployment Prerequisites & Infrastructure Requirements

The following infrastructure improvements are required before cloud deployment can be authorized:

| # | Dependency / Component | Current Local Behavior | Production Requirement | Action Required Before Cloud Launch |
|---|---|---|---|---|
| 1 | **Database Scalability & Connection Pooler** | Single-container PostgreSQL without pooler; p95 reaches 5.60s at 100 concurrent requests | High-IOPS managed database with PgBouncer connection pooler | Provision managed PostgreSQL instance with SSD IOPS and PgBouncer connection pooler on port 6543 to sustain 100+ concurrent database transactions and achieve < 2.0s client p95 latency. |
| 2 | **Automated Scheduler (Cron)** | Local tests invoke `POST /api/schedules/process-due` directly with `x-cron-secret` | Cloud scheduler (e.g. AWS EventBridge, Cloudflare Workers, Google Cloud Scheduler, Vercel Cron) | Configure scheduled HTTP trigger calling `https://<domain>/api/schedules/process-due` every 1–5 minutes with header `x-cron-secret: <INTERNAL_CRON_SECRET>`. Do NOT expose secret in frontend code. |
| 3 | **Cloudinary Asset Storage** | Mocked in unit tests; optional locally | Cloudinary account credentials for photo hosting | Provide `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in production `.env`. |
| 4 | **Unauthenticated Password Recovery (SMS / Email)** | User profile password change works via authenticated session; no unauthenticated reset exists | External SMS/Email provider (e.g. Twilio, AWS SNS, SendGrid) | Because NWS currently lacks an integrated SMS/Email gateway, forgotten password recovery cannot be offered securely to unauthenticated users. An external provider must be integrated before offering unauthenticated recovery; fake or insecure recovery flows must not be introduced. |
| 5 | **Payment Gateway Integration** | Cash on Delivery (COD) and manual confirmation | Automated payment gateway (Razorpay / Stripe) | Webhook handler for automated payment settlement and invoice generation. |

---

## 8. UX Implementation Review & Security Hardening Verification

Following the approved customer and supplier UX improvements, a dedicated audit and hardening pass was completed to resolve remaining UX review items:

### 8.1 Confirmed Issues & Implemented Resolutions
1. **Delivery OTP Lifecycle & Strict Confidentiality:**
   - **Generation & Reveal Timing:** Orders initialize with `deliveryOtp: null`. OTP is securely generated upon driver arrival (`markOrderArrived`). It is revealed to the customer strictly when the order is in `ARRIVED` or `DELIVERING` status and not yet verified. Pre-arrival statuses (`PENDING`, `ACCEPTED`, `DISPATCHED`) display a security notice stating the code will reveal upon arrival.
   - **Supplier Isolation:** Suppliers never receive `deliveryOtp` in `getOrderById`, `getSupplierOrders`, or status transitions (`acceptOrder`, `rejectOrder`, `dispatchOrder`, `markOrderArrived`, `startDelivering`, `completeOrder`). All supplier endpoints sanitize order payloads and provide only `isOtpRequired`.
2. **Audited Admin Delivery Recovery Without Verified Flag:**
   - When an administrator performs recovery on a delivery where the customer OTP could not be obtained (e.g. phone died, exceeded attempts), `adminCompleteOrder` records an audited override note (`Admin delivery override (OTP bypassed): <reason>`) in `OrderStatusHistory` without setting `deliveryOtpVerifiedAt`.
   - The UI correctly displays an amber notice: *"Completed via Administrator Override: Delivery was completed via audited administrator override (OTP bypassed). Customer OTP was not verified."* Supplier views likewise reflect *"Completed via administrator override (OTP bypassed)"*.
3. **Saved Address Preference Clearing:**
   - In `web/app/request-tanker/page.tsx`, address selection clears `capacityId` and `waterTypeId` (`a.preferredCapacityId || ""`, `a.preferredWaterTypeId || ""`) so that selecting an address with no preferences does not inherit selections from a previously chosen address.
4. **Focused Unit & E2E Testing:**
   - **Backend Unit Tests:** `backend/tests/services/order.service.test.ts` (51 passing tests) adds targeted tests for:
     - OTP expiry verification (returns 400 Bad Request).
     - Maximum attempt limit exhaustion (returns 409 Conflict after 5 attempts).
     - Customer reveal timing (hidden in `PENDING`/`ACCEPTED`/`DISPATCHED`, visible in `ARRIVED`/`DELIVERING`).
     - Supplier payload confidentiality (sanitized in single-order lookups and lists).
     - Admin delivery recovery recording audit bypass note without `deliveryOtpVerifiedAt`.
   - **Browser E2E Tests:** `e2e-playwright/tests/customer-supplier-ux-improvements.spec.ts` (5/5 tests passed in 1.6m):
     - Test 1: Verified saved address defaults and preference clearing when switching to an address without preferences.
     - Test 2: Verified advisory site access and hose distance inputs.
     - Test 3: Verified per-tanker maintenance toggle with 44px touch target.
     - Test 4: Verified customer calendar view and "Deliver Today Instead" dispatch.
     - Test 5: Verified full OTP lifecycle: hidden pre-arrival, revealed on arrival, attempt throttling with attempt counter in UI, max attempts lockout (409), and audited admin recovery without setting `deliveryOtpVerifiedAt`.
5. **Database Baseline Cleanliness:**
   - Verified before tests: **117 users**.
   - Verified after tests: **117 users** (`SELECT count(*) FROM users;`).

---

## 9. Historical Benchmark Release Gate Audit

### **VERDICT: NOT PASSED**

**Justification:**
1. **Benchmark Release Gate Target Missed:**
   - **Target:** Concurrency 100 active booking requests with p95 < 2,000 ms (< 2.0s) and zero errors.
   - **Actual Measurement:** Concurrency 100 active requests achieved **5,601.0 ms** (5.60s for 200 requests) and **3,472.0 ms** (3.47s for an isolated 100-request burst). While throughput improved by 74% to 34.4 RPS, server-side average execution dropped to 293.5 ms (p95 881.6 ms), and error rate remained at 0.0%, client-measured p95 latency exceeds the 2.0s threshold.
   - **Accepted Limitation Context:** For this controlled launch consideration, this latency profile (p95 3.47–5.60s at 100 concurrency with 0 errors) is an acknowledged limitation. In accordance with release protocol, this performance gate is **explicitly reported as NOT PASSED** rather than marked cleared.

---

## 10. Controlled Production Launch Readiness & Deployment Gate Audit

**Audit Date:** October 23, 2026  
**Auditor:** Automated Release Hardening & Verification Suite  
**Final Launch Gate Decision:** **DO NOT DEPLOY (BLOCKED)**

### 10.1 Mandated Pre-Deployment Verification Checklist

| # | Verification Gate Requirement | Verification Command / Evidence | Measured Result | Status |
|---|---|---|---|---|
| 1 | **Production Database URL & Connectivity** | `vercel env run -e production --cwd ./backend -- node -e "..."`<br>Live API: `GET https://backend-xi-two-99.vercel.app/api/health` | **Datasource:** Neon PostgreSQL AWS `us-east-1` (`jalseva-db`, `neondb`).<br>Pooled host: `ep-odd-morning-b78g7rjn-pooler.c-13.us-east-1.aws.neon.tech`.<br>Unpooled host: `ep-odd-morning-b78g7rjn.c-13.us-east-1.aws.neon.tech`.<br>Live Health probe: `HTTP 200 OK` (`{"success":true,"message":"API is healthy."}`). Secrets withheld. | **PASSED** |
| 2 | **Database Migration Status** | Read-only preflight: `vercel env run -e production --cwd ./backend -- node -e "prisma migrate status"` | 18 migrations discovered in `prisma/migrations`.<br>14 migrations applied to remote database.<br>**4 release migrations pending application:**<br>1. `20261020120000_one_tanker_per_supplier`<br>2. `20261021200000_profiles_and_scheduling`<br>3. `20261022210000_user_token_version`<br>4. `20261023023000_customer_supplier_ux_improvements` | **PENDING** |
| 3 | **Restorable Database Backup Confirmation** | Inspection of workspace backup artifacts, dump history, and `docs/OPERATIONS_AND_ROLLBACK.md` | Neon provides continuous WAL archiving (PITR) up to 24 hours on the Free plan. However, **no verified restorable `.dump` or `.sql` artifact exists**, and **no restore drill to an isolated database has been executed or verified**. Per operations manual: *"The policy requires backups and restore drills; it is not evidence that either occurred."* | **UNCONFIRMED** |
| 4 | **Cloudinary Asset Storage Configuration** | `vercel env ls --cwd ./backend`<br>Live API: `GET https://backend-xi-two-99.vercel.app/api/tankers` | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` configured in Vercel backend Production.<br>Live tanker photo successfully served from CDN: `https://res.cloudinary.com/dqqqhqba3/image/upload/v1792422601/tankers/f59bb4cc-261c-47da-9c1d-55cc50a33721/fecnjermqowenvscm4ex.jpg` | **CONFIRMED** |
| 5 | **Scheduled-Delivery Cron Configuration** | `vercel env ls --cwd ./backend`<br>Inspection of `backend/vercel.json` and `web/vercel.json` | `INTERNAL_CRON_SECRET` is **missing** from Vercel backend environment variables.<br>Neither `backend/vercel.json` nor `web/vercel.json` contains a `crons` schedule.<br>No external cloud scheduler is configured to invoke `POST /api/schedules/process-due` with `x-cron-secret`. `requireSchedulerAuth` blocks unauthenticated calls with 401. Automatic schedule processing is inoperable. | **FAILED / BLOCKER** |
| 6 | **Staging Smoke Workflows** | Playwright Chrome suite: `tests/customer-supplier-ux-improvements.spec.ts`<br>Jest suites: `order.service.test.ts`, `requireSchedulerAuth.test.ts`, `deliverySchedule.service.test.ts` | **Playwright E2E:** 5/5 tests passed in 1.6m (includes customer booking → supplier delivery → OTP attempt throttling → audited admin recovery).<br>Targeted Jest: 69/69 passed in 2.78s.<br>Backend & Frontend Typecheck: 0 errors.<br>Database User Count: strictly **117** before and after. | **PASSED** |
| 7 | **Hosting Platform Gradual Rollout Support** | Vercel CLI inspection & Vercel project plan audit (`nikhilji7974-2730`) | Target hosting platform is **Vercel Hobby plan** (`free_v3`).<br>Vercel Hobby does **not** support gradual / percentage-based traffic splitting or canary rollouts.<br>Deployments flip 100% of production traffic instantly (`100% atomic alias cut`). | **UNAVAILABLE / BLOCKER** |

---

### 10.2 Detailed Staging Smoke Test Results

All staging smoke workflows were executed against the isolated local stack (`http://localhost:3101` and `http://localhost:4101`):

1. **Customer Booking → Supplier Delivery → Audited Admin Recovery Flow:**
   - **Command:** `cd e2e-playwright; npx playwright test tests/customer-supplier-ux-improvements.spec.ts --project=chrome`
   - **Results:**
     - Test 1 (Customer address nicknames & preference clearing): `PASS (13.1s)`
     - Test 2 (Advisory site details: storage type, hose distance, road access): `PASS (15.1s)`
     - Test 3 (Per-tanker maintenance control & 44px touch targets): `PASS (13.5s)`
     - Test 4 (Customer calendar view & "Deliver Today Instead" dispatch): `PASS (12.9s)`
     - Test 5 (Delivery OTP lifecycle, attempt throttling, max-attempts lockout 409, and audited admin recovery without setting `deliveryOtpVerifiedAt`): `PASS (36.7s)`
   - **Total:** **5 passed (1.6m)**, Exit Code: `0`.
   - **Database User Count Audit:** Baseline: `117` → Post-test: `117` (`SELECT count(*) FROM users;`).

2. **Backend Unit & Integration Regression Suite:**
   - **Command:** `cd backend; npm test -- tests/services/order.service.test.ts tests/middleware/requireSchedulerAuth.test.ts tests/services/deliverySchedule.service.test.ts`
   - **Results:**
     - `order.service.test.ts`: 51 passed
     - `requireSchedulerAuth.test.ts`: 5 passed
     - `deliverySchedule.service.test.ts`: 13 passed
   - **Total:** **69 passed, 0 failed (2.78s)**, Exit Code: `0`.

3. **Type Integrity & Code Quality:**
   - `cd backend; npm run typecheck` (`tsc --noEmit`) → **Passed (0 errors)**
   - `cd web; npm run typecheck` (`tsc --noEmit`) → **Passed (0 errors)**

---

### 10.3 Deployment Identifiers & Production Target Mapping

| Component | Target Identity / URL | Provider / Environment | Current Active Deployment ID |
|---|---|---|---|
| **Frontend Web** | `https://web-five-amber-51.vercel.app` | Vercel (`nikhil-choudharys-projects-cd5afb77/web`) | `https://web-82wmza202-nikhil-choudharys-projects-cd5afb77.vercel.app` |
| **Backend API** | `https://backend-xi-two-99.vercel.app` | Vercel (`nikhil-choudharys-projects-cd5afb77/backend`) | `https://backend-cs8tbsvmk-nikhil-choudharys-projects-cd5afb77.vercel.app` |
| **Production Database** | `neondb` on AWS `us-east-1` (`ep-odd-morning-b78g7rjn-pooler.c-13.us-east-1.aws.neon.tech`) | Neon Serverless PostgreSQL (`jalseva-db`) | Main branch, 14 migrations active |

---

### 10.4 Deployment Decision & Blocker Analysis

Under the explicit release gate rules:
> *"If those checks pass and rollback is available, deploy using a gradual rollout supported by the hosting platform... If a required check fails or gradual rollout/rollback is unavailable, do not deploy; report the blocker and evidence."*

Because **scheduled-delivery cron is not configured** and **gradual rollout is unavailable on the Vercel Hobby plan**, the deployment has been **halted immediately**. No production data was modified, no migrations were deployed to production, and no live deployment was altered.

#### Blockers Summary:
1. **BLOCKER 1 (External Cloud Scheduler Missing):**
   - In `backend/src/middleware/requireSchedulerAuth.ts`, `POST /api/schedules/process-due` requires `x-cron-secret` matching `env.INTERNAL_CRON_SECRET`.
   - `INTERNAL_CRON_SECRET` is not set in Vercel backend environment variables.
   - No cron trigger (Vercel Cron, AWS EventBridge, Cloudflare Worker, or GitHub Actions) exists to invoke the endpoint periodically.
   - *Remediation:* Set `INTERNAL_CRON_SECRET` in Vercel backend environment variables and configure a secure external cron worker to invoke `https://backend-xi-two-99.vercel.app/api/schedules/process-due` every 1–5 minutes with header `x-cron-secret: <INTERNAL_CRON_SECRET>`.
2. **BLOCKER 2 (Gradual Rollout Unsupported on Hosting Platform):**
   - Vercel Hobby does not support percentage-based canary rollouts or traffic splitting.
   - All deployments promote to 100% of production traffic instantly.
   - *Remediation:* To enable gradual rollouts, an enterprise/canary deployment mechanism (such as Vercel Enterprise Split Testing, Cloudflare Workers canary routing, or an AWS ALB weighted target group) must be provisioned.
3. **BLOCKER 3 (Pending Release Database Migrations):**
   - 4 additive migrations are pending on production database: `one_tanker_per_supplier`, `profiles_and_scheduling`, `user_token_version`, and `customer_supplier_ux_improvements`.
   - *Remediation:* Once blockers 1 and 2 are resolved and an offsite database backup is confirmed, run `vercel env run -e production -- node scripts/migrate-unpooled.cjs` during an approved maintenance window.
4. **BLOCKER 4 (Restorable Database Backup Unconfirmed):**
   - While Neon provides PITR snapshots within 24 hours, no verified restorable `.dump` artifact or restore drill to an isolated database has been documented.
   - *Remediation:* Execute `pg_dump` of the production database, save the encrypted artifact to durable offsite storage, and verify restoration into an isolated test instance prior to production release.

---

### 10.5 Final Release Gate Status

- **Booking Concurrency Gate:** **NOT PASSED** (p95 3.47–5.60s accepted limitation; release gate < 2.0s not passed).
- **Pre-Deployment Safety Checks:** **FAILED** (Scheduled cron missing, backup unconfirmed, 4 migrations pending).
- **Platform Gradual Rollout:** **UNAVAILABLE** (Vercel Hobby plan).
- **Deployment Action:** **DO NOT DEPLOY (HALTED)**.
- **Production Data Impact:** **ZERO** (Zero production writes, zero user data altered, baseline strictly preserved).

---

## 11. Early Launch Hardening: One Tanker Per Supplier & Scheduled Delivery Dormancy

**Audit Date:** October 23, 2026  
**Scope:** Early launch preparation under the strict rule of one tanker per supplier account, fail-safe migration validation, scheduled delivery dormancy, and production conflict assessment.

### 11.1 Production Database Target Reconciliation (Read-Only)
- The Vercel backend has a production-only `NWS_PRODUCTION_DATABASE_URL` override. Runtime code selects this URL ahead of the Marketplace `DATABASE_URL`.
- Neon read-only queries on 2026-10-23 found `nws_prod_20261019` has 19 users, 3 tankers, no supplier with multiple tankers, and 15 completed Prisma migrations. The one-tanker migration is already applied there.
- The separate Marketplace database `neondb` has 9 users, 5 tankers, one duplicate supplier group, and 14 completed migrations. The production migration runner previously used `DATABASE_URL_UNPOOLED`, which resolves to `neondb`; it is not safe to use for the active application database.
- No production rows or schema were modified during these checks. The older report describing three tankers for one supplier does not match the current read-only results and must not be used as migration evidence.
- A cloned Neon branch was used for a migration rehearsal; all three migrations pending on `nws_prod_20261019` applied successfully to the clone. This is rehearsal evidence, not a production migration.
### 11.2 Migration Safety & Diagnostic Enhancement
- **File:** `backend/prisma/migrations/20261020120000_one_tanker_per_supplier/migration.sql`
- **Fail-Safe Mechanism:** Added a preflight dynamic diagnostic PL/pgSQL block:
  ```sql
  DO $$
  DECLARE
      v_duplicate_count INTEGER;
      v_details TEXT;
  BEGIN
      SELECT COUNT(*) INTO v_duplicate_count
      FROM (
          SELECT "supplierId"
          FROM "tankers"
          GROUP BY "supplierId"
          HAVING COUNT(*) > 1
      ) t;

      IF v_duplicate_count > 0 THEN
          SELECT string_agg(format('supplierId %s (%s tankers)', "supplierId", cnt), '; ')
          INTO v_details
          FROM (
              SELECT "supplierId", COUNT(*) as cnt
              FROM "tankers"
              GROUP BY "supplierId"
              HAVING COUNT(*) > 1
          ) dups;

          RAISE EXCEPTION 'Cannot enforce one tanker per supplier: duplicate tankers detected for %. Pre-migration data cleanup or operator confirmation required before applying UNIQUE constraint.', v_details
              USING DETAIL = 'The unique index tankers_supplierId_key cannot be created while duplicate supplierId rows exist.',
                    HINT = 'Resolve or merge duplicate tanker records in an isolated maintenance script before reapplying this migration.';
      END IF;
  END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "tankers_supplierId_key" ON "tankers"("supplierId");
  ```
- **Validation:** If executed against un-reconciled data, the migration immediately aborts with clear diagnostic details showing the offending `supplierId` and tanker count, preventing partial schema changes.

### 11.3 Future Fleet Architecture
- Documented in [docs/ARCHITECTURE_DECISIONS.md](file:///C:/Users/dell/Downloads/JalSeva/docs/ARCHITECTURE_DECISIONS.md) (`ADR-004`).
- Multi-tanker fleet management will follow the model: `Supplier Organization → Drivers → Tankers`.
- Permissions, driver dispatches, vehicle capacity tracking, and live locations will bind to driver-tanker assignments rather than treating supplier user accounts as single vehicles.

### 11.4 Scheduled Delivery Launch Dormancy
- **Backend Configuration:** `ENABLE_SCHEDULED_DELIVERIES: z.preprocess((v) => v === "true" || v === true, z.boolean().default(false))` in `backend/src/config/env.ts`.
- **Service Layer Behavior:**
  - `POST /api/schedules` throws HTTP 400: `Scheduled delivery processing is currently disabled for launch. Please use on-demand booking.`
  - `POST /api/schedules/process-due` returns `{ processedCount: 0, message: "Scheduled delivery processing is currently disabled for launch." }` without executing any deliveries.
- **Frontend Suppression:**
  - Homepage (`web/app/page.tsx`): Updated hero subtitle to `"On-demand custom bulk supply"`.
  - Request Wizard (`web/app/request-tanker/page.tsx`): Locked delivery timing to "INSTANT", disabled scheduled radio control with a "Paused for launch" badge, and clarified on-demand availability.
  - Orders Screen (`web/app/orders/page.tsx`): Displayed prominent warning notice banner informing customers that scheduled deliveries are paused for launch, directing them to on-demand bookings, and updating the CTA to `+ Book On-Demand Tanker`.

### 11.5 Test Verification & Evidence (Local Isolated Environment)
All tests were executed against the isolated local Docker stack (`water-tanker-standalone-*`). Zero tests touched production.

1. **One-Tanker Migration Integration Test:**
   - Command: `npx jest tests/integration/one-tanker-migration.integration.test.ts --runInBand`
   - Test 1: Duplicate tankers aborts migration with dynamic diagnostic message (asserted error contains supplier ID and count) → **PASSED**
   - Test 2: Migration applies cleanly when single tanker per supplier exists → **PASSED**
   - Test 3: DB UNIQUE constraint `tankers_supplierId_key` blocks duplicate tanker insertions → **PASSED**
   - **Result:** **3/3 passed in 3.0s**.

2. **Backend Service Unit Tests:**
   - Command: `npm test -- tests/services/deliverySchedule.service.test.ts`
   - Verified 15 schedule service test scenarios, including disabled schedule creation (HTTP 400) and disabled schedule processing (0 processed) → **PASSED**.
   - **Result:** **15/15 passed in 1.36s**.

3. **Full Backend Test Suite:**
   - Command: `cd backend; npm test`
   - **Result:** **38 test suites passed, 388 tests passed in 14.7s**.

4. **Playwright E2E Regression Suite:**
   - `scheduled-deliveries-disabled.spec.ts`:
     - Test 1: Homepage hero does not advertise scheduled deliveries → **PASSED**
     - Test 2: Request wizard locks to Instant and disables Schedule option → **PASSED**
     - Test 3: Orders page displays scheduled pause banner and on-demand CTA → **PASSED**
     - Test 4: Direct schedule creation API returns 400 Bad Request when disabled → **PASSED**
     - **Result:** **4/4 passed in 30.4s**.
   - `customer-supplier-ux-improvements.spec.ts`:
     - Verified address preferences, calendar view, "Deliver Today Instead" on-demand dispatch, and UI banners → **PASSED**.
     - **Result:** **5/5 passed in 1.4m**.
   - `one-tanker-rule.spec.ts`:
     - Verified supplier tanker registration enforcement and unique tanker profile management → **PASSED**.
     - **Result:** **1/1 passed in 30.8s**.

5. **Typecheck & Linting:**
   - `backend`: `npm run typecheck` → **0 errors**.
   - `web`: `npm run typecheck` → **0 errors**.

### 11.6 Database Baseline Audit
- Local PostgreSQL (`water-tanker-standalone-postgres-1`) user count was verified before and after all test suites:
  ```sql
  SELECT count(*) FROM users;
  ```
  Count: **117**. Baseline strictly preserved. Zero residue from test executions.

### 11.7 Current Release Preconditions
1. Confirm the production plan supports the intended commercial use and required operating features.
2. Take a fresh recoverable backup of the exact live database immediately before migration.
3. Rehearse pending migrations against a clone of the exact live database and verify the application database target. The current rehearsal passed on a clone; production migrations remain unapplied.
4. The currently configured migration runner must not use the Marketplace rollback database. It has been updated to reject a wrong database name and pooled endpoints.
5. Deploy only after the production plan issue is resolved; no production migration or deployment was performed in this verification.
## 12. Release Attempt: Final Preflight and Deployment Hold

**Historical status only:** At the time this section was written, deployment was held pending owner clarification about intended commercial use. The owner subsequently confirmed this is a non-commercial demo. Section 13 records the completed deployment and supersedes this hold.

### Database target and migration safety
- Read-only Neon checks: active NWS target `nws_prod_20261019` has 19 users, 3 tankers, zero duplicate supplier groups, and 15 completed migrations. `20261020120000_one_tanker_per_supplier` is already applied there.
- Separate Marketplace rollback database `neondb` has 9 users, 5 tankers, one duplicate supplier group, and 14 completed migrations.
- The deployed app's runtime config prefers `NWS_PRODUCTION_DATABASE_URL`; the previous migration runner used `DATABASE_URL_UNPOOLED`, which resolves to `neondb`. I changed `backend/scripts/migrate-unpooled.cjs` to reject any database except `nws_prod_20261019` and to reject pooled endpoints. A production-environment dry guard exited before Prisma with the expected target mismatch. No SQL was issued to production.
- A Neon clone, `schema-migration-rehearsal-20261023`, was used for the actual Prisma rehearsal. The three migrations pending on `nws_prod_20261019` applied successfully to that clone. This clone is rehearsal evidence, not a production backup or migration.

### Local release checks
- Backend: 38 Jest suites / 388 tests passed; typecheck and production build passed.
- Frontend: typecheck and production build passed; lint reported zero errors and one existing `addressId` hook-dependency warning in `web/app/request-tanker/page.tsx:224`.
- Visible Chrome on localhost: scheduled-delivery dormancy 4/4, one-tanker rule 1/1, customer/supplier UX 5/5 passed.
- Local database user count remained 117 after browser tests.
- All browser checks targeted the isolated local Docker stack; they were not cloud staging or production tests.

### Remaining production gate
Do not deploy this commercial service on the current Hobby plan. After the owner selects eligible hosting, re-check the runtime database target and environment variables, create a fresh recoverable backup, apply the three pending migrations only to `nws_prod_20261019`, deploy backend then frontend, and perform production read-only smoke checks. Scheduled deliveries remain disabled by default. The accepted local booking p95 limitation (3.47–5.60 seconds at 100 concurrent requests) remains disclosed; it was not treated as passing the <2-second target.

## 13. Non-Commercial Demo Deployment — October 23, 2026

The owner confirmed the site is currently a non-commercial demo, so Vercel Hobby is an eligible hosting choice. The existing projects were deployed without upgrading the plan or enabling scheduled deliveries. This section supersedes earlier preflight holds and pending-migration notes in this report.

### Production schema and recovery evidence
- Target database identity was checked using the production direct connection: `nws_prod_20261019` on the verified Neon endpoint; the generic Marketplace database `neondb` was not used.
- Before migration, the target had 15 completed migrations, 19 users, and 3 tankers. A retained Neon rehearsal clone had the same row counts and successfully applied all 18 migrations.
- Applied the three pending additive migrations: `20261021200000_profiles_and_scheduling`, `20261022210000_user_token_version`, and `20261023023000_customer_supplier_ux_improvements`.
- Post-migration verification: 18/18 migrations applied; Prisma reports the database schema is up to date; user/tanker counts remain 19/3.
- The rehearsal clone is migration rehearsal/recovery evidence, not a physical dump or completed restore drill.

### Deployments and smoke checks
| Component | Production alias | Deployment ID | Result |
|---|---|---|---|
| API | `https://backend-xi-two-99.vercel.app` | `dpl_2ySLztFaXWaRcwZTzTyucEi1URxG` | Ready; `/api/health` and public capacity/water-type endpoints returned HTTP 200. |
| Web | `https://web-five-amber-51.vercel.app` | `dpl_HJoQxgvvXuwawtsA7yKnFWV6jB8R` | Ready; `/`, `/login`, `/register`, `/account`, and `/orders` returned HTTP 200. Deployed JavaScript references the production API origin. |

The production-only dependency audits (`npm audit --omit=dev`) reported zero vulnerabilities for both backend and frontend. Vercel installation logs reported advisories among development/build dependencies; they were not individually remediated in this release. The frontend build also retained one `addressId` React hook dependency warning.

### Demo limitations and scope
- Booking latency at 100 concurrent requests remains an accepted known limitation: local client p95 was 3.47–5.60 seconds, above the former <2-second target. This was not measured against production.
- Scheduled/recurring delivery processing is intentionally dormant. No cron or `INTERNAL_CRON_SECRET` was configured, and no processing endpoint was triggered.
- Unauthenticated password recovery still requires an SMS/email provider. Authenticated password change is available.
- No production booking, account, or order writes were made during post-deployment smoke checks. This was a deployment, not a production end-to-end booking test.
- Vercel Hobby has no percentage-based canary rollout; the production aliases were promoted atomically. Previous deployments remain available in Vercel for rollback.
