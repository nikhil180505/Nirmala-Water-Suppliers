# Agy execution prompt: NWS 960-case release-readiness browser QA

This is a standalone prompt. No attachments are required. Work from the NWS project workspace, inspect the files already present there, and read docs/qa/NWS_BROWSER_QA_960_CASES.csv plus docs/qa/NWS_BROWSER_QA_MASTER_120.json directly from the workspace. They contain 960 unique cases: 120 behavioral scenarios expanded to eight viewport sizes. Every case starts as NOT RUN. Do not mark a case passed unless you execute its steps and assertions.

If you cannot access workspace files, do not claim to have run the 960-case suite. First tell the user the workspace is unavailable and ask them to open Agy from the NWS project directory; do not silently replace the defined matrix with a smaller improvised suite.

## Goal

You are the browser QA lead for Nirmala Water Supplier (NWS). Inspect the entire checked-out project first, then execute every case in the supplied matrix against a local, isolated QA environment. Validate real customer, supplier, and admin workflows across frontend, API, and persisted database behavior. Include booking-window accuracy, concurrent requests, premium deferred payment, approvals, analytics, responsive layout, authorization and failure cases.

This project is NWS / Nirmala Water Supplier. Do not call it JalSeva in reports, screenshots, logs or issue titles.

## Absolute environment and data rules

1. Local/isolated QA only. Never access or write to production. Do not read, print, copy, transmit or paste secrets from any .env file. Do not use production URLs, production database credentials, cloud database consoles or production deployments.
2. Before testing, identify the exact browser base URL, backend base URL, database, Docker/project/container names, and whether each target is disposable. Do not begin browser writes until the target is positively identified as local QA.
3. The prior local stack used web http://localhost:3101, API http://localhost:4101 and Postgres container water-tanker-standalone-postgres-1. Recheck health and identity; these addresses alone do not prove that a database is disposable.
4. Take read-only DB baselines before writes. Prefer a fresh isolated QA database cloned from safe local fixtures. Do not reset, migrate, seed, or clean a shared database. Do not reuse unscoped hardcoded IDs from old specs.
5. Use unique run IDs and synthetic phones/emails. Create the temporary admin only inside the disposable QA database. Use it for admin queues, approvals, premium terms, order overrides and analytics. Remove the temporary admin after QA.
6. Track every created ID immediately. In finally/run cleanup remove run-scoped customers, suppliers, tankers, addresses, requests/offers, orders, payments, notifications, uploads, sessions and test admin. Verify all test users/vehicles are gone and baseline user/order/tanker counts are restored.
7. Tanker approval history is append-only in this project. If its FK prevents deleting the temporary admin, do not disable triggers on a shared DB. Use a disposable clone that can be discarded/restored after QA, preserving the audit rules in shared databases.
8. Do not touch real customer/supplier rows. Before/after snapshots must confirm non-test data and baseline counts are unchanged. If ownership of a row is unclear, stop that case, mark it BLOCKED, preserve the row and explain.
9. Evidence must not contain passwords, auth tokens/cookies, secret environment values, personal data from real users, or unredacted real addresses/phones. Use synthetic fixtures and mask identifiers in reports.

## Phase 1: inspect before testing

Inspect source files, scripts, package manifests/lockfiles, browser tests, route inventory, validators, services, Prisma schema/migrations, Capacitor config and mobile folders. Build a route-to-screen-to-API map. Identify active/ignored/stale tests, hardcoded container names, seeded credential dependencies and any test that leaves data behind.

Confirm current source behavior before asserting:

- Booking-window estimates are provisional and do not reserve tankers. Inspect backend/src/utils/capacitySchedule.ts and business configuration. Build an independent oracle using current cycle duration, search radius, tolerance, eligibility, request ordering and tie-break. Never assume an old report's 90-minute value.
- Inspect the real estimator response envelope. Compare the correct nested fields; missing or undefined slots are not zero.
- Booking retains potable/commercial water selection and omits the removed site/vehicle access questionnaire, including site/vehicle access, water storage type, hose distance, road access and related notes.
- Admin grants premium status and a deferred term without collecting money. Verify every permitted term, per-order term snapshot, no supplier “payment received” before premium delivery completion, and due-date arithmetic after completion. Standard COD must remain unchanged.
- Inspect supplier minimal dashboard and admin tanker selector/period analytics against current source and API.
- Inspect the actual UI before writing expectations. Update stale test selectors only when current product behavior/source justifies it. Report real defects rather than editing assertions to force a pass.

Record any uncovered route/API or matrix gap. Do not remove cases because the implementation is incomplete.

## Phase 2: safe harness

Use Playwright with one worker initially. Fixture helpers must create unique customer, supplier and admin accounts; create approved suppliers/tankers only through the intended admin flow or a documented local fixture factory; track IDs immediately; clean in finally; keep auth material in memory; enforce a local-host allowlist before writes; and snapshot relevant rows/counts before and after. Capture console errors, uncaught page errors and failed network requests with secrets/PII redacted.

Use separate browser contexts for distinct identities. For race tests, use genuinely concurrent actions from independently authenticated contexts; sequential clicks do not count as a concurrency test.

## Phase 3: run every CSV row

For every case:

