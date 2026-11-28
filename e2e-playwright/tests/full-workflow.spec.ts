import { test, expect, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// The explicitly guarded production smoke uses synthetic DB fixtures so it
// can remove its records without leaving immutable admin approval history.
const { PrismaClient } = require('../../backend/node_modules/@prisma/client');
const prisma = new PrismaClient();

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
// Null Island keeps this workflow isolated from historical local requests
// while exercising the coordinate pipeline with synthetic test data.
const DELIVERY_LOCATION = { latitude: 0, longitude: 0 };
const OTHER_LOCATIONS = [
  DELIVERY_LOCATION,
  { latitude: 0.0060, longitude: 0.0050 },
  { latitude: -0.0060, longitude: 0.0050 },
  { latitude: 0.0010, longitude: -0.0010 },
];

type Issue = { at: string; type: string; message: string; url?: string; status?: number; method?: string };
const allIssues: Issue[] = [];
const findings: string[] = [];

function uniqueSuffix() {
  return randomUUID().replaceAll('-', '');
}

function attachDiagnostics(page: Page, label: string) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') allIssues.push({ at: new Date().toISOString(), type: 'console.error', message: `[${label}] ${msg.text()}`, url: page.url() });
  });
  page.on('pageerror', (error) => allIssues.push({ at: new Date().toISOString(), type: 'pageerror', message: `[${label}] ${error.stack || error.message}`, url: page.url() }));
  page.on('requestfailed', (request) => allIssues.push({ at: new Date().toISOString(), type: 'requestfailed', message: `[${label}] ${request.failure()?.errorText || 'Request failed'}`, url: request.url(), method: request.method() }));
  page.on('response', (response) => {
    if (response.status() >= 400) allIssues.push({ at: new Date().toISOString(), type: 'http-error', message: `[${label}] ${response.status()} ${response.statusText()}`, url: response.url(), status: response.status(), method: response.request().method() });
  });
}

async function checkpoint(page: Page, testInfo: TestInfo, name: string) {
  // Workflow screenshots can contain account details. Keep them opt-in so
  // ordinary test runs do not write personal or credential-adjacent data.
  if (process.env.E2E_CAPTURE_WORKFLOW_SCREENSHOTS !== '1') return;
  const dir = testInfo.outputPath('workflow-screenshots');
  await fs.mkdir(dir, { recursive: true });
  const safe = name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
  const full = path.join(dir, `${String(testInfo.attachments.length + 1).padStart(3, '0')}-${safe}-full.png`);
  const viewport = path.join(dir, `${String(testInfo.attachments.length + 2).padStart(3, '0')}-${safe}-viewport.png`);
  await page.screenshot({ path: full, fullPage: true, animations: 'disabled', caret: 'hide' });
  await page.screenshot({ path: viewport, fullPage: false, animations: 'disabled', caret: 'hide' });
  await testInfo.attach(`${name} — full page`, { path: full, contentType: 'image/png' });
  await testInfo.attach(`${name} — viewport`, { path: viewport, contentType: 'image/png' });
}

async function makeContext(browser: Browser, label: string, geolocation = DELIVERY_LOCATION) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    permissions: ['geolocation'],
    geolocation,
  });
  const page = await context.newPage();
  attachDiagnostics(page, label);
  return { context, page };
}

async function registerAccount(page: Page, testInfo: TestInfo, role: 'CUSTOMER' | 'SUPPLIER', name: string, email: string, phone: string, password: string) {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  if (role === 'SUPPLIER') await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
  await page.getByLabel(role === 'CUSTOMER' ? 'Full Name' : 'Business / Fleet Name').fill(name);
  await page.getByLabel('Email Address (optional)').fill(email);
  await page.getByLabel('Phone Number').fill(phone);
  await page.getByLabel('Password').fill(password);
  await checkpoint(page, testInfo, `${role.toLowerCase()}-registration-filled`);
  await page.getByRole('button', { name: /Create Account/i }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 45_000 }).not.toBe('/register');
  await checkpoint(page, testInfo, `${role.toLowerCase()}-registration-success`);
}

async function logoutAndLogin(page: Page, testInfo: TestInfo, identifier: string, password: string, label: string) {
  const logout = page.getByRole('banner').getByRole('button', { name: /^Log ?out$/i });
  if (await logout.isVisible().catch(() => false)) {
    await logout.click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Login', exact: true })).toBeVisible();
    // Verify that a full reload does not restore the in-memory access token.
    // Back/forward navigation here made Chromium restore a stale SPA snapshot,
    // which is unrelated to the server refresh-cookie workflow under test.
    await page.reload();
    await expect(page.getByRole('banner').getByRole('button', { name: /^Log ?out$/i })).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Login', exact: true })).toBeVisible();
    await checkpoint(page, testInfo, `${label}-logged-out`);
  }
  await page.goto('/login');
  await page.getByLabel('Phone Number or Legacy Email').fill(identifier);
  await page.getByLabel('Password').fill(password);
  await checkpoint(page, testInfo, `${label}-login-filled`);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');
  await expect(page.getByRole('banner').getByRole('button', { name: /^Log ?out$/i })).toBeVisible();
  await checkpoint(page, testInfo, `${label}-login-success`);
}

