# AGY Browser QA Run — 2,016 Independent Cases

Run the complete browser matrix in `docs/qa/NWS_BROWSER_QA_2016_CASES.csv`. Read `docs/qa/NWS_BROWSER_QA_MASTER_252.json` for the scenario definitions. The matrix contains 252 behavioral scenarios, each expanded across eight exact viewport sizes, for 2,016 unique case IDs. Every row begins as `NOT RUN`; never mark a row passed without executing its steps and assertions in a browser and attaching evidence.

Use the existing `docs/qa/AGY_NWS_960_CASE_EXECUTION_PROMPT.md` for the complete project map, role/persona scope, privacy, evidence, concurrency, native-app boundaries and cleanup requirements. This 2,016-case prompt supplements the prior matrix; it does not replace or overwrite the prior run artifacts.

## Required independent behavior checks

- Reproduce the guest booking gate: select a delivery location, water type and tanker capacity while signed out; activate Continue; confirm login opens and the complete booking draft resumes at delivery details after a successful synthetic customer login.
- Confirm guest pages do not render the authenticated customer bottom tabs/account panel. Wait for session restoration before recording the result; a transient loading state is not proof of guest state.
- Exercise missing/invalid location and option combinations, unavailable price pairs, loading/API failure/retry, duplicate clicks, keyboard activation, browser history and page reload.
- Open Forgot password on login. Verify the recovery limitation is truthful, accessible and does not claim a code, email, or reset request was sent.
- Independently test existing customer, supplier and admin routes, actions, API authorization, and data isolation. Do not infer expected behavior from UI labels alone; inspect the current API and persisted state.

## Execution and evidence

1. Use a confirmed disposable local QA environment only. Never test production, a shared customer database, real credentials, or real personal data. Do not print or attach `.env` values.
2. Execute each of the 2,016 CSV rows in a real browser at its listed viewport. A screenshot alone does not count as executing a case. Check the actual interaction, expected behavior, console/page errors, relevant network calls, overflow, focus and touch targets.
3. Save at least one redacted screenshot per executed case using its exact `case_id`. Preserve the input CSV and previous evidence; create a fresh run directory such as `artifacts/qa-2016/run-<timestamp>/`.
4. Record only `PASS`, `FAIL`, or `BLOCKED` after execution. Keep all untouched rows `NOT RUN`. For each failure, capture a trace/network diagnostic, concise reproduction and defect ID. Never edit a test expectation to force a pass.
5. Perform destructive or write workflows only with uniquely tagged synthetic records in the disposable database. Track IDs immediately and clean only run-owned records. Verify fixture cleanup and baseline counts afterward.
6. If the full run cannot finish, report exact pass/fail/blocked/not-run counts and resume at the first unrun ID. Do not claim full coverage or completion.

## Deliverables

- A copied, executed 2,016-row CSV with truthful results and evidence paths.
- `summary.md` with completion counts, routes/roles/viewports, environment identity, cleanup attestation, failures, blocked cases, unrun cases and limitations.
- A defect backlog with severity and reproducible evidence.
- Browser screenshots/traces stored only under the fresh run directory, with synthetic data and no credentials or tokens.

The generated matrix is a plan, not a claim that any of its 2,016 cases has already passed.
