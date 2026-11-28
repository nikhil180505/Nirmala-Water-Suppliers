import { test, expect, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

type BrowserIssue = { at: string; type: string; message: string; url?: string; status?: number; method?: string };
const issuesByPage = new WeakMap<Page, BrowserIssue[]>();

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function checkpoint(page: Page, testInfo: TestInfo, name: string) {
  if (process.env.E2E_CAPTURE_WORKFLOW_SCREENSHOTS !== '1') return;
  const dir = testInfo.outputPath('screenshots');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${String(testInfo.attachments.length + 1).padStart(2, '0')}-${name}-${stamp()}.png`);
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  await testInfo.attach(`step-${name}`, { path: file, contentType: 'image/png' });
}

function credential(role: 'CUSTOMER' | 'SUPPLIER' | 'ADMIN') {
  const prefix = `E2E_${role}`;
  return { email: process.env[`${prefix}_EMAIL`], password: process.env[`${prefix}_PASSWORD`] };
}

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

async function login(page: Page, testInfo: TestInfo, role: 'CUSTOMER' | 'SUPPLIER' | 'ADMIN') {
  const creds = credential(role);
  test.skip(!creds.email || !creds.password, `Set E2E_${role}_EMAIL and E2E_${role}_PASSWORD in e2e-playwright/.env.`);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await checkpoint(page, testInfo, `${role.toLowerCase()}-login-page`);
  await page.getByLabel('Phone Number or Legacy Email').fill(creds.email!);
  await page.getByLabel('Password').fill(creds.password!);
  await checkpoint(page, testInfo, `${role.toLowerCase()}-login-filled`);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');
  await checkpoint(page, testInfo, `${role.toLowerCase()}-after-login`);
}

async function visitAndCapture(page: Page, testInfo: TestInfo, url: string, name: string, heading?: RegExp | string) {
  await page.goto(url);
  if (heading) await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
  await checkpoint(page, testInfo, name);
}

test.beforeEach(async ({ page, context, baseURL }) => {
  const issues: BrowserIssue[] = [];
  issuesByPage.set(page, issues);
  page.on('console', (msg) => {
    if (msg.type() === 'error') issues.push({ at: new Date().toISOString(), type: 'console.error', message: msg.text(), url: page.url() });
  });
  page.on('pageerror', (error) => issues.push({ at: new Date().toISOString(), type: 'pageerror', message: error.stack || error.message, url: page.url() }));
  page.on('requestfailed', (request) => issues.push({ at: new Date().toISOString(), type: 'requestfailed', message: request.failure()?.errorText || 'Request failed', url: request.url(), method: request.method() }));
  page.on('response', (response) => {
    if (response.status() >= 400) issues.push({ at: new Date().toISOString(), type: 'http-error', message: `${response.status()} ${response.statusText()}`, url: response.url(), status: response.status(), method: response.request().method() });
  });
  // Deny geolocation so no OS prompt appears; manual coordinates remain testable.
  if (baseURL) await context.grantPermissions([], { origin: baseURL });
});

test.afterEach(async ({ page }, testInfo) => {
  const issues = issuesByPage.get(page) || [];
  const outDir = testInfo.outputPath('diagnostics');
  await fs.mkdir(outDir, { recursive: true });
  const file = path.join(outDir, 'browser-network-issues.json');
  await fs.writeFile(file, JSON.stringify({ test: testInfo.title, status: testInfo.status, url: page.url(), issues }, null, 2), 'utf8');
  await testInfo.attach('browser-network-issues.json', { path: file, contentType: 'application/json' });
  try { await checkpoint(page, testInfo, 'final-state'); } catch { /* Browser may have closed after a fatal error. */ }
});

test('public home page renders and login page opens', async ({ page }, testInfo) => {
  await visitAndCapture(page, testInfo, '/', 'home-page', 'Water Delivered to Your Door');
  const loginLink = page.getByRole('link', { name: /log in/i }).first();
  if (await loginLink.isVisible().catch(() => false)) await loginLink.click();
  else await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await checkpoint(page, testInfo, 'login-navigation');
});

test('NWS brand appears in the browser title and site header', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/NWS.*Nirmala Water Supplier/);
  await expect(page.getByRole('link', { name: 'Nirmala Water Supplier home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Nirmala Water Supplier home' })).toContainText('NWS');
});

test('new supplier registers into the supplier dashboard and remains inactive pending approval', async ({ page }) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `nws.supplier.${suffix}@example.test`;
  const phone = phoneFor(suffix);
  const password = 'NwsTest!Pass2026';
  await page.goto('/register');
  await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
  await page.getByLabel('Business / Fleet Name').fill(`NWS Test Supplier ${suffix}`);
  await page.getByLabel('Email Address (optional)').fill(email);
  await page.getByLabel('Phone Number').fill(phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /Create Account/i }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/supplier');
  await expect(page).toHaveURL(/\/supplier$/);
  await expect(page.getByText(/Account Pending Admin Approval/i)).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Logout', exact: true }).click();
  await page.goto('/login');
  await page.getByLabel('Phone Number or Legacy Email').fill(phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/supplier');
  await expect(page).toHaveURL(/\/supplier$/);
  await page.goto('/');
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/supplier');
});

test('new customer registration and login return home; supplier pages remain guarded', async ({ page }) => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `nws.customer.${suffix}@example.test`;
  const phone = phoneFor(suffix);
  const password = 'NwsTest!Pass2026';
  await page.goto('/register');
  await page.getByLabel('Full Name').fill(`NWS Test Customer ${suffix}`);
  await page.getByLabel('Email Address (optional)').fill(email);
  await page.getByLabel('Phone Number').fill(phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /Create Account/i }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await page.goto('/login');
  await page.getByLabel('Phone Number or Legacy Email').fill(phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');
  await page.goto('/supplier');
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');
  await expect(page.getByRole('heading', { name: 'Water Delivered to Your Door' })).toBeVisible();
});

test('admin login routes to the admin dashboard', async ({ page }, testInfo) => {
  const creds = credential('ADMIN');
  test.skip(!creds.email || !creds.password, 'Set isolated E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.');
  await login(page, testInfo, 'ADMIN');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading').first()).toBeVisible();
  await page.goto('/');
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/admin');
});

test('homepage location pin stays private and handles local tanker availability', async ({ page }) => {
  await page.goto('/');
  await page.context().grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
  await page.context().setGeolocation({ latitude: 0, longitude: 0 });
  await page.getByRole('button', { name: /Use current location/i }).click();
  await expect(page.getByText(/GPS location selected:/i)).toBeVisible();
  await expect.poll(async () =>
    (await page.locator('#capacity option').count()) > 1 ||
    (await page.getByText(/No tankers are currently available near this delivery point/i).count()) > 0
  ).toBe(true);
  expect(new URL(page.url()).searchParams.has('latitude')).toBe(false);
  expect(new URL(page.url()).searchParams.has('longitude')).toBe(false);

  if ((await page.locator('#capacity option').count()) <= 1) {
    await expect(page.getByText(/No tankers are currently available near this delivery point/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Request a tanker/i })).toBeDisabled();
    return;
  }

  const capacityId = await page.locator('#capacity option').nth(1).getAttribute('value');
  const waterTypeId = await page.locator('#waterType option').nth(1).getAttribute('value');
  await page.locator('#capacity').selectOption(capacityId!);
  await page.locator('#waterType').selectOption(waterTypeId!);
  if (await page.getByRole('button', { name: /Request a tanker/i }).isDisabled()) {
    return;
  }
  await page.getByRole('button', { name: /Request a tanker/i }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/login');
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('/request-tanker');
  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('nws:request-location') || 'null'));
  expect(stored?.coords?.lat).toEqual(expect.any(Number));
  expect(stored?.coords?.lng).toEqual(expect.any(Number));
  expect(stored?.capacityId).toBe(capacityId);
  expect(stored?.waterTypeId).toBe(waterTypeId);
  expect(new URL(page.url()).searchParams.has('latitude')).toBe(false);
  expect(new URL(page.url()).searchParams.has('longitude')).toBe(false);
});

test('mobile: homepage should fit a 390px-wide viewport without horizontal overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitAndCapture(page, testInfo, '/', 'mobile-home-390px', 'Water Delivered to Your Door');
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  expect(dimensions.document, `Horizontal overflow at mobile width: document=${dimensions.document}px, viewport=${dimensions.viewport}px`).toBeLessThanOrEqual(dimensions.viewport);
});

test('mobile: login and registration credential forms open in the first viewport', async ({ page }) => {
  for (const viewportWidth of [360, 390]) {
    await page.setViewportSize({ width: viewportWidth, height: 740 });
    for (const route of ['/login#credentials', '/register#credentials']) {
      await page.goto(route);
      const credential = route.startsWith('/login')
        ? page.getByLabel('Phone Number or Legacy Email')
        : page.getByLabel('Full Name');
      await expect(credential).toBeVisible();
      const box = await credential.boundingBox();
      expect(box, `${route} credential field should be in the initial mobile viewport`).not.toBeNull();
      expect(box!.y).toBeLessThan(740);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${route} should not overflow a ${viewportWidth}px mobile viewport`).toBeLessThanOrEqual(viewportWidth);
    }
  }
});

