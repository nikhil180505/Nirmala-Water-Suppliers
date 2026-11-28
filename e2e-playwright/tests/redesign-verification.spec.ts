import { test, expect, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

type BrowserIssue = {
  at: string;
  type: string;
  message: string;
  url?: string;
  status?: number;
  method?: string;
};

const issuesByPage = new WeakMap<Page, BrowserIssue[]>();

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function captureScreenshot(page: Page, testInfo: TestInfo, name: string) {
  if (process.env.E2E_CAPTURE_WORKFLOW_SCREENSHOTS !== '1') return;
  const dir = testInfo.outputPath('screenshots');
  await fs.mkdir(dir, { recursive: true });
  const filename = `${String(testInfo.attachments.length + 1).padStart(2, '0')}-${name}-${stamp()}.png`;
  const filePath = path.join(dir, filename);
  await page.screenshot({ path: filePath, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: filePath, contentType: 'image/png' });
}

test.beforeEach(async ({ page }) => {
  await page.bringToFront();
  const issues: BrowserIssue[] = [];
  issuesByPage.set(page, issues);

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      issues.push({
        at: new Date().toISOString(),
        type: 'console.error',
        message: msg.text(),
        url: page.url(),
      });
    }
  });

  page.on('pageerror', (err) => {
    issues.push({
      at: new Date().toISOString(),
      type: 'pageerror',
      message: err.stack || err.message,
      url: page.url(),
    });
  });

  page.on('requestfailed', (req) => {
    issues.push({
      at: new Date().toISOString(),
      type: 'requestfailed',
      message: req.failure()?.errorText || 'Request failed',
      url: req.url(),
      method: req.method(),
    });
  });

  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/favicon.ico')) {
      issues.push({
        at: new Date().toISOString(),
        type: 'http-error',
        message: `${res.status()} ${res.statusText()}`,
        url: res.url(),
        status: res.status(),
        method: res.request().method(),
      });
    }
  });
});

test.afterEach(async ({ page }, testInfo) => {
  const issues = issuesByPage.get(page) || [];
  const dir = testInfo.outputPath('diagnostics');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'network-console-issues.json');
  await fs.writeFile(
    file,
    JSON.stringify({ test: testInfo.title, status: testInfo.status, url: page.url(), issues }, null, 2),
    'utf8'
  );
  await testInfo.attach('network-console-issues.json', { path: file, contentType: 'application/json' });
});

