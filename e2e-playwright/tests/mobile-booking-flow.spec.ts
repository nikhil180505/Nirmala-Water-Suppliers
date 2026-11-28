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

async function verifyNoHorizontalOverflow(page: Page, expectedWidth: number, route: string) {
  const { docWidth, winWidth } = await page.evaluate(() => ({
    docWidth: document.documentElement.scrollWidth,
    winWidth: window.innerWidth,
  }));
  expect(
    docWidth,
    `Horizontal overflow detected on ${route} at viewport ${expectedWidth}px (document: ${docWidth}px, window: ${winWidth}px)`
  ).toBeLessThanOrEqual(winWidth + 1);
}

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

const MOBILE_VIEWPORTS = [
  { width: 320, height: 568, name: '320px-iphone-se-1' },
  { width: 360, height: 800, name: '360px-android-galaxy' },
  { width: 375, height: 667, name: '375px-iphone-8' },
  { width: 390, height: 844, name: '390px-iphone-13' },
];

test.describe('Mobile Customer Booking Flow & Responsive Multi-Role Views', () => {
  for (const vp of MOBILE_VIEWPORTS) {
    test(`full booking flow, tracking, supplier & admin views at ${vp.width}px (${vp.name})`, async ({ browser }, testInfo) => {
      test.setTimeout(240_000);
      const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
      const runSeed = `${Date.now()}`.slice(-6);
      const password = 'MobileTestPass123!';

      const baselineUsers = getBaselineCounts();
      console.log(`[${vp.name}] Baseline users before test: ${baselineUsers}`);

      const createdUserIds: string[] = [];
      const createdSupplierIds: string[] = [];
      const createdTankerIds: string[] = [];
      const createdAddressIds: string[] = [];
      const createdOrderIds: string[] = [];

      try {
        // 1. Get capacity and water type
        const capsRes = await (await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`)).json();
        const capId = capsRes.data[0].id;
        const typesRes = await (await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`)).json();
        const waterTypeId = typesRes.data[0].id;

        // 2. Setup Supplier with 1 Active Tanker
        const suppPhone = phoneFor(`${runSeed}11`);
        const suppEmail = `mob.supp.${runSeed}.${vp.width}@example.test`;
        const suppReg = await (await fetch(`${apiURL}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: `Mobile Supplier ${vp.width}`, phone: suppPhone, email: suppEmail, password, role: 'SUPPLIER' }),
        })).json();
        expect(suppReg.success).toBe(true);
        createdUserIds.push(suppReg.data.user.id);
        const suppToken = suppReg.data.accessToken;

        const suppProfile = await (await fetch(`${apiURL}/api/suppliers/me`, {
          headers: { Authorization: `Bearer ${suppToken}` },
        })).json();
        const suppProfileId = suppProfile.data.id;
        createdSupplierIds.push(suppProfileId);

        execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
          input: `UPDATE supplier_profiles SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 WHERE id = '${suppProfileId}';`,
          encoding: 'utf8',
        });

        const tankerReg = await (await fetch(`${apiURL}/api/tankers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${suppToken}` },
          body: JSON.stringify({
            registrationNumber: `MB${vp.width}${runSeed.slice(-4)}`,
            capacityId: capId,
            waterTypeId: waterTypeId,
            description: `Mobile Tanker ${vp.width}px`,
          }),
        })).json();
        expect(tankerReg.success).toBe(true);
        const tankerId = tankerReg.data.id;
        createdTankerIds.push(tankerId);

        execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
          input: `UPDATE tankers SET status = 'ACTIVE' WHERE id = '${tankerId}';`,
          encoding: 'utf8',
        });

        // 3. Setup Customer with Saved Address
        const custPhone = phoneFor(`${runSeed}22`);
        const custEmail = `mob.cust.${runSeed}.${vp.width}@example.test`;
        const custReg = await (await fetch(`${apiURL}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: `Mobile Customer ${vp.width}`, phone: custPhone, email: custEmail, password, role: 'CUSTOMER' }),
        })).json();
        expect(custReg.success).toBe(true);
        createdUserIds.push(custReg.data.user.id);
        const custToken = custReg.data.accessToken;

        const addrRes = await (await fetch(`${apiURL}/api/addresses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
          body: JSON.stringify({
            label: `Mobile Home ${vp.width}`,
            formattedAddress: `Sector 5, Mobile Viewport Lane ${vp.width}px`,
            latitude: 0.006000,
            longitude: 0.005000,
            isDefault: true,
          }),
        })).json();
        expect(addrRes.success).toBe(true);
        createdAddressIds.push(addrRes.data.id);

        // 4. Launch Mobile Customer Browser Session
        console.log(`[${vp.name}] Launching customer session at ${vp.width}x${vp.height}...`);
        const custContext = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        const custPage = await custContext.newPage();

        // Customer Login
        await custPage.goto(`${baseURL}/login`);
        await custPage.getByLabel('Phone Number or Legacy Email').fill(custPhone);
        await custPage.getByLabel('Password').fill(password);
        await custPage.getByRole('button', { name: /Log In/i }).click();
        await expect.poll(() => new URL(custPage.url()).pathname, { timeout: 20_000 }).toBe('/');

        // Step 4A: Mobile Marketplace Browsing
        console.log(`[${vp.name}] Visiting marketplace on mobile...`);
        await custPage.goto(`${baseURL}/tankers`);
        await expect(custPage.getByRole('heading', { name: 'Available Tankers' })).toBeVisible({ timeout: 15_000 });
        await verifyNoHorizontalOverflow(custPage, vp.width, '/tankers');
        await saveScreenshot(custPage, testInfo, `mobile-${vp.name}-01-marketplace`);

        // Step 4B: Mobile Booking Confirmation Screen
        console.log(`[${vp.name}] Navigating to booking page for tanker ${tankerId}...`);
        await custPage.goto(`${baseURL}/book/${tankerId}`);
        await expect(custPage.getByRole('heading', { name: /Confirm Your Tanker Delivery/i })).toBeVisible({ timeout: 20_000 });
        await verifyNoHorizontalOverflow(custPage, vp.width, `/book/${tankerId}`);
        await saveScreenshot(custPage, testInfo, `mobile-${vp.name}-02-booking-confirmation-screen`);

        // Step 4C: Select Address, Enter Note & Place Order
        await expect(custPage.getByText(`Mobile Home ${vp.width}`)).toBeVisible({ timeout: 15_000 });
        await custPage.locator('label').filter({ hasText: `Mobile Home ${vp.width}` }).click();
        await custPage.getByLabel(/Special Delivery Instructions/i).fill(`Mobile booking at ${vp.width}px viewport`);
        await expect(custPage.getByRole('button', { name: /Confirm & Dispatch Tanker/i })).toBeEnabled({ timeout: 15_000 });

        console.log(`[${vp.name}] Submitting booking confirmation...`);
        await custPage.getByRole('button', { name: /Confirm & Dispatch Tanker/i }).click();

        // Step 4D: Order Tracking on Mobile
        await expect(custPage).toHaveURL(/\/orders\/[^/]+$/, { timeout: 45_000 });
        const orderIdMatch = custPage.url().match(/\/orders\/([^/]+)$/);
        expect(orderIdMatch).toBeTruthy();
        const orderId = orderIdMatch![1];
        createdOrderIds.push(orderId);
        console.log(`[${vp.name}] Order placed: ${orderId}. Verifying mobile tracking view...`);

        await expect(custPage.getByText(/Booking Placed|Order Status|Delivery Destination/i).first()).toBeVisible({ timeout: 15_000 });
        await verifyNoHorizontalOverflow(custPage, vp.width, `/orders/${orderId}`);
        await saveScreenshot(custPage, testInfo, `mobile-${vp.name}-03-customer-order-tracking`);

        // 5. Mobile Supplier View of Order
        console.log(`[${vp.name}] Launching supplier order details at mobile viewport...`);
        const suppContext = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        const suppPage = await suppContext.newPage();

        await suppPage.goto(`${baseURL}/login`);
        await suppPage.getByLabel('Phone Number or Legacy Email').fill(suppPhone);
        await suppPage.getByLabel('Password').fill(password);
        await suppPage.getByRole('button', { name: /Log In/i }).click();
        await expect.poll(() => new URL(suppPage.url()).pathname, { timeout: 20_000 }).toBe('/supplier');

        await suppPage.goto(`${baseURL}/supplier/orders/${orderId}`);
        await expect(suppPage.getByRole('heading', { name: /Order #/i })).toBeVisible({ timeout: 20_000 });
        await expect(suppPage.getByRole('button', { name: /Start Trip \(Dispatch\)|Accept Order/i })).toBeVisible({ timeout: 15_000 });
        await verifyNoHorizontalOverflow(suppPage, vp.width, `/supplier/orders/${orderId}`);
        await saveScreenshot(suppPage, testInfo, `mobile-${vp.name}-04-supplier-order-details`);

        // 6. Mobile Admin View of Platform Orders
        console.log(`[${vp.name}] Launching admin orders list at mobile viewport...`);
        const adminContext = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        const adminPage = await adminContext.newPage();

        const adminEmail = process.env.E2E_LOCAL_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || 'tempadmin@e2e.test';
        const adminPassword = process.env.E2E_LOCAL_ADMIN_PASSWORD || process.env.E2E_ADMIN_PASSWORD || 'TempAdmin!9a68c86a9edfbca5';

        await adminPage.goto(`${baseURL}/login`);
        await adminPage.getByLabel('Phone Number or Legacy Email').fill(adminEmail);
        await adminPage.getByLabel('Password').fill(adminPassword);
        await adminPage.getByRole('button', { name: /Log In/i }).click();
        await expect.poll(() => new URL(adminPage.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

        await adminPage.goto(`${baseURL}/admin/orders`);
        await expect(adminPage.getByRole('heading', { name: 'Platform Orders' })).toBeVisible({ timeout: 20_000 });
        await expect(adminPage.getByRole('status', { name: 'Loading' })).toHaveCount(0, { timeout: 30_000 });
        await verifyNoHorizontalOverflow(adminPage, vp.width, '/admin/orders');
        await saveScreenshot(adminPage, testInfo, `mobile-${vp.name}-05-admin-orders-management`);

        await custContext.close();
        await suppContext.close();
        await adminContext.close();
        console.log(`[${vp.name}] Mobile booking flow & views verified with zero overflow!`);
      } finally {
        // Provably run-scoped cleanup of tracked IDs in dependency order
        console.log(`[${vp.name}] Performing run-scoped cleanup...`);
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

        if (createdOrderIds.length > 0) {
          const oIds = createdOrderIds.map(id => `'${id}'`).join(',');
          execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
            input: `
              DELETE FROM payments WHERE "orderId" IN (${oIds});
              DELETE FROM order_status_history WHERE "orderId" IN (${oIds});
              DELETE FROM reviews WHERE "orderId" IN (${oIds});
              DELETE FROM order_live_locations WHERE "orderId" IN (${oIds});
              DELETE FROM orders WHERE id IN (${oIds});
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
        console.log(`[${vp.name}] Post-cleanup users: ${postUsers} (Baseline: ${baselineUsers})`);
        expect(postUsers).toBe(baselineUsers);
      }
    });
  }
});