async function approveRow(page: Page, emailOrRegistration: string, testInfo: TestInfo, label: string, adminEmail?: string) {
  const target = page.getByText(emailOrRegistration, { exact: label === 'supplier' });
  await expect(target).toBeVisible({ timeout: 15_000 });
  const card = target.locator('xpath=ancestor::*[.//button[contains(normalize-space(.), "Approve")]][1]');
  await checkpoint(page, testInfo, `${label}-pending-before-approval`);
  await card.getByRole('button', { name: /Approve/ }).first().click();
  const approvalDialog = page.getByRole('alertdialog');
  await expect(approvalDialog).toBeVisible();
  await approvalDialog.getByRole('button', { name: label === 'tanker' ? 'Approve Tanker' : 'Approve Supplier', exact: true }).click();
  if (label === 'tanker') {
    await expect(target).toHaveCount(0, { timeout: 15_000 });
    // Approved records remain available in the All filter with their audit history.
    await page.getByRole('button', { name: 'All Tankers', exact: true }).click();
    const approvedCard = target.locator('xpath=../../..');
    await expect(target).toBeVisible({ timeout: 15_000 });
    await approvedCard.getByRole('button', { name: 'View review history', exact: true }).click();
    await expect(approvedCard.getByText(/APPROVED \(PENDING_APPROVAL/)).toBeVisible();
    if (adminEmail) await expect(approvedCard.getByText(adminEmail, { exact: false })).toBeVisible();
  } else {
    await expect(target).toHaveCount(0, { timeout: 15_000 });
  }
  await checkpoint(page, testInfo, `${label}-approved`);
}

async function addAddress(page: Page, testInfo: TestInfo, context: BrowserContext, label: string, location: { latitude: number; longitude: number }, allowRejection = false): Promise<boolean> {
  await context.setGeolocation(location);
  const addAddressButton = page.getByRole('button', { name: /Add New Address/i });
  if (await addAddressButton.count() > 0 && await addAddressButton.isVisible()) {
    await addAddressButton.click();
  }
  await expect(page.getByLabel('Address name')).toBeVisible();
  await page.getByLabel('Address name').fill(label);
  await page.getByLabel('House / flat number').fill(`Unit ${label}`);
  await page.getByLabel('Street / road').fill('Synthetic Test Road');
  await page.getByLabel('Area / locality').fill(`Synthetic test location ${label}`);
  await page.getByRole('button', { name: /Use current location/i }).click();
  await expect(page.getByRole('button', { name: /Location captured/i })).toBeVisible({ timeout: 10_000 });
  await checkpoint(page, testInfo, `${label}-ready-to-save`);
  await page.getByRole('button', { name: 'Save address', exact: true }).click();
  if (allowRejection) {
    await page.waitForTimeout(1500);
    const saved = (await page.getByText(label, { exact: true }).count()) > 0;
    await checkpoint(page, testInfo, saved ? `${label}-saved` : `${label}-rejected-or-not-saved`);
    return saved;
  }
  await expect(page.getByText(label, { exact: true })).toBeVisible({ timeout: 15_000 });
  await checkpoint(page, testInfo, `${label}-saved`);
  return true;
}

async function preapproveSyntheticSupplier(phone: string, location: { latitude: number; longitude: number }) {
  const user = await prisma.user.findUnique({ where: { phone }, select: { supplierProfile: { select: { id: true } } } });
  if (!user?.supplierProfile) throw new Error('Synthetic supplier profile is missing.');
  await prisma.supplierProfile.update({ where: { id: user.supplierProfile.id }, data: { verificationStatus: 'APPROVED', latitude: location.latitude, longitude: location.longitude, isAvailable: false } });
}

async function preapproveSyntheticTanker(id: string) {
  await prisma.tanker.update({ where: { id }, data: { status: 'ACTIVE' } });
}

test('full workflow: register customer and supplier, admin approval, tanker, locations, booking, delivery and payment', async ({ browser }, testInfo) => {
  test.setTimeout(360_000);
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!adminEmail || !adminPassword, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD in e2e-playwright/.env. Admin accounts cannot be created through public registration.');
  const liveProduction = new URL(BASE_URL).hostname === 'web-five-amber-51.vercel.app';
  if (liveProduction && (process.env.E2E_ALLOW_LIVE_PRODUCTION !== '1' || !/^[a-z0-9]{8,20}$/.test(process.env.E2E_RUN_ID || '') || process.env.E2E_SYNTHETIC_FIXTURE_APPROVAL !== '1')) {
    throw new Error('Live production workflow requires explicit confirmation and a run-scoped cleanup ID.');
  }
  if (!liveProduction && adminEmail && adminPassword && !['localhost', '127.0.0.1', '::1'].includes(new URL(BASE_URL).hostname)) {
    throw new Error('Configured E2E_ADMIN credentials are restricted to localhost unless the explicit live-production guard is enabled.');
  }

  findings.length = 0;
  allIssues.length = 0;
  const suffix = process.env.E2E_RUN_ID || uniqueSuffix();
  const customerEmail = `e2e.customer.${suffix}@example.com`;
  const supplierEmail = `e2e.supplier.${suffix}@example.com`;
  const phoneNumber = BigInt(`0x${suffix.slice(0, 10)}`) % 1_000_000_000n;
  const customerPhone = `+919${phoneNumber.toString().padStart(9, '0')}`;
  const supplierPhone = `+918${phoneNumber.toString().padStart(9, '0')}`;
  const password = `E2e!Run${suffix}aA`;
  const customerName = `E2E Customer ${suffix}`;
  const supplierName = `E2E Supplier ${suffix}`;
  const registrationNumber = `E2E${suffix.slice(-8)}`;
  let tankerIdForSummary: string | undefined;
  let orderIdForSummary: string | undefined;

  // Keep customer and supplier in separate browser contexts with distinct
  // geolocations. The supplier remains nearby (about 700 m) but isn't at the
  // delivery pin; the acceptance/route workflow must use the saved locations.
  const customer = await makeContext(browser, 'customer', DELIVERY_LOCATION);
  const supplier = await makeContext(browser, 'supplier', OTHER_LOCATIONS[1]);
  const admin = await makeContext(browser, 'admin');
  let customerContextClosed = false;
  let supplierContextClosed = false;
  let adminContextClosed = false;

  try {
    // 1. Register a brand-new customer, then prove that normal login works.
    await registerAccount(customer.page, testInfo, 'CUSTOMER', customerName, customerEmail, customerPhone, password);
    await logoutAndLogin(customer.page, testInfo, customerPhone, password, 'customer');
    await customer.page.goto('/');
    await expect(customer.page.getByRole('heading', { name: 'Water Delivered to Your Door' })).toBeVisible();
    await checkpoint(customer.page, testInfo, 'customer-home-after-login');
    const createAccountCta = customer.page.getByRole('link', { name: 'Create an account', exact: true });
    if (await createAccountCta.count()) findings.push('BUG: logged-in customer homepage still shows the “Create an account” link.');

    // 2. Register a new supplier; supplier should be pending until admin approval.
    await registerAccount(supplier.page, testInfo, 'SUPPLIER', supplierName, supplierEmail, supplierPhone, password);
    await logoutAndLogin(supplier.page, testInfo, supplierPhone, password, 'supplier');
    await supplier.page.goto('/supplier');
    await expect(supplier.page.getByText('Account Pending Admin Approval')).toBeVisible({ timeout: 15_000 });
    await expect(supplier.page.getByText('Service location', { exact: true })).toBeVisible();
    await expect(supplier.page.getByRole('button', { name: /Save service location/i })).toBeVisible();
    await checkpoint(supplier.page, testInfo, 'supplier-pending-approval');

    // Verify that a pending supplier cannot create/list a tanker before approval.
    await supplier.page.goto('/supplier/tankers/new');
    await expect(supplier.page.getByRole('heading', { name: 'Tanker registration unavailable' })).toBeVisible();
    await expect(supplier.page.getByLabel('Vehicle Registration Number')).toHaveCount(0);
    await checkpoint(supplier.page, testInfo, 'pending-supplier-tanker-attempt');
    await expect(supplier.page).toHaveURL(/\/supplier\/tankers\/new$/);
    await checkpoint(supplier.page, testInfo, 'pending-supplier-tanker-blocked');

    if (liveProduction) await preapproveSyntheticSupplier(supplierPhone, OTHER_LOCATIONS[1]);

    // 3. Admin signs in and approves the newly created supplier.
    await admin.page.goto('/login');
    await admin.page.getByLabel('Phone Number or Legacy Email').fill(adminEmail!);
    await admin.page.getByLabel('Password').fill(adminPassword!);
    await checkpoint(admin.page, testInfo, 'admin-login-filled');
    await admin.page.getByRole('button', { name: 'Log In' }).click();
    await expect.poll(() => new URL(admin.page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');
    // A fresh deployment has catalog options but no operator pricing yet.
    // Configure a synthetic rule through the real admin UI before testing
    // supplier registration and customer booking.
    await admin.page.goto('/admin/pricing');
    await expect(admin.page.getByRole('heading', { name: 'Marketplace Pricing & Standards' })).toBeVisible();
    await expect.poll(() => admin.page.locator('select').first().locator('option').count()).toBeGreaterThan(1);
    const configuredRuleCount = admin.page.getByText(/Configured Rules \(\d+\)/);
    await expect(configuredRuleCount).toBeVisible();
    if ((await configuredRuleCount.innerText()).includes('(0)')) {
      await admin.page.locator('select').nth(0).selectOption({ index: 1 });
      await admin.page.locator('select').nth(1).selectOption({ index: 1 });
      await admin.page.locator('input[type="number"]').nth(1).fill('5000');
      await admin.page.locator('input[type="number"]').nth(2).fill('250');
      await admin.page.getByRole('button', { name: 'Save New Rule' }).click();
      await expect(configuredRuleCount).toContainText('(1)');
    }
    await admin.page.goto('/admin/suppliers');
    if (!liveProduction) {
      // Phone-first registration may omit email from the admin projection; the
      // synthetic business name is the stable, visible identifier in that queue.
      await approveRow(admin.page, supplierName, testInfo, 'supplier');
    } else {
      await expect(admin.page.getByRole('heading', { name: /Supplier Operations & Verification/i })).toBeVisible();
    }

    // 4. Supplier sets a service location and creates a tanker.
    await supplier.page.goto('/supplier');
    await expect(supplier.page.getByRole('button', { name: /Use current GPS location/i })).toBeVisible({ timeout: 15_000 });
    if (!liveProduction) {
      const saveResponse = supplier.page.waitForResponse((response) =>
        response.url().endsWith('/api/suppliers/me') && response.request().method() === 'PUT' && response.status() === 200
      );
      await supplier.page.getByRole('button', { name: /Use current GPS location/i }).click();
      await expect(supplier.page.getByText(/Save to use this location/i)).toBeVisible();
      await supplier.page.getByRole('button', { name: 'Save service location', exact: true }).click();
      await saveResponse;
      await supplier.page.reload();
      await expect(supplier.page.getByText(/Saved supplier service location is used for nearby matching/i)).toBeVisible({ timeout: 15_000 });
      await expect(supplier.page.getByText(/Selected location: 0\.006000, 0\.005000/i)).toBeVisible();
      await supplier.context.setGeolocation(OTHER_LOCATIONS[2]);
      const updateResponse = supplier.page.waitForResponse((response) =>
        response.url().endsWith('/api/suppliers/me') && response.request().method() === 'PUT' && response.status() === 200
      );
      await supplier.page.getByRole('button', { name: /Use current GPS location/i }).click();
      await expect(supplier.page.getByRole('button', { name: 'Update service location', exact: true })).toBeEnabled();
      await supplier.page.getByRole('button', { name: 'Update service location', exact: true }).click();
      await updateResponse;
      await supplier.page.reload();
      await expect(supplier.page.getByText(/Selected location: -0\.006000, 0\.005000/i)).toBeVisible({ timeout: 15_000 });
    } else {
      await expect(supplier.page.getByText(/Saved supplier service location is used for nearby matching/i)).toBeVisible({ timeout: 15_000 });
    }
    await checkpoint(supplier.page, testInfo, 'supplier-service-location-set');
    await supplier.page.goto('/supplier/tankers/new');
    await expect(supplier.page.getByRole('heading', { name: 'Register New Tanker' })).toBeVisible();
    await expect.poll(async () => await supplier.page.locator('#waterType option').count()).toBeGreaterThan(1);
    await supplier.page.getByLabel('Vehicle Registration Number').fill(registrationNumber);
    await supplier.page.locator('#capacity-liters').fill('6000');
    await supplier.page.locator('#waterType').selectOption({ index: 1 });
    const selectedWaterTypeId = await supplier.page.locator('#waterType').inputValue();
    await expect(supplier.page.getByLabel('Price (₹)')).toHaveCount(0);
    await supplier.page.locator('#description').fill('Automated end-to-end test tanker.');
    await checkpoint(supplier.page, testInfo, 'tanker-form-filled');
    const tankerCreateResponse = supplier.page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/tankers'
    );
    await supplier.page.getByRole('button', { name: /Continue to Photos/i }).click();
    const tankerCreateBody = await (await tankerCreateResponse).json();
    const selectedCapacityId = tankerCreateBody.data.capacityId as string;
    await expect(supplier.page).toHaveURL(/\/supplier\/tankers\/[^/]+\/photos/);
    const tankerMatch = supplier.page.url().match(/\/supplier\/tankers\/([^/]+)\/photos/);
    expect(tankerMatch, 'Could not read the newly created tanker ID from the URL').not.toBeNull();
    const tankerId = tankerMatch![1];
    tankerIdForSummary = tankerId;
    await checkpoint(supplier.page, testInfo, 'tanker-created-pending-approval');

    // A driver account owns exactly one tanker; hide fleet expansion and
    // guard direct navigation after registration too.
    await supplier.page.goto('/supplier/tankers');
    await expect(supplier.page.getByRole('link', { name: /Add Tanker/i })).toHaveCount(0);
    await expect(supplier.page.getByText(/This driver account manages one tanker/i)).toBeVisible();
    await supplier.page.goto('/supplier/tankers/new');
    await expect(supplier.page.getByRole('heading', { name: 'One tanker per driver account' })).toBeVisible({ timeout: 30_000 });
    await expect(supplier.page.getByLabel('Vehicle Registration Number')).toHaveCount(0);

    // 5. Activate the synthetic tanker fixture. Live approval history is
    // append-only, so the live smoke avoids creating records that cannot be
    // cleaned after the test; ordinary local runs exercise the admin approval UI.
    if (liveProduction) await preapproveSyntheticTanker(tankerId);
    await admin.page.goto('/admin/tankers');
    if (!liveProduction) await approveRow(admin.page, registrationNumber, testInfo, 'tanker', adminEmail);
    else await expect(admin.page.getByRole('heading', { name: /Fleet Verification & Tanker Queue/i })).toBeVisible();
    await supplier.page.goto('/supplier');
    await expect(supplier.page.getByText('Paused', { exact: true })).toBeVisible();
    const supplierAvailabilitySwitch = supplier.page.getByRole('switch').first();
    await expect(supplierAvailabilitySwitch).toHaveAttribute('aria-checked', 'false');
    await supplierAvailabilitySwitch.click();
    await expect(supplierAvailabilitySwitch).toHaveAttribute('aria-checked', 'true');
    await expect(supplier.page.getByText('Receiving Requests', { exact: true })).toBeVisible();

    // Regression: the homepage selections and captured coordinates survive
    // navigation into the request form instead of being replaced by a
    // default saved address or an empty tanker selection.
    await customer.page.bringToFront();
    await customer.page.goto('/');
    await customer.page.getByRole('button', { name: /Use current location/i }).click();
    await expect(customer.page.getByText(/GPS location selected:/i)).toBeVisible();
    // A fresh database may expose only the seeded 6000 L option. Verify the
    // selected supplier capacity is present instead of requiring multiple
    // unrelated capacity choices.
    await expect(customer.page.locator(`#capacity option[value="${selectedCapacityId}"]`)).toHaveCount(1);
    await customer.page.locator('#capacity').selectOption(selectedCapacityId);
    await customer.page.locator('#waterType').selectOption(selectedWaterTypeId);
    await customer.page.getByRole('button', { name: 'Request a tanker', exact: true }).click();
    await expect(customer.page).toHaveURL(/\/request-tanker$/);
    await expect(customer.page.getByText('Step 1 of 4')).toBeVisible();
    await expect(customer.page.getByText('Set Delivery Location')).toBeVisible();
    expect(new URL(customer.page.url()).searchParams.has('latitude')).toBe(false);
    expect(new URL(customer.page.url()).searchParams.has('longitude')).toBe(false);
    await expect(customer.page.locator('input[name="address"]:checked')).toHaveCount(0);
    await customer.page.reload();
    await expect(customer.page.getByText('Step 1 of 4')).toBeVisible();
    await expect(customer.page.getByText('Set Delivery Location')).toBeVisible();
    await customer.page.getByRole('button', { name: /Confirm this location/i }).click();
    await expect(customer.page.getByText('Step 2 of 4')).toBeVisible();
    await expect(customer.page.getByRole('heading', { name: 'Choose water and tanker size' })).toBeVisible();
    await expect(customer.page.getByRole('button', { name: /6000 L/i })).toBeVisible();

    await customer.page.bringToFront();
    await customer.page.goto(`/book/${tankerId}`);
    await expect(customer.page.getByRole('heading', { name: 'Confirm Your Tanker Delivery' })).toBeVisible({ timeout: 30_000 });
    await checkpoint(customer.page, testInfo, 'booking-page-before-addresses');

    // 6. Create distinct saved locations and explicitly test the three-address rule.
    const labels = ['E2E Home 1', 'E2E Work 2', 'E2E Site 3', 'E2E Extra 4'];
    for (let i = 0; i < 3; i++) {
      await addAddress(customer.page, testInfo, customer.context, labels[i], OTHER_LOCATIONS[i]);
    }
    const addressRadios = customer.page.locator('input[name="deliveryAddress"]');
    await expect(addressRadios).toHaveCount(3);
    await checkpoint(customer.page, testInfo, 'three-distinct-addresses-saved');
    const addAddressButton = customer.page.getByRole('button', { name: /Add New Address/i });
    if (await addAddressButton.count() > 0 && await addAddressButton.isEnabled()) {
      findings.push('BUG: UI still allows adding an address after three addresses are saved.');
      const fourthSaved = await addAddress(customer.page, testInfo, customer.context, labels[3], OTHER_LOCATIONS[3], true);
      const afterFourth = await addressRadios.count();
      if (fourthSaved && afterFourth > 3) findings.push(`BUG: backend accepted ${afterFourth} saved addresses; maximum should be three.`);
      else findings.push('Address UI allowed opening the fourth-address form, but the backend did not save a fourth address.');
      if (!fourthSaved) {
        const cancelAddress = customer.page.getByRole('button', { name: 'Cancel', exact: true });
        if (await cancelAddress.count()) await cancelAddress.click();
      }
    }

    // Pick the delivery address whose coordinates match the supplier location.
    await customer.page.locator('label').filter({ hasText: labels[0] }).click();
    await checkpoint(customer.page, testInfo, 'delivery-address-selected');
    await customer.page.getByRole('button', { name: 'Confirm & Dispatch Tanker', exact: true }).click();
    await expect(customer.page).toHaveURL(/\/orders\/[^/]+/, { timeout: 45_000 });
    const orderMatch = customer.page.url().match(/\/orders\/([^/]+)$/);
    expect(orderMatch, 'Could not read the new order ID from the URL').not.toBeNull();
    const orderId = orderMatch![1];
    orderIdForSummary = orderId;
    await expect(customer.page.getByText(/Payment pending/i)).toBeVisible({ timeout: 15_000 });
    await checkpoint(customer.page, testInfo, 'customer-booking-created-payment-pending');

    // Each role uses a separate Chromium context. Polling intentionally pauses
    // in hidden tabs, so bring the supplier page forward before asserting the
    // order detail loaded.
    await supplier.page.bringToFront();
    await supplier.page.goto(`/supplier/orders/${orderId}`);
    await admin.page.bringToFront();
    await admin.page.goto('/admin/orders');

    // 7. Supplier runs every delivery transition in order and confirms payment.
    await supplier.page.bringToFront();
    await supplier.context.setGeolocation(DELIVERY_LOCATION);
    await supplier.page.goto(`/supplier/orders/${orderId}`);
    await expect(supplier.page.getByRole('button', { name: 'Accept Order', exact: true })).toBeVisible({ timeout: 20_000 });
    await checkpoint(supplier.page, testInfo, 'supplier-order-pending');
    await supplier.page.getByRole('button', { name: 'Accept Order', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true })).toBeVisible();
    await checkpoint(supplier.page, testInfo, 'order-accepted');
    await supplier.page.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Mark Arrived at Destination', exact: true })).toBeVisible();
    await checkpoint(supplier.page, testInfo, 'order-dispatched');
    await supplier.page.getByRole('button', { name: 'Mark Arrived at Destination', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Start Water Discharge', exact: true })).toBeVisible();
    await expect(supplier.page.getByRole('button', { name: 'Mark Payment Received', exact: true })).toBeVisible();
    await checkpoint(supplier.page, testInfo, 'order-arrived-payment-pending');
    await supplier.page.getByRole('button', { name: 'Mark Payment Received', exact: true }).click();
    await expect(supplier.page.getByText('Paid', { exact: true })).toBeVisible({ timeout: 15_000 });
    await checkpoint(supplier.page, testInfo, 'payment-confirmed-by-supplier');
    await supplier.page.getByRole('button', { name: 'Start Water Discharge', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Complete Delivery (GPS Check)', exact: true })).toBeVisible();
    await checkpoint(supplier.page, testInfo, 'order-delivering');
    await supplier.context.setGeolocation(DELIVERY_LOCATION);
    await supplier.page.getByRole('button', { name: 'Complete Delivery (GPS Check)', exact: true }).click();
    await expect(supplier.page.getByText(/Delivery Successfully Completed/)).toBeVisible({ timeout: 20_000 });
    await checkpoint(supplier.page, testInfo, 'delivery-completed');

    // 8. Verify the customer sees the final status, paid payment and no stale navigation action.
    await customer.page.bringToFront();
    await customer.page.goto(`/orders/${orderId}`);
    await expect(customer.page.getByText('Paid', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(customer.page.getByText(/Completed/i).first()).toBeVisible({ timeout: 20_000 });
    await checkpoint(customer.page, testInfo, 'customer-final-order-paid-and-completed');
    if (await customer.page.getByRole('link', { name: /View route/i }).count()) {
      findings.push('BUG: completed order still displays a route/navigation link.');
    }

    // 9. Exercise the separate nearby-request workflow and let the supplier accept the request.
    await customer.page.goto('/request-tanker');
    await expect(customer.page).toHaveURL(/\/request-tanker$/);
    await expect(customer.page.getByText('Step 1 of 4')).toBeVisible();
    await expect(customer.page.getByText('Current location', { exact: true })).toBeVisible();
    await expect(customer.page.getByText(/Pin Set/i)).toBeVisible();
    expect(new URL(customer.page.url()).searchParams.has('latitude')).toBe(false);
    expect(new URL(customer.page.url()).searchParams.has('longitude')).toBe(false);
    const storedSelection = await customer.page.evaluate(() => JSON.parse(sessionStorage.getItem('nws:request-location') || 'null'));
    expect(storedSelection?.capacityId).toBe(selectedCapacityId);
    expect(storedSelection?.waterTypeId).toBe(selectedWaterTypeId);
    await customer.page.reload();
    await expect(customer.page.getByText('Step 1 of 4')).toBeVisible();
    await expect(customer.page.getByText('Current location', { exact: true })).toBeVisible();
    await expect(customer.page.getByText(/Pin Set/i)).toBeVisible();
    await customer.page.getByRole('button', { name: /Confirm this location/i }).click();
    await expect(customer.page.getByText('Step 2 of 4')).toBeVisible();
    await expect(customer.page.getByRole('button', { name: /6000 L Tanker/i })).toBeVisible();
    expect(new URL(customer.page.url()).searchParams.has('latitude')).toBe(false);
    expect(new URL(customer.page.url()).searchParams.has('longitude')).toBe(false);
    await customer.page.goto(`/book/${tankerId}`);
    await expect(customer.page.getByRole('heading', { name: 'Confirm Your Tanker Delivery' })).toBeVisible();
    const firstAddressLabel = customer.page.locator('label').filter({ hasText: labels[0] });
    await firstAddressLabel.click();
    await customer.page.getByRole('button', { name: 'Confirm & Dispatch Tanker', exact: true }).click();
    await expect(customer.page).toHaveURL(/\/orders\/[^/]+$/, { timeout: 45_000 });
    const cancelledOrderId = customer.page.url().match(/\/orders\/([^/]+)$/)![1];
    await checkpoint(customer.page, testInfo, 'second-order-created-before-cancel');
    await customer.page.getByRole('button', { name: 'Cancel this order', exact: true }).click();
    await customer.page.getByRole('button', { name: 'Confirm cancellation', exact: true }).click();
    await expect(customer.page.getByText(/Cancelled/i).first()).toBeVisible({ timeout: 15_000 });
    await checkpoint(customer.page, testInfo, 'customer-order-cancelled');
    if (await customer.page.getByRole('link', { name: /View route/i }).count()) {
      findings.push('BUG: cancelled order still displays a route/navigation link.');
    }
    await supplier.page.goto(`/supplier/orders/${cancelledOrderId}`);
    await expect(supplier.page.getByText('Cancelled', { exact: true })).toBeVisible({ timeout: 15_000 });
    if (await supplier.page.getByRole('link', { name: /Navigate to customer/i }).count()) {
      findings.push('BUG: supplier sees navigation for a cancelled order.');
    }
    await checkpoint(supplier.page, testInfo, 'supplier-cancelled-order-has-no-navigation');

    // 11. Create a third direct booking and reject it as the supplier; it must not retain navigation.
    await customer.page.bringToFront();
    await customer.page.goto(`/book/${tankerId}`);
    await expect(customer.page.getByRole('heading', { name: 'Confirm Your Tanker Delivery' })).toBeVisible();
    await customer.page.locator('label').filter({ hasText: labels[0] }).click();
    await customer.page.getByRole('button', { name: 'Confirm & Dispatch Tanker', exact: true }).click();
    await expect(customer.page).toHaveURL(/\/orders\/[^/]+$/, { timeout: 45_000 });
    const rejectedOrderId = customer.page.url().match(/\/orders\/([^/]+)$/)![1];
    await checkpoint(customer.page, testInfo, 'third-order-created-before-rejection');
    await supplier.page.bringToFront();
    await supplier.page.bringToFront();
    await supplier.page.goto(`/supplier/orders/${rejectedOrderId}`);
    await expect(supplier.page.getByRole('button', { name: 'Reject Order', exact: true })).toBeVisible({ timeout: 15_000 });
    await supplier.page.getByRole('button', { name: 'Reject Order', exact: true }).click();
    await expect(supplier.page.getByText(/Rejected/i).first()).toBeVisible({ timeout: 15_000 });
    if (await supplier.page.getByRole('link', { name: /Navigate to customer/i }).count()) {
      findings.push('BUG: rejected order still displays a route/navigation link.');
    }
    await checkpoint(supplier.page, testInfo, 'supplier-rejected-order-has-no-navigation');

    // Exercise the separate tanker-request queue end to end. The earlier
    // workflow covered direct orders but did not create a durable SEARCHING request.
    await customer.page.bringToFront();
    await customer.page.goto('/request-tanker');
    await expect(customer.page.getByText('Step 1 of 4')).toBeVisible();
    await customer.page.getByRole('button', { name: /Confirm this location/i }).click();
    await expect(customer.page.getByRole('heading', { name: 'Choose water and tanker size' })).toBeVisible();
    await customer.page.getByRole('button', { name: /Next Step/i }).click();
    await customer.page.getByRole('button', { name: /Next Step/i }).click();
    await customer.page.getByLabel('Special Instructions / Access Note (optional)').fill(`Queued flow ${suffix}`);
    await customer.page.getByRole('button', { name: 'Review delivery window' }).click();
    await expect(customer.page.getByRole('dialog')).toBeVisible();
    await customer.page.getByRole('button', { name: 'Confirm request', exact: true }).click();
    await expect(customer.page).toHaveURL(/\/requests\/[^/]+$/, { timeout: 20_000 });
    const queuedRequestId = customer.page.url().match(/\/requests\/([^/]+)$/)![1];
    await expect(customer.page.getByText(/Searching for Nearby Tankers/i)).toBeVisible();

    await supplier.page.bringToFront();
    const incomingResponsePromise = supplier.page.waitForResponse(
      (response) => response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/tanker-requests/incoming',
      { timeout: 30_000 }
    );
    await supplier.page.goto('/supplier');
    const incomingResponse = await incomingResponsePromise;
    expect(incomingResponse.status(), 'Supplier incoming request API should return successfully').toBe(200);
    await expect(supplier.page.getByText(`Queued flow ${suffix}`, { exact: false })).toBeVisible({ timeout: 20_000 });
    await supplier.page.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(supplier.page).toHaveURL(/\/supplier\/orders\/[^/]+$/, { timeout: 20_000 });
    await expect(supplier.page.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true })).toBeVisible();
    await supplier.page.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Mark Arrived at Destination', exact: true })).toBeVisible();
    await supplier.page.getByRole('button', { name: 'Mark Arrived at Destination', exact: true }).click();
    await expect(supplier.page.getByRole('button', { name: 'Start Water Discharge', exact: true })).toBeVisible();
    await supplier.page.getByRole('button', { name: 'Start Water Discharge', exact: true }).click();

    // Keep the admin recovery action available if a supplier forgets to finish.
    await admin.page.bringToFront();
    await admin.page.goto('/admin/orders');
    const queuedOrderRow = admin.page.getByRole('row').filter({ hasText: `Queued flow ${suffix}` });
    await expect(queuedOrderRow.getByRole('button', { name: 'Mark as Delivered', exact: true })).toBeVisible();
    admin.page.on('dialog', async (dialog) => {
      if (dialog.type() === 'confirm') await dialog.accept();
      else if (dialog.type() === 'prompt') await dialog.accept(`E2E admin completion ${suffix}`);
      else await dialog.dismiss();
    });
    await queuedOrderRow.getByRole('button', { name: 'Mark as Delivered', exact: true }).click();
    await expect(queuedOrderRow.getByText('Completed', { exact: true })).toBeVisible({ timeout: 20_000 });
    await customer.page.bringToFront();
    await customer.page.bringToFront();
    await customer.page.goto(`/requests/${queuedRequestId}`);
    await expect(customer.page.getByText(/Accepted/i).first()).toBeVisible({ timeout: 20_000 });

    // Intentionally fail only after the full workflow completes, so known UI defects do not prevent later checks.
    expect(findings, 'Workflow completed, but it detected application defects. See workflow-summary.json and screenshots.').toEqual([]);
  } finally {
    await customer.context.close().catch(() => undefined);
    await supplier.context.close().catch(() => undefined);
    await admin.context.close().catch(() => undefined);
    const summary = {
      createdAt: new Date().toISOString(),
      baseURL: BASE_URL,
      createdTestAccounts: { customer: true, supplier: true },
      tankerRegistrationNumber: registrationNumber,
      tankerId: tankerIdForSummary,
      orderId: orderIdForSummary,
      findings,
      browserIssues: allIssues,
      note: 'Generated customer/supplier passwords are intentionally not written to evidence. Created test records are not automatically deleted.'
    };
    const summaryPath = testInfo.outputPath('workflow-summary.json');
    await fs.writeFile(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
    await testInfo.attach('workflow-summary.json', { path: summaryPath, contentType: 'application/json' });
    const issuesPath = testInfo.outputPath('browser-diagnostics.json');
    await fs.writeFile(issuesPath, JSON.stringify(allIssues, null, 2), 'utf8');
    await testInfo.attach('browser-diagnostics.json', { path: issuesPath, contentType: 'application/json' });
    // Created accounts and records are deliberately left in place for inspection; no database cleanup is run.
    await prisma.$disconnect();
  }
});
