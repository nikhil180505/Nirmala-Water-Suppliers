# Changes and Test Report — 2026-10-13

## 1. Bugs fixed (root causes)

| # | Bug | Root cause | Fix |
|---|---|---|---|
| 1 | After any page refresh, suppliers and admins were bounced to the home page, and customers saw "Customer request only" | `authService.me()` stored the `{ user }` wrapper as the user, so `user.role` was undefined after a session restore. Found while testing in Chrome. | `web/services/authService.ts` now unwraps `.user`. |
| 2 | Reject could overwrite an ACCEPTED request with EXPIRED | Unconditional `update` after counting pending offers; this raced with a concurrent accept | Conditional `updateMany(status = SEARCHING)`. The offer reject itself is also conditional, so a double reject returns 409. |
| 3 | Expiry only happened while the customer polled; offers stayed PENDING | Expiry was triggered only by customer reads | Batch `expireOverdueRequests()`: a fixed number of set-based statements, expiring offers and requests and notifying customers. It runs on customer reads and in a 15 s server sweep. |
| 4 | Customer request payload leaked the email/phone of **every offered supplier** | `requestInclude` exposed offers with supplier user data | The customer view now exposes only the accepting supplier (name and phone) and offer id/status. |
| 5 | Double-clicked or concurrent order transitions could write twice | Read-then-write transitions | Compare-and-set `updateMany(id, status = from)` plus history row in one transaction. A lost race returns 409. |
| 6 | A tanker already on a delivery still got offers and could win more requests | No availability rule existed | Derived availability: a tanker with an ACCEPTED, DISPATCHED, ARRIVED or DELIVERING order is excluded from matching, and acceptance takes a `FOR UPDATE` row lock. The tanker is free again automatically after COMPLETED, CANCELLED or REJECTED. |
| 7 | 429s from status polling | The limiter was keyed by IP. Behind Docker Desktop port publishing, all browsers share one source IP, so polling users shared a single platform-wide bucket. The login limiter (10 per 15 min per IP) was platform-wide for the same reason. | The global limit is keyed per authenticated user (per IP when anonymous) and skips `/api/health`. The auth limit is keyed by IP + email and configurable (`AUTH_RATE_LIMIT_MAX`). Rate limiting is still enabled. |
| 8 | Payment could be re-confirmed, or its method changed after payment | No status guard on payment writes | Payment writes are conditional on `PENDING`. A second confirm is idempotent; changing the method after payment returns 409. `confirmedBy` and `paidAt` are recorded. |
| 9 | No way to choose Cash/Online before acceptance | Missing field | `tanker_requests.paymentMethod` (default COD), copied onto the order's payment record. |
| 10 | Customer could not cancel a searching request | Missing endpoint | `POST /api/tanker-requests/:id/cancel`: conditional, SEARCHING only, and closes the offers. |
| 11 | Request page kept polling forever; supplier order page polled every 5 s with `setInterval` | Polling never stopped and requests could overlap | `usePolling` hook: sequential `setTimeout`, stops on terminal states, unmount, and 401/403/404. |
| 12 | Customer navigation link had no origin; navigation was not validated | Ad-hoc URL strings | `buildDirectionsUrl(supplier saved location → delivery address)` with coordinate validation, shown only for ACCEPTED, DISPATCHED, ARRIVED and DELIVERING. |
| 13 | Header overflowed sideways on phones (390 px) | The header row did not wrap | Responsive header. The nav wraps to its own row and the email is hidden on small screens. Found in Chrome. |
| 14 | Geolocation could leave spinners running, or give a misleading "unsupported" message on insecure LAN origins | Duplicated per-component logic | `utils/geolocation.ts`: checks for a secure context first and never calls the API on insecure origins. Every outcome settles, including a 20 s backstop, and denied, timeout and unavailable each get a clear message. |
| 15 | `npm ci` failed in the backend | `package-lock.json` listed `bcrypt` while `package.json` uses `bcryptjs` | Lockfile regenerated. |
| 16 | 2 of 3 Jest suites crashed; 1 test was stale | Env validation ran at import time with no env; the test predated the GPS check | `tests/setupEnv.ts` added; the test was updated. |
| 17 | Supplier with invalid coordinates or a NULL address could be treated as (0, 0) | `Number(null) === 0` | Shared `utils/geo.ts` `isValidCoordinate` rejects null, empty and out-of-range values. |
| 18 | Real `.env` with JWT secrets was in the ZIP, along with `patch.py` (a temporary script pointing at `/mnt/data`) | Packaging | Both removed. `.env.example` is now fully documented. |

