# JalConnect / Water Tanker Platform — Playwright Browser Audit

This suite launches **visible Google Chrome** against the already-running application. It captures both full-page and viewport screenshots at important checkpoints, records browser console errors, JavaScript exceptions, failed requests and HTTP responses >= 400, and packages the HTML report plus test evidence into a ZIP.

## What is automated

### Full workflow (`full-workflow.spec.ts`)

- Creates a new customer through the public registration form.
- Logs the customer out and back in.
- Verifies the logged-in homepage does not display the public account-creation CTA.
- Creates a new supplier through public registration and logs in again.
- Verifies the supplier is pending approval.
- Logs in with an existing admin account and approves the supplier.
- Sets a supplier service location using simulated browser GPS coordinates.
- Creates a tanker, then approves it as admin.
- Creates three saved customer addresses at different coordinates and verifies the UI blocks a fourth.
- Places a booking using the first test address.
- Runs the supplier order flow: accept, start trip, mark arrived, confirm payment, start delivery, complete delivery.
- Exercises the nearby tanker-request flow, supplier acceptance, request-to-order conversion, and cancellation.
- Exercises direct-booking cancellation and supplier rejection, then verifies navigation is not shown for cancelled/rejected orders.
- Checks the customer's final order state and payment status.
- Captures full-page and viewport screenshots before/after meaningful actions, plus console/network diagnostics and a workflow summary.

The test deliberately reports detected application issues at the end rather than stopping at the first finding, so later steps can still be inspected. A workflow can therefore finish and still be marked failed if it found a real defect.

### Additional smoke tests (`audit.spec.ts`)

- Public homepage and login page
- Mobile horizontal overflow
- Customer pages and address checks when optional existing customer credentials are supplied
- Supplier pages when optional existing supplier credentials are supplied
- Admin management pages when admin credentials are supplied
- Logged-out supplier/admin route guards

## Important setup

**The app and database must already be running.** The tests do not start Docker automatically and do not reset the database.

From the main project root, start your application using your existing setup. The default `docker-compose.yml` expects the external PostgreSQL network/container described in the root README. Do not run `docker compose down -v`, `prisma migrate reset`, or seed/reset commands as part of this browser audit.

```powershell
docker compose up -d --build
docker compose ps
Invoke-RestMethod http://localhost:4000/api/health
```

Then open a separate PowerShell terminal:

```powershell
cd .\e2e-playwright
Copy-Item .env.example .env
notepad .env
npm install
npx playwright install chrome
npx playwright install ffmpeg
```

Set these values in `e2e-playwright/.env`:

```dotenv
E2E_BASE_URL=http://localhost:3000
E2E_ADMIN_EMAIL=your-existing-admin-email
E2E_ADMIN_PASSWORD=your-existing-admin-password
```

Admin accounts cannot be created through public registration. The full workflow creates its own customer and supplier accounts with unique email addresses, so you do not need to provide customer/supplier credentials. Keep `.env` private and do not upload it with evidence.

If you also want the optional role-specific smoke tests against existing accounts, fill `E2E_CUSTOMER_EMAIL`, `E2E_CUSTOMER_PASSWORD`, `E2E_SUPPLIER_EMAIL`, and `E2E_SUPPLIER_PASSWORD`. Use test accounts only; the legacy address smoke test can create address records.

## Run tests

```powershell
npm test
```

Chrome opens visibly. Keep the browser open and do not interrupt the run. Full workflow may take several minutes because it creates records and walks through the entire delivery lifecycle.

## Results

- `playwright-report\index.html`: interactive HTML report
- `test-results\`: screenshots, videos/traces for failures, diagnostics and attachments
- `playwright-evidence-YYYYMMDD-HHMMSS.zip`: ZIP to upload for review
- `workflow-summary.json` attachment: created test-account emails, tanker/order IDs, findings, and browser errors (no generated passwords)

Open the report manually with:

```powershell
npm run report
```

## Data and permissions warning

This suite creates real records in whichever database the running application uses: customer, supplier, addresses, tanker, order and payment-status changes. It does **not** automatically delete those records. Use a disposable/test database if possible. The test does not reset or delete any database or Docker volume.

The delivery completion step simulates GPS at the same coordinates as the first test address, so it can exercise the application's proximity check without requiring physical movement. It does not interact with a real payment gateway.
