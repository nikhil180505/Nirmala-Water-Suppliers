# Test strategy

## Existing test assets

- Backend Jest/ts-jest tests under `backend/tests` cover auth middleware/services, validators, address limits, geo helpers, order rules/transitions, tanker services, request matching, and pagination.
- `backend/scripts/e2e-api-test.mjs` exercises API journeys and concurrency against a running isolated API/database.
- `e2e-playwright/tests` exercises browser role routes, workflows, mobile layout, and address limit against a running web/API stack.

The actual NWS run completed 209 backend Jest tests across 11 suites (latest 2026-10-14); added checks include upload byte-signature validation and live-tracking authorization/terminal-state handling. Earlier API E2E completed 81 assertions with 0 failures, and production API E2E completed 78 checks (the long expiry wait was skipped). Chrome checks passed for the complete customer/supplier/admin workflow, admin management pages, public homepage, and mobile layout. The homepage-to-login location/filter persistence regression passed on the final production frontend (1/1), including confirmation that coordinates stay out of the URL. The separately run 10 VU load smoke is documented in `SCALABILITY_AND_CAPACITY.md` and does not establish booking capacity.

## Required checks

1. Backend: Prisma generate/validate, TypeScript build/typecheck, Jest unit suites.
2. Database: apply migrations to a new disposable database, seed twice, verify idempotence, inspect schema drift; do not use a real/shared DB.
3. API: full synthetic customer/supplier/admin workflow, access control/IDOR, validation failures, status/payment edges, duplicate submission, concurrent accept, expiry without polling.
4. Web: TypeScript check, production build, lint if supported by the installed Next CLI.
5. Browser: customer request and booking, supplier approval/acceptance/status, admin operations, session restore, cancelled/completed navigation, mobile viewport and keyboard/accessibility spot checks.
6. Security/reliability: secret scan, dependency audit, upload validation review, race/failure cases, safe isolated load scenario.

## Result labels

- **PASS**: command/test actually completed successfully in this workspace, with environment noted.
- **FAIL**: it ran and found a defect.
- **BLOCKED**: cannot execute because a specific credential/service/tool is unavailable; name the blocker.
- **NOT RUN**: no attempt made.

See [PROGRESS.md](PROGRESS.md) for current evidence.

