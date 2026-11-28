# AGY Browser QA Execution Prompt — NWS Full App (11,272 Cases)

Execute both `docs/qa/NWS_BROWSER_QA_6272_CASES.csv` (master: `docs/qa/NWS_BROWSER_QA_MASTER_6272.json`) and `docs/qa/NWS_BROWSER_QA_5000_SUPPLEMENT.csv` (master: `docs/qa/NWS_BROWSER_QA_5000_SUPPLEMENT.json`). This is a test plan, not a test report. All 11,272 rows are `NOT RUN` until you execute them and record browser evidence.

## Your assignment

Act as an independent browser QA engineer. Verify the application as it exists in this checkout. Do not infer success from source code or a screenshot. Execute each case’s actions in Chromium and assert the visible result, URL, browser history, role, API response, and persisted state as listed. Test English and Hindi as separate cases at all eight listed viewport sizes.

The base matrix contains 392 behavior scenarios × 2 locales × 8 viewports. The additional 5,000-case matrix covers 20 workflows × 5 interaction modes × 5 network/session conditions × 5 browser targets × 2 locales. Together they contain 11,272 unique planned case IDs. The base scenarios include the existing 252-scenario app matrix plus focused regressions for role navigation, Android Back, Admin order details/actions, payment terms, pagination, notifications, language, tax/GST UI, encoding, authorization, and performance. The supplement adds reload/back/keyboard/repeat behavior under normal, delayed, offline, expired-session, and server-error conditions across Chromium, Firefox, WebKit, and Android WebView profiles. Report actual shortcomings as failures; do not adjust expected behavior to make a case pass.

## Mandatory isolation and cleanup

1. Use a disposable local or dedicated staging environment with a dedicated test database. Do not test production, real customer data, real credentials, or a shared live database.
2. Before executing cases, run `scripts/clear-prior-qa-screenshots.ps1` from the workspace. It removes image evidence only from `.vibe-ui/evidence`, `artifacts/qa-2016`, `artifacts/qa-960`, `artifacts/ui-ux-audit`, `screenshots`, and `e2e-playwright/test-results`. Preserve source assets, CSV/JSON/Markdown reports, and test code. Report files/folders that cannot be safely cleared.
3. Record the exact app/API origin, build/commit, browser version, OS, database identity, start/end time, and test-run ID. Never expose environment secrets, access tokens, phone numbers, or real addresses in output.
4. Use uniquely tagged synthetic records. Maintain a case-to-fixture ledger; clean only records created by this run. Verify baseline counts or run-owned fixture counts at the end.
5. Do not launch load tests against production. Performance measurements must use the isolated test environment and the case’s read-only workflows.

## Navigation and role authorization regressions

- For Admin, open `/admin/orders`, choose **Inspect order**, and verify both the visible back arrow and browser/device Back return to `/admin/orders`, preserving filter/page state. Admin details must not show customer cancellation, payment-method, or review actions.
- For Supplier, order details return to `/supplier/orders`; Customer details return to `/orders`. Never let role-specific detail navigation send another role to customer history.
- In the installed Android shell, verify system Back returns to the previous in-app route. On a deep-linked detail, it must return to the correct role’s parent order list rather than closing the WebView. At each role home, record the app’s actual root behavior.
- Verify Admin can use only actions supported by the current admin API. A forbidden Cancel action must not be shown. For every rendered action, verify the corresponding API enforces role and ownership independently and that rejected requests do not mutate the record.
- Verify guest booking choices remain intact through login/signup, browser Back/Forward, and reload. Guest navigation must not display authenticated customer tabs.

## Independent execution rules

- Use a fresh browser context for each case unless the case explicitly tests persistence, session sharing, or history. For persisted-state cases, document setup and cleanup.
- At each viewport, operate at the exact CSS-pixel dimensions in the CSV. Check horizontal overflow, text/button/card/modal overflow, dropdown clipping, keyboard behavior, sticky elements, bottom-nav overlap, focus visibility, and touch target size.
- Exercise the control; do not count a page visit or screenshot alone as a pass. Inspect browser console/page errors and relevant network requests for every workflow.
- Wait for auth/session restoration before asserting guest state. Verify direct URL loads, reload, Back, Forward, keyboard activation, and touch activation where relevant.
- For API writes, verify before/after state using the existing API/database in the isolated environment. Do not rely only on success toasts or optimistic UI.
- For list pages, inspect API pagination parameters and response metadata; verify bounded rendering, first/middle/last page, empty page, filters, search and return-from-details state.
- For language cases, assert selected language persists and every visible user-facing title, label, action, validation/error, empty/loading state, status and navigation element uses the chosen English or simple Hindi. Record untranslated strings as defects; `lang=hi` alone is not a pass.
- For notifications, distinguish browser permission, in-app notification records, device registration, and server delivery credentials. Do not assume a user subscription is needed; do not claim push delivery unless an actual device receives it.
- For payment terms, verify 7/30 days mean the existing business payment term and are persisted through the real admin endpoint. Do not treat it as a subscription purchase.
- For performance, record route/API response timings, request count, long tasks, console errors and list payload sizes. Report p50/p95 only for a documented repeat count and isolated run. Do not invent a performance SLA.

## Result recording

Create a fresh artifact directory such as `artifacts/qa-full-app/run-<timestamp>/`. Copy both input CSVs; never edit either source matrix. For every attempted row record only `PASS`, `FAIL`, or `BLOCKED`; leave unattempted rows `NOT RUN`. Include exact `case_id`, browser steps, expected/actual result, route, viewport, browser engine, locale, console/network evidence and defect ID. Attach one redacted screenshot for each failure and representative evidence for passes; screenshots alone are not proof of execution. Preserve traces for failures without including credentials or personal data.

Do not stop after the first defect. Continue independent cases unless the environment is unsafe or unavailable. If blocked, state the exact prerequisite and affected case IDs. If the run cannot finish, report exact PASS/FAIL/BLOCKED/NOT RUN totals and the next case ID; do not claim full coverage.

## Deliverables

- Executed copies of all 11,272 matrix rows across both CSVs with truthful statuses and evidence paths.
- `summary.md`: environment identity, case totals, route/role/locale/viewport coverage, performance observations, cleanup/baseline result, defects, blocked/unrun ranges and limitations.
- `defects.md`: severity, reproducible steps, expected/actual, affected case IDs, role/API impact, screenshots/traces, and regression recommendation.
- Route/API coverage summary and a fixture cleanup attestation.

Never state that all cases passed unless all 11,272 rows were actually executed and independently verified.