## 2. Database changes

Migration `backend/prisma/migrations/20261013090000_payment_method_and_request_cancel` is **additive only**:

- `tanker_requests.paymentMethod "PaymentMethod" NOT NULL DEFAULT 'COD'`
- `tanker_requests.cancelledAt TIMESTAMP(3) NULL`
- `payments.confirmedBy TEXT NULL`
- index `orders(tankerId, status)`

No tables were renamed. The mappings `TankerRequest → tanker_requests` and `TankerRequestOffer → tanker_request_offers` are unchanged.

Upgrade was verified on a database holding the two old migrations plus sample rows. All rows were preserved, old requests defaulted to COD, and `prisma migrate diff` showed no drift.
(The only reported difference is pre-existing and harmless: DB-side `gen_random_uuid()` defaults on `id` columns. Prisma generates ids client-side, so it was left alone.)

## 3. Files changed

**Backend**
- New: `src/config/business.ts`, `src/utils/geo.ts`, the migration above, `tests/setupEnv.ts`, `tests/services/{geo,order.rules,tankerRequest.service}.test.ts`, `scripts/e2e-api-test.mjs`.
- Modified: `prisma/schema.prisma`, `src/repositories/{tankerRequest,order,tanker}.repository.ts`, `src/services/{tankerRequest,order}.service.ts`, `src/controllers/tankerRequest.controller.ts`, `src/routes/tankerRequest.routes.ts`, `src/validators/tankerRequest.validators.ts`, `src/middleware/{rateLimiter,authRateLimiter}.ts`, `src/config/env.ts`, `src/app.ts`, `src/server.ts`, `jest.config.js`, `tests/services/order.service.test.ts`, `package-lock.json`, `.env.example`.

**Web**
- New: `hooks/usePolling.ts`, `utils/navigation.ts`, `utils/payment.ts`.
- Rewritten: `utils/geolocation.ts`, `app/requests/[id]/page.tsx`, `app/orders/page.tsx`, `app/supplier/orders/[id]/page.tsx`, `features/supplier/components/IncomingRequests.tsx`.
- Modified: `app/orders/[id]/page.tsx`, `app/request-tanker/page.tsx`, `app/supplier/orders/page.tsx`, `app/supplier/layout.tsx`, `app/admin/layout.tsx`, `components/layout/Header.tsx`, `features/supplier/components/ServiceLocation.tsx`, `features/addresses/components/AddNewAddressForm.tsx`, `features/tankers/components/HomeSearchForm.tsx`, `services/{authService,tankerRequestService}.ts`, `types/{order,tankerRequest,tanker}.ts`.
- Unchanged and verified: `PhotoManager.tsx` (complete, compiles), `next.config.mjs` (Cloudinary `remotePatterns`, `unoptimized: true`).

**Root:** `README.md` (new), `.env.example`, `docker-compose.yml` (header comment, `AUTH_RATE_LIMIT_MAX`, `TRUST_PROXY`), `docker-compose.standalone.yml` (new, optional). Old notes moved to `docs/history/`.

New API endpoint: `POST /api/tanker-requests/:id/cancel` (customer).
`POST /api/tanker-requests` accepts an optional `paymentMethod: "COD" | "ONLINE"`.
`POST /offers/:id/accept` now returns the full order.