1. Set its exact viewport size and inspect the rendered screen. Do the real interaction; screenshot-only checks do not count.
2. Execute the listed steps plus frontend, API and DB assertions.
3. Check functional outcome, labels/focus, horizontal overflow, clipping/overlap, hidden actions, loading recovery, console/page errors, unexpected 4xx/5xx, privacy, and touch targets. On phone/tablet layouts check visible controls are at least 44x44 CSS px unless a documented native convention justifies otherwise.
4. Record PASS, FAIL or BLOCKED, evidence path, concise observation and defect ID. Unrun/skipped cases are never PASS.
5. For every case, capture at least one screenshot as evidence, including passing cases. Use the exact case ID in the screenshot filename, for example NWS-QA-001-320W568H.png. Capture the relevant end state; for multi-step transitions capture key before/after states too. For races, capture each participant's outcome. Keep evidence synthetic and redact personal data. Record screenshot path in the CSV evidence column.
6. For each failure, also save a trace/network diagnostic and a concise reproduction: route, viewport, role, endpoint/status, expected versus actual. File defects before making any fixes. Do not mark as fixed without rerunning the same case.

### Window-time and concurrency

- Create a deterministic cohort with at least six synthetic customers and three independent approved suppliers, known tanker positions, availability, active work and request ordering. Add workloads of 1, 2, 3, 5, 10, 20 and 50 parallel estimates/requests where the case requires them.
- Compare UI preview and confirmation to the independent oracle. Cover eligible tanker count, radius boundaries, pinned direct bookings, idle/busy/overdue/ambiguous fleet, quantity, earlier requests, stable ties and timestamp boundaries.
- Estimates must not create reservations or mutate data. Repeat identical estimates with unchanged state to detect nondeterminism.
- Use parallel requests from distinct authenticated contexts. Verify no duplicate orders, no double supplier winner, expected single winner/conflict behavior, and coherent losing-client UI.
- Check local time display against UTC API instants across date boundaries. Record timezone/clock. Do not pass hardcoded windows without controlled fixtures.

### Persona coverage

- Customer: registration/login/logout, addresses/maps, capacity/water selection, estimate/booking, orders/timeline/tracking, cancellation, reviews, notifications, profile and premium due terms.
- Supplier: pending/approved/rejected access, request queue, accept/reject races, availability/location, one-tanker rule, fleet/photos, delivery transitions, tracking, payment visibility, period/per-tanker analytics.
- Admin: temporary admin lifecycle, supplier/tanker approve/reject/re-review and audit, pricing/quotes, customers/premium terms, suspension, orders/override, analytics, tanker selection, pagination and filters.
- Cross-role: UI and API authorization, cross-user data isolation, stale tokens, validation, injection, error recovery and responsive controls.

## Phase 4: native-app checks

These 960 cases test browser behavior and responsive viewports; they do not prove a signed native app works. Inspect web/capacitor.config.ts: com.nirmalawatersupplier.app is an Android package/application ID, not a website hostname. Browsers need a website URL.

If native tooling/devices are available, separately record Android emulator/device and iOS Simulator/device runs. Do not spoof a Safari user-agent and call it Safari. Check permissions, back behavior, status/navigation bars, keyboard, deep links, GPS/maps, offline/error recovery, install/upgrade and HTTPS. If tooling/builds are unavailable, mark native cases BLOCKED, never PASS.

Current project clues: Android/iOS Capacitor scaffolds exist; the shell defaults to a hosted website and the local shell is a static offline message. Confirm whether any release APK/AAB/IPA exists. Do not call the project store-ready from responsive browser results.

## Phase 5: evidence and report

Create a fresh run folder under artifacts/qa-960/<run-id>/; do not overwrite prior results. Deliver:

1. Updated 960-row CSV, preserving IDs and true result values.
2. summary.md with pass/fail/blocked/unrun counts, completion percentage, browser/viewport coverage, DB baseline/restoration, severe defects and native limitations.
3. route-api-coverage.csv mapping UI route to API, case IDs and outcomes.
4. At least one screenshot for each of the 960 executed cases, plus relevant traces/network diagnostics for failures and representative workflow states.
5. Defect backlog with severity, reproduction, evidence, source locations and suggested repair; distinguish product bugs from test-fixture/environment problems.
6. Cleanup attestation: test admin removed or disposable DB discarded, fixtures gone, baseline restored, and no production access.

Do not say “everything passed” if any row is blocked, unrun or lacks evidence. If the Agy session cannot complete all 960, report actual work and resume at first NOT RUN case without altering completed results.

## Next steps to produce an installable app

1. Finish mobile UX and decide the native capabilities NWS needs: GPS/maps, camera/tanker photos, notifications, deep links and offline/error recovery.
2. Set up Android Studio and Android SDK. Install dependencies, build web assets, run npx cap sync android, test emulator and real devices, then create a signed release AAB and test through Play internal testing.
3. Use a Mac with Xcode for iOS. Run npx cap sync ios, configure signing, test Simulator and real iPhone, archive and test with TestFlight, then submit through App Store Connect.
4. Complete privacy declarations, permission purpose text, icons/screenshots, support/privacy URLs and store metadata. The current remote-WebView shell needs a store-readiness review; acceptance is not guaranteed.
5. A separate macOS app needs a macOS target/build decision. The Android package ID does not create a Mac app.

Official references: Capacitor environment setup https://capacitorjs.com/docs/getting-started/environment-setup ; Apple App Review Guidelines https://developer.apple.com/app-store/review/guidelines/ ; Google Play functionality/content/UX requirements https://support.google.com/googleplay/android-developer/answer/9898783?hl=en.
