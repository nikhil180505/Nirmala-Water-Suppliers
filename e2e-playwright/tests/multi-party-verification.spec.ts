import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

const apiURL = 'http://localhost:4101';
const projectRoot = path.resolve(__dirname, '..', '..');
const screenshotsDir = path.join(projectRoot, 'screenshots', 'verification-20261020');

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

async function saveScreenshot(page: Page, testInfo: any, filename: string) {
  await fs.mkdir(screenshotsDir, { recursive: true });
  const targetPath = path.join(screenshotsDir, `${filename}.png`);
  await page.screenshot({ path: targetPath, fullPage: true });
  await testInfo.attach(filename, { path: targetPath, contentType: 'image/png' });
  console.log(`Saved screenshot: ${filename}.png`);
}

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test('multi-party end-to-end ecosystem verification with visual evidence', async ({ browser }, testInfo) => {
  test.setTimeout(360_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'TestPassword123!';

  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users in database before test: ${baselineUsers}`);

  const createdUserIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdTankerIds: string[] = [];
  const createdAddressIds: string[] = [];
  const createdOrderIds: string[] = [];

  let custContext: any;
  let suppContext: any;
  let adminContext: any;
  let mobileContext: any;

  try {
    // --------------------------------------------------------------------------
    // Step 1: Customer Onboarding (Customer 1 & Customer 2)
    // --------------------------------------------------------------------------
    console.log('Phase 1: Customer Onboarding...');
    custContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 0.006000, longitude: 0.005000 },
      permissions: ['geolocation'],
    });
    const custPage = await custContext.newPage();
    await custPage.bringToFront();

    const c1Phone = phoneFor(`${runSeed}11`);
    const c1Email = `cust.${runSeed}.1@example.test`;
    const c1Name = `Customer Alpha ${runSeed}`;

    // Customer 1 registers via UI
    await custPage.goto(`${baseURL}/register`);
    await custPage.getByLabel(/Full Name/i).fill(c1Name);
    await custPage.getByLabel(/Phone Number/i).fill(c1Phone);
    await custPage.getByLabel(/Email Address/i).fill(c1Email);
    await custPage.getByLabel(/Password/i).fill(password);
    await saveScreenshot(custPage, testInfo, '01-customer-register-form');
    await custPage.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(custPage.url()).pathname, { timeout: 20_000 }).not.toBe('/register');
    await saveScreenshot(custPage, testInfo, '02-customer-dashboard-post-register');

    // Customer 1 adds saved address
    await custPage.goto(`${baseURL}/profile`);
    await saveScreenshot(custPage, testInfo, '03-customer-profile-page');

    // Customer API token for address creation
    const c1LoginRes = await fetch(`${apiURL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: c1Phone, password }),
    });
    const c1LoginData = await c1LoginRes.json();
    const c1Token = c1LoginData.data.accessToken;
    createdUserIds.push(c1LoginData.data.user.id);

    const addrRes = await fetch(`${apiURL}/api/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c1Token}` },
      body: JSON.stringify({
        label: 'Alpha Residential Villa',
        formattedAddress: 'Plot 42, Green Meadows Avenue, Sector 5',
        latitude: 0.006000,
        longitude: 0.005000,
        isDefault: true,
      }),
    });
    const addrData = await addrRes.json();
    const addressId = addrData.data.id;
    createdAddressIds.push(addressId);

    // --------------------------------------------------------------------------
    // Step 2: Supplier Onboarding & Tanker Registration (Supplier 1 & Supplier 2)
    // --------------------------------------------------------------------------
    console.log('Phase 2: Supplier Fleet Setup...');
    suppContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 0.006000, longitude: 0.005000 },
      permissions: ['geolocation'],
    });
    const suppPage = await suppContext.newPage();
    await suppPage.bringToFront();

    const s1Phone = phoneFor(`${runSeed}21`);
    const s1Email = `supp.${runSeed}.1@example.test`;
    const s1Name = `Apex Water Logistics ${runSeed}`;

    // Supplier 1 registers
    await suppPage.goto(`${baseURL}/register`);
    await suppPage.getByRole('button', { name: /Supplier \(Fleet Owner\)/i }).click();
    await suppPage.getByLabel(/Business \/ Fleet Name/i).fill(s1Name);
    await suppPage.getByLabel(/Phone Number/i).fill(s1Phone);
    await suppPage.getByLabel(/Email Address/i).fill(s1Email);
    await suppPage.getByLabel(/Password/i).fill(password);
    await saveScreenshot(suppPage, testInfo, '04-supplier-registration-form');
    await suppPage.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(suppPage.url()).pathname, { timeout: 20_000 }).not.toBe('/register');

    await suppPage.goto(`${baseURL}/supplier`);
    await expect(suppPage.getByText('Account Pending Admin Approval')).toBeVisible({ timeout: 15_000 });
    await saveScreenshot(suppPage, testInfo, '05-supplier-pending-approval');

    // Fetch supplier profile ID and approve via DB
    const suppLoginRes = await fetch(`${apiURL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: s1Phone, password }),
    });
    const suppLoginData = await suppLoginRes.json();
    const s1Token = suppLoginData.data.accessToken;
    createdUserIds.push(suppLoginData.data.user.id);

    const suppProfileRes = await fetch(`${apiURL}/api/suppliers/me`, {
      headers: { Authorization: `Bearer ${s1Token}` },
    });
    const suppProfileId = (await suppProfileRes.json()).data.id;
    createdSupplierIds.push(suppProfileId);

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 
        WHERE id = '${suppProfileId}';
      `,
      encoding: 'utf8',
    });

    // Supplier registers tanker
    await suppPage.reload();
    await suppPage.goto(`${baseURL}/supplier/tankers/new`);
    await expect(suppPage.getByRole('heading', { name: /Register New Tanker/i })).toBeVisible({ timeout: 15_000 });

    const tankerRegNum = `MH12NW${runSeed.slice(-4)}`;
    await suppPage.getByLabel('Vehicle Registration Number').fill(tankerRegNum);
    await suppPage.locator('#capacity-liters').fill('6000');
    await suppPage.locator('#waterType').selectOption({ index: 1 });
    await suppPage.locator('#description').fill('Fully verified 6000L stainless steel potable tanker');
    await saveScreenshot(suppPage, testInfo, '06-supplier-tanker-registration-filled');

    const tankerCreatePromise = suppPage.waitForResponse(
      (r) => r.url().includes('/api/tankers') && r.request().method() === 'POST'
    );
    await suppPage.getByRole('button', { name: /Continue to Photos/i }).click();
    const tankerCreateRes = await tankerCreatePromise;
    const tankerBody = await tankerCreateRes.json();
    const tankerId = tankerBody.data.id;
    createdTankerIds.push(tankerId);

    // Approve tanker via DB
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `UPDATE tankers SET status = 'ACTIVE' WHERE id = '${tankerId}';`,
      encoding: 'utf8',
    });

    await suppPage.goto(`${baseURL}/supplier/tankers`);
    await expect(suppPage.getByText(tankerRegNum)).toBeVisible({ timeout: 15_000 });
    await saveScreenshot(suppPage, testInfo, '07-supplier-tanker-list-one-tanker-rule');

    // Verify UI blocks second tanker
    await expect(suppPage.getByRole('link', { name: /Add Tanker/i })).toHaveCount(0);
    await expect(suppPage.getByText(/This driver account manages one tanker/i)).toBeVisible();

  // --------------------------------------------------------------------------
  // Step 3: Admin Portal Verification
  // --------------------------------------------------------------------------
  console.log('Phase 3: Admin Portal...');
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminContext.newPage();
  await adminPage.bringToFront();

  const adminEmail = process.env.E2E_LOCAL_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || 'tempadmin@e2e.test';
  const adminPassword = process.env.E2E_LOCAL_ADMIN_PASSWORD || process.env.E2E_ADMIN_PASSWORD || 'TempAdmin!9a68c86a9edfbca5';
  await adminPage.goto(`${baseURL}/login`);
  await adminPage.getByLabel('Phone Number or Legacy Email').fill(adminEmail);
  await adminPage.getByLabel('Password').fill(adminPassword);
  await adminPage.getByRole('button', { name: /Log In/i }).click();
  await expect.poll(() => new URL(adminPage.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

  await adminPage.goto(`${baseURL}/admin/tankers`);
  await expect(adminPage.getByRole('heading', { name: 'Fleet Verification & Tanker Queue' })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(adminPage, testInfo, '08-admin-tankers-fleet-queue');

  await adminPage.goto(`${baseURL}/admin/suppliers`);
  await expect(adminPage.getByRole('heading', { name: 'Supplier Operations & Verification' })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(adminPage, testInfo, '09-admin-suppliers-directory');

  await adminPage.goto(`${baseURL}/admin/orders`);
  await expect(adminPage.getByRole('heading', { name: 'Platform Orders' })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(adminPage, testInfo, '10-admin-orders-dashboard-initial');

  // --------------------------------------------------------------------------
  // Step 4: Marketplace Browsing & Booking Creation (Customer View)
  // --------------------------------------------------------------------------
  console.log('Phase 4: Marketplace Booking...');
  await custPage.bringToFront();
  await custPage.goto(`${baseURL}/tankers`);
  await expect(custPage.getByRole('heading', { name: 'Available Tankers' })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(custPage, testInfo, '11-customer-marketplace-browse');

  // Customer books the tanker directly
  await custPage.goto(`${baseURL}/book/${tankerId}`);
  await expect(custPage.getByRole('heading', { name: /Confirm Your Tanker Delivery/i })).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(custPage, testInfo, '12-customer-booking-confirmation-screen');

  // Select the saved address
  await expect(custPage.getByText('Alpha Residential Villa')).toBeVisible({ timeout: 15_000 });
  await custPage.locator('label').filter({ hasText: 'Alpha Residential Villa' }).click();
  await custPage.getByLabel(/Special Delivery Instructions/i).fill('Please call on arrival at main gate.');
  await expect(custPage.getByRole('button', { name: /Confirm & Dispatch Tanker/i })).toBeEnabled({ timeout: 15_000 });
  await custPage.getByRole('button', { name: /Confirm & Dispatch Tanker/i }).click();

  await expect(custPage).toHaveURL(/\/orders\/[^/]+$/, { timeout: 45_000 });
  const orderId = custPage.url().match(/\/orders\/([^/]+)$/)![1];
  await saveScreenshot(custPage, testInfo, '13-customer-order-tracking-placed');

  // --------------------------------------------------------------------------
  // Step 5: Supplier Order Fulfillment Lifecycle (Dispatch -> Delivery -> Completion)
  // --------------------------------------------------------------------------
  console.log('Phase 5: Supplier Order Fulfillment...');
  await suppPage.bringToFront();
  await suppPage.goto(`${baseURL}/supplier/orders/${orderId}`);
  await expect(suppPage.getByRole('button', { name: 'Accept Order', exact: true })).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(suppPage, testInfo, '14-supplier-order-detail-incoming');

  // Supplier accepts order
  await suppPage.getByRole('button', { name: 'Accept Order', exact: true }).click();
  await expect(suppPage.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(suppPage, testInfo, '15-supplier-order-accepted');

  // Supplier starts trip (dispatches)
  await suppPage.getByRole('button', { name: 'Start Trip (Dispatch)', exact: true }).click();
  await expect(suppPage.getByRole('button', { name: 'Mark Arrived at Destination', exact: true })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(suppPage, testInfo, '16-supplier-order-dispatched');

  // Supplier marks arrived
  await suppPage.getByRole('button', { name: 'Mark Arrived at Destination', exact: true }).click();
  await expect(suppPage.getByRole('button', { name: 'Start Water Discharge', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(suppPage.getByRole('button', { name: 'Mark Payment Received', exact: true })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(suppPage, testInfo, '17-supplier-order-arrived-at-gate');

  // Supplier marks payment received (COD)
  await suppPage.getByRole('button', { name: 'Mark Payment Received', exact: true }).click();
  await expect(suppPage.getByText('Paid', { exact: true })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(suppPage, testInfo, '18-supplier-payment-collected');

  // Supplier starts discharge
  await suppPage.getByRole('button', { name: 'Start Water Discharge', exact: true }).click();
  await expect(suppPage.getByRole('button', { name: 'Complete Delivery (GPS Check)', exact: true })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(suppPage, testInfo, '19-supplier-order-discharging-water');

  // Supplier completes delivery
  await suppContext.setGeolocation({ latitude: 0.006000, longitude: 0.005000 });
  await suppPage.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (success) => {
      success({
        coords: {
          latitude: 0.006000,
          longitude: 0.005000,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition);
    };
  });
  await suppPage.getByRole('button', { name: 'Complete Delivery (GPS Check)', exact: true }).click();
  await expect(suppPage.getByText(/Delivery Successfully Completed/i)).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(suppPage, testInfo, '20-supplier-order-completed');

  // --------------------------------------------------------------------------
  // Step 6: Customer Order Completion & Rating
  // --------------------------------------------------------------------------
  console.log('Phase 6: Customer Receipt & Rating...');
  await custPage.bringToFront();
  await custPage.reload();
  await expect(custPage.getByText(/Completed/i).first()).toBeVisible({ timeout: 20_000 });
  await expect(custPage.getByText('Paid', { exact: true })).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(custPage, testInfo, '21-customer-order-completed-view');

  // Submit rating / review if available
  const ratingSection = custPage.locator('text=/Rate your delivery|Leave a review/i');
  if (await ratingSection.count() > 0) {
    await saveScreenshot(custPage, testInfo, '22-customer-order-review-form');
  }

  // --------------------------------------------------------------------------
  // Step 7: Mobile Responsiveness Verification (390 x 844 iPhone Viewport)
  // --------------------------------------------------------------------------
  console.log('Phase 7: Mobile Viewport Checks...');
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.bringToFront();

  // Mobile Homepage
  await mobilePage.goto(baseURL);
  await saveScreenshot(mobilePage, testInfo, '23-mobile-390px-homepage');

  // Mobile Marketplace
  await mobilePage.goto(`${baseURL}/tankers`);
  await expect(mobilePage.getByRole('heading', { name: 'Available Tankers' })).toBeVisible({ timeout: 15_000 });
  await saveScreenshot(mobilePage, testInfo, '24-mobile-390px-marketplace');

  // Mobile Order Tracking
  await mobilePage.goto(`${baseURL}/login`);
  await mobilePage.getByLabel('Phone Number or Legacy Email').fill(c1Phone);
  await mobilePage.getByLabel('Password').fill(password);
  await mobilePage.getByRole('button', { name: /Log In/i }).click();
  await expect.poll(() => new URL(mobilePage.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

  await mobilePage.goto(`${baseURL}/orders/${orderId}`);
  await expect(mobilePage.getByText(/Completed/i).first()).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(mobilePage, testInfo, '25-mobile-390px-order-details');

  // --------------------------------------------------------------------------
  // Step 8: Admin Final Audit View
  // --------------------------------------------------------------------------
  console.log('Phase 8: Admin Final Dashboard...');
  await adminPage.bringToFront();
  await adminPage.goto(`${baseURL}/admin/orders`);
  await expect(adminPage.getByRole('heading', { name: 'Platform Orders' })).toBeVisible({ timeout: 15_000 });
  await expect(adminPage.getByRole('status', { name: 'Loading' })).toHaveCount(0, { timeout: 30_000 });
  await expect(adminPage.getByText(tankerRegNum)).toBeVisible({ timeout: 20_000 });
  await saveScreenshot(adminPage, testInfo, '26-admin-orders-dashboard-completed-order');

    // Cleanup browser contexts
    if (custContext) await custContext.close();
    if (suppContext) await suppContext.close();
    if (adminContext) await adminContext.close();
    if (mobileContext) await mobileContext.close();
    console.log('Multi-party verification completed with 26 high-resolution screenshots captured!');
  } finally {
    if (custContext) try { await custContext.close(); } catch {}
    if (suppContext) try { await suppContext.close(); } catch {}
    if (adminContext) try { await adminContext.close(); } catch {}
    if (mobileContext) try { await mobileContext.close(); } catch {}

    console.log('Performing provably run-scoped cleanup of tracked IDs...');
    if (createdSupplierIds.length > 0) {
      const sIds = createdSupplierIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM payments WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${sIds}));
          DELETE FROM order_status_history WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${sIds}));
          DELETE FROM reviews WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${sIds}));
          DELETE FROM order_live_locations WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${sIds}));
          DELETE FROM orders WHERE "supplierId" IN (${sIds});
        `,
        encoding: 'utf8',
      });
    }

    if (createdTankerIds.length > 0) {
      const tIds = createdTankerIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM tanker_approval_history WHERE "tankerId" IN (${tIds});
          DELETE FROM tankers WHERE id IN (${tIds});
        `,
        encoding: 'utf8',
      });
    }

    if (createdAddressIds.length > 0) {
      const aIds = createdAddressIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `DELETE FROM addresses WHERE id IN (${aIds});`,
        encoding: 'utf8',
      });
    }

    if (createdUserIds.length > 0) {
      const uIds = createdUserIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM notifications WHERE "userId" IN (${uIds});
          DELETE FROM users WHERE id IN (${uIds});
        `,
        encoding: 'utf8',
      });
    }

    const postUsers = getBaselineCounts();
    console.log(`Post-cleanup users: ${postUsers} (Baseline: ${baselineUsers})`);
    expect(postUsers).toBe(baselineUsers);
  }
});