## 4. Verification report

Environment: macOS, Node 20.19.6, PostgreSQL 16 (an isolated throwaway instance), Docker Desktop 28.0.1, Google Chrome (headless via Puppeteer).
The user's Windows machine and existing database were **not** available, so nothing was run against them.

| Test | Result | Evidence |
|---|---|---|
| Backend TypeScript build (`npm run build`, seed and admin tsconfigs) | PASS | All three compile. |
| Backend unit tests (`npm test`) | PASS | 6 suites, 112 tests. Previously 2 suites crashed. |
| Prisma validate / generate | PASS | |
| Migrations on an empty DB | PASS | `migrate deploy` applied all 3. |
| Migration upgrade on an existing DB with data | PASS | Rows preserved, defaults correct, no drift. |
| Seed (twice, idempotent) and create-admin | PASS | Both locally and inside the Docker container. |
| Web typecheck and `next build` | PASS | 23 routes built. |
| Docker image builds (backend, web) | PASS | `docker compose -f docker-compose.standalone.yml up -d --build` |
| Docker startup and health checks | PASS | Postgres, backend and web all `healthy`; `/api/health` 200; web 200. |
| E2E API suite against the Docker stack | PASS | 78/78. |
| Default `docker-compose.yml` (external network) | NOT VERIFIED (run) / PASS (config) | `docker compose config` is valid. The external network/container doesn't exist on the test machine. |
| Authentication: register, login, 401, 403, refresh without cookie (no loop) | PASS | E2E. |
| Session restore after refresh, all roles | PASS | Chrome (bug #1 fixed). |
| Matching: wrong capacity, wrong water type, >25 km, no coordinates, inactive tanker, rejected, pending, suspended supplier all excluded; one offer per supplier | PASS | E2E (11 checks). |
| Another customer's address refused; non-UUID ids refused | PASS | E2E. |
| Duplicate submit returns the same request | PASS | E2E. |
| Customer view hides other suppliers' contact details | PASS | E2E. |
| Concurrent acceptance, single winner | PASS | E2E plus a stress test: 10 rounds × 8 suppliers accepting simultaneously, each round exactly one 200, seven 409s, one order. |
| Accept someone else's offer, or a request id as an offer id → 404 | PASS | E2E. |
| Reject recorded, double reject 409; all rejected → EXPIRED | PASS | E2E. |
| Expiry after 60 s; late accept 409; incoming list cleared | PASS | Full E2E run with the real wait: 81/81. |
| Background sweeper expires requests nobody is polling (offers too) | PASS | DB check about 13 s after the deadline, plus the server log line. |
| Customer can cancel a searching request; cancelled request cannot be accepted | PASS | E2E and Chrome. |
| History (accepted, expired, cancelled) after refresh and re-login | PASS | E2E and Chrome. |
| Lifecycle: valid steps; skipped steps 409; double-click Start trip gives one 200 and one 409 | PASS | E2E and Chrome (only the correct button is shown at each status). |
| Mark Arrived without GPS | PASS | E2E and Chrome. |
| Complete: missing coordinates 400, about 1 km away 409, within 200 m 200 | PASS | E2E, unit tests and Chrome (simulated GPS). |
| Geolocation permission denied shows a message, no stuck spinner | PASS | Chrome. |
| Insecure LAN origin (http://192.168.x.x): geolocation not called, HTTPS message shown, no crash | PASS | Chrome (desktop engine; not tested on a physical phone). |
| Navigation URL has supplier origin and customer destination; hidden after completion or cancellation | PASS | Chrome (checked the href) and E2E. |
| Payments: method stored; completion leaves payment PENDING; customer 403 and other supplier 404 on confirm; confirm only from ARRIVED onward; idempotent; method locked after paid; customer sees Paid | PASS | E2E, unit tests and Chrome. |
| Online not presented as gateway-confirmed | PASS | Chrome screenshot text: "Confirmed by the supplier (no payment gateway involved)". |
| Tanker availability restored after completion and after cancellation | PASS | E2E. |
| Duplicate review returns 409 | PASS | E2E. |
| Login brute force throttled per account while other users still log in | PASS | E2E. |
| Admin approve supplier via UI (including after refresh) | PASS | Chrome. |
| Polling stops when nothing is active | PASS | Chrome: 0 order API calls in 25 s idle on My orders. |
| Mobile layout at 390 px (request form, request status, order page) | PASS | Chrome (bug #13 fixed). |
| Photo upload, reorder, primary and delete with Cloudinary | NOT VERIFIED | No Cloudinary credentials. Component compiles; backend warns when unconfigured, and unrelated features work. |
| Windows / PowerShell commands | NOT VERIFIED | Written for Windows, tested on macOS equivalents. |

## 5. Remaining limitations

- **No payment gateway.** "Online" is recorded and confirmed manually by the supplier. Hook point: `markPaymentReceived` / `updatePaymentMethod` in `order.service.ts`, plus the `transactionId` field and the `FAILED`/`REFUNDED` enum values.
- **No live GPS tracking.** Location is sampled only for the service-location setting, address capture, and Complete Delivery.
- **No supplier-side cancellation** of an accepted order (there was none before). A supplier who cannot deliver must contact the customer, who can cancel while the order is ACCEPTED.
- **Suspension takes up to 15 minutes to take effect** on an already-issued access token (`JWT_ACCESS_EXPIRES_IN`). Matching and acceptance check suspension immediately.
- `CLIENT_ORIGIN` is a single origin. Opening the site from a phone via a LAN IP needs `CLIENT_ORIGIN` and `NEXT_PUBLIC_API_URL` set to that IP. Geolocation still requires HTTPS there (browser rule).
- Upload validation trusts the browser-declared MIME type (JPEG/PNG/WEBP, 5 MB); Cloudinary rejects non-images.
- The request window (60 s), radius (25 km) and completion radius (200 m) are code constants in `backend/src/config/business.ts`, not environment variables.
- `next@14.2.15` has a published security advisory (npm warns on install). It was not upgraded in this round to avoid an unverified framework change; upgrading to the latest 14.2.x patch is recommended.
- The legacy direct-booking flow (`/tankers`, `/book/[tankerId]`, PENDING orders) is preserved and was not re-tested beyond build and type checks.


## 5. Follow-up UI audit fixes — 2026-10-13

The latest Playwright evidence confirmed three product findings and one test-selector defect:

- The logged-in customer homepage still displayed the public account-creation CTA. The homepage now renders role-specific next steps and only shows the registration CTA to signed-out visitors; the footer account links are also session-aware.
- The address limit was set to 10 in the API, while the product requirement is three. The backend limit is now three, with a new service unit test for rejecting a fourth address. Both booking and nearby-request screens hide the add-address action at the limit and explain how to proceed. A current-location request cannot silently create a fourth saved address.
- The failed nearby-request assertion expected `Sector 1`, but the test helper used `/\d+/` against labels such as `E2E Home 1`, accidentally reading the `2` in `E2E`. The helper now reads the final digits, so the test matches the address it actually creates. Evidence showed the supplier did receive the nearby request; this was a test-data mismatch, not a missing offer.
- Homepage, header, footer, buttons, cards, address selection and request/booking screens received a responsive visual refresh: clearer hierarchy, improved spacing, stronger states, accessible focus indicators, mobile-friendly controls and role-aware actions.

**Verification note:** the supplied evidence ZIP was inspected. Its workflow failed only at the address text assertion described above, after the supplier dashboard showed the offer. The source was updated, but a clean full build and Playwright rerun still needs to be run on the user's Docker environment. No database reset or destructive data cleanup was performed.
