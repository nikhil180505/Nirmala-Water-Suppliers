# Agy follow-up prompt: validate failures and fix confirmed NWS defects

Work in the existing Nirmala Water Supplier (NWS) project workspace. No attachments are required. Read the run artifacts under artifacts/qa-960/run-20261102-1305, especially:

- NWS_BROWSER_QA_960_CASES.csv
- summary.md
- defects.md
- cleanup-attestation.md
- route-api-coverage.csv
- screenshots/

You are authorized to change project code and tests if your investigation proves a real defect. Do not change application code to compensate for a faulty test assertion or fixture. First reproduce, classify, then fix and retest.

## Safety and environment

1. Use only a positively identified isolated local QA environment. Never use production URLs, credentials, cloud databases, or real customer/supplier records.
2. Do not print or copy secrets from environment files. Use synthetic unique IDs and test accounts.
3. Before mutations, record DB baseline counts. The previous run reported 117 users, 58 customer profiles, 57 supplier profiles, 23 tankers, 32 orders, 6 tanker requests, 54 addresses, 284 notifications, 9 tanker approval history rows and 32 payments. Independently check the current local baseline.
4. Use a disposable QA DB clone or properly isolated run fixtures. A temporary admin is allowed for local approval tests and must be removed. Tanker approval history is append-only: do not disable its trigger on a shared database. If cleanup cannot safely remove test audit rows, discard/restore only the disposable clone.
5. At the end, verify test-created users, orders, tankers, addresses, requests, payments, notifications and audit rows are removed or the disposable DB is discarded/restored. Confirm the append-only trigger is enabled. Report before/after counts.
6. Save new output under artifacts/qa-960/followup-<new-run-id>/; do not overwrite the original run.

## First reconcile the report

Independently recompute totals from the run CSV. The pasted report's viewport table appears inconsistent with the saved case CSV:

- The CSV has 47 FAIL rows across master scenarios 004, 009, 018, 025, 028 and 059.
- The saved CSV computes 1440x900 as 114 PASS / 6 FAIL and 430x932 as 115 PASS / 5 FAIL. The pasted report showed those two viewports with the opposite counts.
- The report lists only four defect records even though six master scenarios contain failed cases. Reconcile all six and distinguish product defects, test-code defects, setup/fixture defects and expected business-rule responses.

Do not retain a contradictory summary. Correct the new follow-up summary from the machine-readable CSV and explain any mismatch between the original pasted report and artifacts.

## Investigate and rerun the six failed master scenarios

Rerun all eight viewport variants for each of these six scenarios (48 cases total). Use the real browser UI for the described user journey, inspect API requests/responses, and verify persisted data where applicable. Do not just replay an API call or take a generic screenshot.

### Scenario 004 — phone number validation boundaries

The saved desktop screenshot shows the registration page with phone value 12345 and a “Too many attempts” rate-limit message. This does not prove phone validation passed or failed. Use unique synthetic identifiers and a clean rate-limit-safe test setup; do not weaken production rate limits. Test invalid formats and valid normalization separately, and verify rejected inputs create no user.

### Scenario 009 — logout and refresh-token invalidation

Reproduce sign-in, logout, reload, and old refresh-token replay using a known synthetic account and captured in-memory test state. The old screenshot is an empty login page and does not establish the token assertions. Verify protected API behavior before/after logout and distinguish a real auth defect from a missing/stale fixture.

### Scenario 018 — notifications response and read state

Inspect backend/src/controllers/notification.controller.ts, web/services/notificationService.ts and web/services/apiClient.ts before asserting envelope shape. The controller returns data containing items and unreadCount, and the shared API client unwraps the outer data envelope. The prior reported helper expression listRes.data?.data?.find appears to expect an extra nesting level. Fix the test if it is wrong; only change application code if a reproduced UI/API defect remains. Verify empty list, populated list, single read, batch read, count update and ownership.

### Scenario 025 — map pin/address coordinate edit

The saved failure screenshot shows the home page loading rather than the address form. Reproduce the actual signed-in address-edit journey and wait for the correct route/state. Submit valid latitude and longitude together, then reload and verify persisted coordinates and visible map pin. Separately test invalid/out-of-range and one-coordinate-only payloads. A 200 on valid data is expected; decide pass/fail from persisted values and contract, not status alone.

### Scenario 028 — address deletion

The master case says “Delete address used by no order,” while the defect explanation mentions historical order references. Make the fixture match the case: a saved address with no historical order, plus at least one other saved address if the product requires preserving a last address. Test this case separately from deleting an address referenced by an order. A 409 for historical FK protection can be correct; verify the UI shows a clear, actionable message and does not falsely remove the address. If a 409 occurs in the no-order fixture, inspect the exact DB relation and test setup before changing product behavior.

### Scenario 059 — queue isolation by distance

The saved screenshot is blank and the failure says distanceKm is not defined. Inspect the test helper imports/scope and backend geometry implementation. If this is a missing test import/helper, repair the test harness, not product code. Then use two controlled service zones and verify each estimate is influenced only by eligible tankers/requests within the configured radius.

## Evidence requirement for every rerun case

- Capture at least one scenario-specific screenshot for every one of the 48 cases, including passing cases. Name each file with the exact case ID and viewport.
- For multistep cases capture useful before/after states; for auth and address actions capture the actual workflow page, not the homepage/loading shell.
- For each failure include a Playwright trace or equivalent network/console diagnostic with secrets and personal data redacted.
- Record expected vs actual behavior, request URL/status and a minimal reproduction. Update the CSV evidence column to paths that exist.
- Record the correct disposition: confirmed product bug, test-harness bug, setup issue, expected/defensible behavior, or inconclusive. Do not classify a test-helper exception as an application defect.

## Fix policy

After reproducing:

- Fix confirmed application defects in source and add a targeted regression test.
- Fix incorrect Playwright assertions, missing helper imports, race setup, stale route assumptions or bad fixtures in test code.
- Preserve server-side authorization, validation, append-only audit controls and rate limiting.
- For address deletion of historical records, prefer an explicit user-facing conflict message or a product-approved archive flow; do not weaken referential integrity.
- Do not change expected behavior just to make the test green. Explain why any expectation changes match product requirements and backend contracts.

Run targeted tests for every changed file/behavior. If application source changes, run relevant backend/frontend checks and report exactly what was run. A full 960-case rerun is not required unless a fix affects shared behavior; if rerun, preserve prior artifacts and report the new denominator/results.

## Final deliverables

Create in the new follow-up folder:

1. corrected 48-row rerun CSV with scenario IDs, viewport, true status, evidence path and defect classification;
2. screenshots for all 48 rerun cases and traces/network diagnostics for failures;
3. follow-up report with the reconciled original totals, what was confirmed/fixed, what was test-harness/setup error, remaining open issues and exact test commands/results;
4. changed-file list and short explanation for each code/test edit;
5. cleanup attestation with current before/after baseline and confirmation that the append-only trigger is enabled.

Do not claim a case passes without browser interaction and matching evidence. If the local isolated environment cannot be verified or a case cannot be safely cleaned up, mark it BLOCKED and explain.