test('customer: logged-in homepage should not show account creation CTA', async ({ page }, testInfo) => {
  await login(page, testInfo, 'CUSTOMER');
  await visitAndCapture(page, testInfo, '/', 'customer-home-after-login', 'Water Delivered to Your Door');
  // This assertion intentionally catches the reported regression if the CTA is still rendered.
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);
});

test('customer: orders and request form load without broken layout', async ({ page }, testInfo) => {
  await login(page, testInfo, 'CUSTOMER');
  await visitAndCapture(page, testInfo, '/orders', 'customer-orders', /My Bookings & Orders/i);
  await page.goto('/request-tanker');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Search address or tap map' })).toBeVisible();
  await expect(page.getByText('Set Delivery Location')).toBeVisible();
});

test('customer: saved addresses are limited to three', async ({ page }, testInfo) => {
  const seed = `${Date.now()}`;
  const phone = phoneFor(seed);
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.getByLabel('Full Name').fill('E2E Customer ' + seed.slice(-6));
  await page.getByLabel('Phone Number').fill(phone);
  await page.getByLabel('Password').fill('TestPassword123!');
  await page.getByRole('button', { name: /Create Account/i }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');
  await page.goto('/tankers');
  await expect(page.getByRole('heading', { name: 'Available Tankers' })).toBeVisible();
  const bookLinks = page.locator('a[href^="/book/"]');
  await bookLinks.first().waitFor({ timeout: 10_000 }).catch(() => {});
  if (await bookLinks.count() === 0) test.skip(true, 'No approved, active tanker is available in the isolated test database.');
  await bookLinks.first().click();
  await expect(page.getByRole('heading', { name: 'Confirm Your Tanker Delivery' })).toBeVisible();
  const addressRadios = page.locator('input[name="deliveryAddress"]');
  await page.context().grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
  await page.context().setGeolocation({ latitude: 0.006, longitude: 0.005 });

  for (let i = 0; i < 3; i++) {
    if (i > 0) await page.getByRole('button', { name: /Add New Address/i }).click();
    await expect(page.getByLabel('Address name')).toBeVisible();
    await page.getByLabel('Address name').fill('E2E Address ' + Date.now() + '-' + (i + 1));
    await page.getByLabel('House / flat number').fill('Flat ' + (i + 1));
    await page.getByLabel('Street / road').fill('Test Road');
    await page.getByLabel('Area / locality').fill('Test Sector');
    await page.getByRole('button', { name: /Use current location/i }).click();
    await expect(page.getByText(/Selected:/i)).toBeVisible();
    await checkpoint(page, testInfo, 'address-' + (i + 1) + '-ready-to-save');
    await page.getByRole('button', { name: 'Save address' }).click();
    await expect.poll(() => addressRadios.count()).toBe(i + 1);
    await checkpoint(page, testInfo, 'address-' + (i + 1) + '-saved');
  }

  await expect(addressRadios).toHaveCount(3);
  await expect(page.getByRole('button', { name: /Add New Address/i })).toHaveCount(0);
});

test('supplier: dashboard, tanker list, and orders pages load', async ({ page }, testInfo) => {
  await login(page, testInfo, 'SUPPLIER');
  await visitAndCapture(page, testInfo, '/supplier', 'supplier-dashboard');
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await visitAndCapture(page, testInfo, '/supplier/tankers', 'supplier-tankers', /tanker/i);
  await visitAndCapture(page, testInfo, '/supplier/orders', 'supplier-orders', 'Orders');
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'My tankers' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Orders' })).toBeVisible();
});

test('admin: dashboard and management pages load', async ({ page }, testInfo) => {
  await login(page, testInfo, 'ADMIN');
  await visitAndCapture(page, testInfo, '/admin', 'admin-dashboard', 'Operations Overview');
  const routes = [
    ['/admin/suppliers', 'admin-suppliers', /Supplier Operations & Verification/],
    ['/admin/tankers', 'admin-tankers', /Fleet Verification & Tanker Queue/],
    ['/admin/customers', 'admin-customers', 'Registered Customers'],
    ['/admin/orders', 'admin-orders', 'Platform Orders'],
    ['/admin/pricing', 'admin-pricing', /Pricing & Standards/],
  ] as const;
  for (const [url, screenshotName, heading] of routes) {
    await visitAndCapture(page, testInfo, url, screenshotName, heading);
  }
});

test('role guards: logged-out users cannot remain on supplier/admin pages', async ({ page }, testInfo) => {
  await page.goto('/supplier');
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/login');
  await checkpoint(page, testInfo, 'supplier-route-requires-login');
  await page.goto('/admin');
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe('/login');
  await checkpoint(page, testInfo, 'admin-route-requires-login');
});