test.describe('NWS 2026 Browser Verification', () => {
  test('1. Homepage â€” Desktop layout, hero vehicle graphic, capacity selectors, and features', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Check main elements
    await expect(page.getByRole('heading', { name: /Water Delivered/i })).toBeVisible();
    await expect(page.getByText('Trusted Water Delivery Logistics')).toBeVisible();

    // Check quick capacity cards
    await expect(page.getByText('6,000 L', { exact: true })).toBeVisible();
    await expect(page.getByText('10,000 L')).toBeVisible();
    await expect(page.getByText('15,000 L')).toBeVisible();
    await expect(page.getByText('Custom')).toBeVisible();

    // Check feature badges
    await expect(page.getByText('Water Options')).toBeVisible();
    await expect(page.getByText('Multiple Capacities')).toBeVisible();
    await expect(page.getByText('Approved Suppliers')).toBeVisible();
    await expect(page.getByText('Order Tracking')).toBeVisible();

    await captureScreenshot(page, testInfo, '01-homepage-desktop-1440px');
  });

  test('2. Homepage â€” Mobile viewport (390px) responsive layout with no horizontal overflow', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /Water Delivered/i })).toBeVisible();

    // Verify document width does not exceed viewport width
    const { documentWidth, viewportWidth } = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }));

    expect(
      documentWidth,
      `Horizontal overflow detected on mobile: document=${documentWidth}px vs viewport=${viewportWidth}px`
    ).toBeLessThanOrEqual(viewportWidth + 2); // allowance for scrollbar boundary

    await captureScreenshot(page, testInfo, '02-homepage-mobile-390px');
  });

  test('3. Authentication â€” Registration and Login flows for Customer and Supplier', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const suffix = `${Date.now()}`;
    const customerEmail = `nws.cust.${suffix}@example.test`;
    const supplierEmail = `nws.supp.${suffix}@example.test`;
    const customerPhone = phoneFor(`${suffix}1`);
    const supplierPhone = phoneFor(`${suffix}2`);
    const password = 'TestPassword123!';

    // Register Customer
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await page.getByLabel(/Full name/i).fill(`Test Customer ${suffix}`);
    await page.getByLabel('Email Address (optional)').fill(customerEmail);
    await page.getByLabel('Phone Number').fill(customerPhone);
    await page.getByLabel(/Password/i).fill(password);
    await captureScreenshot(page, testInfo, '03-customer-register-form');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/');
    await captureScreenshot(page, testInfo, '04-customer-registered-orders');

    // Log out
    const logoutBtn = page.getByRole('button', { name: /log out/i });
    if (await logoutBtn.isVisible()) {
      await logoutBtn.click();
    }

    // Log in as Customer
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await page.getByLabel('Phone Number or Legacy Email').fill(customerPhone);
    await page.getByLabel(/Password/i).fill(password);
    await captureScreenshot(page, testInfo, '05-login-form-filled');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/');

    // Log out again
    await page.getByRole('button', { name: /log out/i }).click();

    // Register Supplier
    await page.goto('/register');
    await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
    await page.getByLabel(/Business/i).fill(`NWS Fleet ${suffix}`);
    await page.getByLabel('Email Address (optional)').fill(supplierEmail);
    await page.getByLabel('Phone Number').fill(supplierPhone);
    await page.getByLabel(/Password/i).fill(password);
    await captureScreenshot(page, testInfo, '06-supplier-register-form');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/supplier');
    await expect(page.getByText(/Pending Admin Approval/i)).toBeVisible();
    await captureScreenshot(page, testInfo, '07-supplier-pending-dashboard');
  });

  test('4. Customer Journey â€” Booking wizard, orders overview, and tracking timeline', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const suffix = `${Date.now()}`;
    const email = `nws.booking.${suffix}@example.test`;
    const phone = phoneFor(suffix);
    const password = 'TestPassword123!';

    // Register fresh customer
    await page.goto('/register');
    await page.getByLabel(/Full name/i).fill(`Booking Customer ${suffix}`);
    await page.getByLabel('Email Address (optional)').fill(email);
    await page.getByLabel('Phone Number').fill(phone);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/');

    // Navigate to Request Tanker wizard
    await page.goto('/request-tanker');
    await expect(page.getByText('Step 1 of 4')).toBeVisible();
    await expect(page.getByText('Set Delivery Location')).toBeVisible();
    await captureScreenshot(page, testInfo, '08-request-tanker-step1-location');

    // Navigate to Orders overview
    await page.goto('/orders');
    await expect(page.getByRole('heading', { name: /My Bookings/i })).toBeVisible();
    await expect(page.getByText('Active Deliveries')).toBeVisible();
    await expect(page.getByText('Past Completed')).toBeVisible();
    await captureScreenshot(page, testInfo, '09-customer-orders-page');
  });

  test('5. Tanker Fleet Browse & Lightbox Gallery Verification', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Visit Tankers Browse Page
    await page.goto('/tankers');
    await expect(page.getByRole('heading', { name: 'Available Tankers' })).toBeVisible();
    await expect(page.getByLabel('Filter by capacity')).toBeVisible();
    await expect(page.getByLabel('Filter by water type')).toBeVisible();
    await captureScreenshot(page, testInfo, '10-tankers-browse-grid');

    // Check if there are tanker cards
    const tankerLinks = page.locator('a[href^="/tankers/"]');
    const count = await tankerLinks.count();

    if (count > 0) {
      // Click the first tanker to view detail page
      await tankerLinks.first().click();
      await expect(page.getByText('Capacity', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
      await captureScreenshot(page, testInfo, '11-tanker-detail-page');

      // Check Tanker Photo Gallery and trigger Lightbox
      const galleryThumb = page.locator('[aria-label*="View vehicle photo"], [aria-label*="Click to enlarge"]').first();
      if (await galleryThumb.isVisible()) {
        await galleryThumb.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await captureScreenshot(page, testInfo, '12-tanker-lightbox-opened');

        // Test closing lightbox via Escape key
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await captureScreenshot(page, testInfo, '13-tanker-lightbox-closed');
      }
    }
  });

  test('5b. Marketplace Direct Booking Flow â€” Select eligible tanker, navigate to /book/[id], fill address, confirm & place order, verify persisted in /orders/[id] and /orders', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const suffix = `${Date.now()}`;
    const email = `nws.directbook.${suffix}@example.test`;
    const phone = phoneFor(suffix);
    const password = 'TestPassword123!';

    // Register a fresh customer
    await page.goto('/register');
    await page.getByLabel(/Full name/i).fill(`Direct Booking Customer ${suffix}`);
    await page.getByLabel('Email Address (optional)').fill(email);
    await page.getByLabel('Phone Number').fill(phone);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/');

    // Reauthenticate before the full-page route visits so this workflow uses
    // the same persistent browser session behavior as the full workflow test.
    await page.getByRole('button', { name: /Log out/i }).click();
    await page.goto('/login');
    await page.getByLabel('Phone Number or Legacy Email').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');

    // Navigate to Tankers Browse Page
    await page.goto('/tankers');
    await expect(page.getByRole('heading', { name: 'Available Tankers' })).toBeVisible();

    // Find first bookable tanker card
    const bookButton = page.locator('a[href^="/book/"]').first();
    await expect(bookButton).toBeVisible({ timeout: 10_000 });
    await captureScreenshot(page, testInfo, '13b-marketplace-tankers-list');
    await bookButton.click();

    // Verify Direct Booking page loads without errors
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toMatch(/^\/book\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Confirm Your Tanker Delivery' })).toBeVisible();
    await expect(page.getByText('Direct Booking')).toBeVisible();
    await expect(page.getByText('Tanker Price')).toBeVisible();
    await expect(page.getByText('Total Amount')).toBeVisible();
    await captureScreenshot(page, testInfo, '13c-book-tanker-page-loaded');

    // Fill delivery address
    await page.getByLabel(/Address name/i).fill('My Home');
    await page.getByLabel(/House \/ flat number/i).fill('Flat 402, Water Tower');
    await page.getByLabel(/Street \/ road/i).fill('100 Feet Road');
    await page.getByLabel(/Area \/ locality/i).fill('Indiranagar');

    // Click map to place location pin
    await page.context().grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
    await page.context().setGeolocation({ latitude: 0.006, longitude: 0.005 });
    await page.getByRole('button', { name: /Use current location/i }).click();
    await expect(page.getByText(/Selected:/i)).toBeVisible({ timeout: 5_000 });

    // Save address
    await page.getByRole('button', { name: 'Save address' }).click();
    await expect(page.getByText('My Home')).toBeVisible({ timeout: 5_000 });
    await captureScreenshot(page, testInfo, '13d-address-saved-and-selected');

    // Place the order
    const confirmButton = page.getByRole('button', { name: /Confirm & Dispatch Tanker/i });
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();

    // Verify redirected to Order Tracking Details page
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 45_000 }).toMatch(/^\/orders\/[^/]+$/);
    await expect(page.getByRole('heading', { name: /Order #ORD-/i })).toBeVisible({ timeout: 10_000 });
    const orderId = new URL(page.url()).pathname.split('/').pop()!;
    await captureScreenshot(page, testInfo, '13e-order-placed-tracking-view');

    // Navigate to customer orders overview
    await page.goto('/orders');
    // Active orders intentionally reopen their tracking page from the list.
    await expect(page).toHaveURL(`/orders/${orderId}`, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: /Order #ORD-/i })).toBeVisible();
    await captureScreenshot(page, testInfo, '13f-order-persisted-in-orders-list');
  });

  test('6. Supplier Portal â€” Dashboard, Fleet management, and Incoming Requests', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const suffix = `${Date.now()}`;
    const email = `nws.suppportal.${suffix}@example.test`;
    const phone = phoneFor(suffix);
    const password = 'TestPassword123!';

    // Register fresh supplier
    await page.goto('/register');
    await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
    await page.getByLabel(/Business/i).fill(`NWS Logistics ${suffix}`);
    await page.getByLabel('Email Address (optional)').fill(email);
    await page.getByLabel('Phone Number').fill(phone);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/supplier');

    // Verify dashboard displays pending admin approval notice
    await expect(page.getByText(/Pending Admin Approval/i)).toBeVisible();
    await captureScreenshot(page, testInfo, '14-supplier-dashboard-view');

    // Visit Supplier Tankers fleet page
    await page.goto('/supplier/tankers');
    await expect(page.getByRole('heading', { name: /My Tankers Fleet/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Add Tanker/i })).toHaveCount(0);
    await expect(page.getByText(/Fleet registration is available after approval/i)).toBeVisible();
    await captureScreenshot(page, testInfo, '15-supplier-tankers-fleet');

    // A pending supplier cannot access tanker registration directly either
    await page.goto('/supplier/tankers/new');
    await expect(page.getByRole('heading', { name: 'Tanker registration unavailable' })).toBeVisible();
    await expect(page.getByLabel('Vehicle Registration Number')).toHaveCount(0);
    await captureScreenshot(page, testInfo, '16-supplier-registration-gated');

    // Visit Supplier Orders page
    await page.goto('/supplier/orders');
    await expect(page.getByRole('heading', { name: /Orders & Requests Queue/i })).toBeVisible();
    await captureScreenshot(page, testInfo, '17-supplier-orders-queue');
  });

  test('7. Admin Portal â€” Role guards, Dashboard, Pricing, and Management consoles', async ({ page }, testInfo) => {
    // Generous timeout (5 minutes) so the user has ample time to enter credentials manually
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify unauthenticated access to /admin redirects to /login
    await page.goto('/admin');
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/login');
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/admin');
    await page.goto('/login?redirect=/admin');
    await page.bringToFront();

    // Ensure Chrome window is physically restored, maximized, and brought to the front of desktop
    try {
      execSync('powershell -ExecutionPolicy Bypass -File scripts/focus-browser.ps1', {
        cwd: path.resolve(__dirname, '..'),
        stdio: 'ignore'
      });
    } catch (e) {
      console.warn('Could not run focus-browser:', e);
    }

    setTimeout(() => {
      try {
        execSync('powershell -ExecutionPolicy Bypass -File scripts/focus-browser.ps1', {
          cwd: path.resolve(__dirname, '..'),
          stdio: 'ignore'
        });
      } catch {}
    }, 1500);

    const localAdminEmail = process.env.E2E_LOCAL_ADMIN_EMAIL;
    const localAdminPassword = process.env.E2E_LOCAL_ADMIN_PASSWORD;
    if (localAdminEmail && localAdminPassword) {
      const configuredBaseUrl = new URL(process.env.E2E_BASE_URL || 'http://localhost:3000');
      if (!['localhost', '127.0.0.1', '::1'].includes(configuredBaseUrl.hostname)) {
        throw new Error('E2E_LOCAL_ADMIN credentials are restricted to a localhost test target.');
      }
      // Optional isolated-local test account. Never print credentials or store them in artifacts.
      await page.getByLabel('Phone Number or Legacy Email').fill(localAdminEmail);
      await page.getByLabel(/Password/i).fill(localAdminPassword);
      await page.getByRole('button', { name: /Log In/i }).click();
    }

    // Notify user to enter credentials manually in the visible browser window
    if (!localAdminEmail || !localAdminPassword) {
      console.log('\n======================================================================');
      console.log('>>> [ACTION REQUIRED] WAITING FOR MANUAL ADMIN LOGIN IN CHROME <<<');
      console.log('The visible Chrome browser is now open on the login page:');
      console.log(`  URL: ${page.url()}`);
      console.log('Please type your admin credentials directly into the browser and submit.');
      console.log('The test harness will automatically detect authentication and resume.');
      console.log('======================================================================\n');

      // Wait for user to enter credentials and submit in the visible browser
      await expect.poll(
        () => new URL(page.url()).pathname,
        { timeout: 240_000, intervals: [500] }
      ).toBe('/admin');
    } else {
      await expect.poll(
        () => new URL(page.url()).pathname,
        { timeout: 20_000, intervals: [500] }
      ).toBe('/admin');
    }

    console.log('\n>>> Admin authentication successful! Resuming automated checks... <<<\n');
    // Verify Admin Dashboard
    await expect(page.getByRole('heading', { name: 'Operations Overview' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pending Supplier Approvals' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pricing Configuration' })).toBeVisible();
    await captureScreenshot(page, testInfo, '19-admin-dashboard');

    // Visit Admin Pricing
    await page.goto('/admin/pricing');
    await expect(page.getByRole('heading', { name: /Pricing & Standards/i })).toBeVisible();
    await captureScreenshot(page, testInfo, '20-admin-pricing-page');

    // Visit Admin Suppliers
    await page.goto('/admin/suppliers');
    await expect(page.getByRole('heading', { name: /Supplier Operations & Verification/i })).toBeVisible();
    await captureScreenshot(page, testInfo, '21-admin-suppliers-page');

    // Visit Admin Tankers
    await page.goto('/admin/tankers');
    await expect(page.getByRole('heading', { name: /Fleet Verification & Tanker Queue/i })).toBeVisible();
    await captureScreenshot(page, testInfo, '22-admin-tankers-page');

    // Visit Admin Orders
    await page.goto('/admin/orders');
    await expect(page.getByRole('heading', { name: 'Platform Orders' })).toBeVisible();
    await captureScreenshot(page, testInfo, '23-admin-orders-page');

    // Visit Admin Customers
    await page.goto('/admin/customers');
    await expect(page.getByRole('heading', { name: 'Registered Customers' })).toBeVisible();
    await captureScreenshot(page, testInfo, '24-admin-customers-page');
  });
});

