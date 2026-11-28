import { test, expect } from '@playwright/test';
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

async function saveScreenshot(page: any, testInfo: any, filename: string) {
  await fs.mkdir(screenshotsDir, { recursive: true });
  const targetPath = path.join(screenshotsDir, `${filename}.png`);
  await page.screenshot({ path: targetPath, fullPage: true });
  await testInfo.attach(filename, { path: targetPath, contentType: 'image/png' });
}

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test('customer order cancellation: cancel pending order with reason and verify cancelled state', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'CancelTestPassword123!';

  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users in database before test: ${baselineUsers}`);

  const createdUserIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdTankerIds: string[] = [];
  const createdAddressIds: string[] = [];
  let context: any;

  try {
    // Lookup capacity and water type
    const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capId = (await capsRes.json()).data[0].id;
    const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const waterTypeId = (await typesRes.json()).data[0].id;

    // 1. Setup a supplier with an active tanker
    const suppPhone = phoneFor(`${runSeed}71`);
    const suppEmail = `cancel.supp.${runSeed}@example.test`;
    const suppReg = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Cancel Supplier ${runSeed}`, phone: suppPhone, email: suppEmail, password, role: 'SUPPLIER' }),
    }).then(r => r.json());
    expect(suppReg.success).toBe(true);
    createdUserIds.push(suppReg.data.user.id);
    const suppToken = suppReg.data.accessToken;

    const suppProfile = await fetch(`${apiURL}/api/suppliers/me`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    }).then(r => r.json());
    const suppProfileId = suppProfile.data.id;
    createdSupplierIds.push(suppProfileId);

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 
        WHERE id = '${suppProfileId}';
      `,
      encoding: 'utf8',
    });

    const tankerRes = await fetch(`${apiURL}/api/tankers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${suppToken}` },
      body: JSON.stringify({
        registrationNumber: `MH12CNC${runSeed.slice(-4)}`,
        capacityId: capId,
        waterTypeId: waterTypeId,
        description: 'Tanker for Customer Cancellation Verification',
      }),
    }).then(r => r.json());
    expect(tankerRes.success).toBe(true);
    const tankerId = tankerRes.data.id;
    createdTankerIds.push(tankerId);

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `UPDATE tankers SET status = 'ACTIVE' WHERE id = '${tankerId}';`,
      encoding: 'utf8',
    });

    // 2. Customer registers via browser
    context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 0.006, longitude: 0.005 },
      permissions: ['geolocation'],
    });
    const page = await context.newPage();
    await page.bringToFront();

    const custPhone = phoneFor(`${runSeed}72`);
    const custEmail = `cancel.cust.${runSeed}@example.test`;
    await page.goto(`${baseURL}/register`);
    await page.getByLabel(/Full Name/i).fill(`Cancel Customer ${runSeed}`);
    await page.getByLabel(/Phone Number/i).fill(custPhone);
    await page.getByLabel(/Email Address/i).fill(custEmail);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe('/register');

    // Customer adds saved address via API
    const custLogin = await fetch(`${apiURL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: custPhone, password }),
    }).then(r => r.json());
    expect(custLogin.success).toBe(true);
    createdUserIds.push(custLogin.data.user.id);
    const custToken = custLogin.data.accessToken;

    const addrRes = await fetch(`${apiURL}/api/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        label: 'Home Villa',
        formattedAddress: '42 Orchid Lane, Water District',
        latitude: 0.006000,
        longitude: 0.005000,
        isDefault: true,
      }),
    }).then(r => r.json());
    expect(addrRes.success).toBe(true);
    createdAddressIds.push(addrRes.data.id);

    // 3. Customer navigates to book the tanker
    await page.goto(`${baseURL}/book/${tankerId}`);
    await expect(page.getByRole('heading', { name: /Confirm Your Tanker Delivery/i })).toBeVisible({ timeout: 15_000 });
    await page.locator('label').filter({ hasText: 'Home Villa' }).click();
    await saveScreenshot(page, testInfo, 'cancel-01-booking-confirmation');

    await page.getByRole('button', { name: /Confirm & Dispatch Tanker/i }).click();
    await expect(page).toHaveURL(/\/orders\/[^/]+$/, { timeout: 30_000 });
    const orderId = page.url().match(/\/orders\/([^/]+)$/)![1];
    console.log(`Created order ${orderId}. Testing cancellation...`);
    await saveScreenshot(page, testInfo, 'cancel-02-order-pending-before-cancel');

    // 4. Verify Cancel order control appears for pending order
    const cancelLink = page.getByRole('button', { name: /Cancel this order/i });
    await expect(cancelLink).toBeVisible({ timeout: 15_000 });
    await cancelLink.click();

    // Confirmation box appears
    await expect(page.getByText('Are you sure you want to cancel this order?')).toBeVisible();
    await page.getByPlaceholder(/Reason \(optional\)/i).fill('Water supply from municipal line resumed.');
    await saveScreenshot(page, testInfo, 'cancel-03-cancellation-dialog');

    // Confirm cancellation
    await page.getByRole('button', { name: /Confirm cancellation/i }).click();

    // Verify status badge shows Cancelled
    await expect(page.getByText('Cancelled').first()).toBeVisible({ timeout: 15_000 });
    await saveScreenshot(page, testInfo, 'cancel-04-order-cancelled-view');

    // 5. Verify order is listed as Cancelled in /orders list
    await page.goto(`${baseURL}/orders`);
    await expect(page.getByRole('heading', { name: /My Bookings & Orders/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('tr, article, div').filter({ hasText: 'Cancelled' }).first()).toBeVisible({ timeout: 15_000 });
    await saveScreenshot(page, testInfo, 'cancel-05-orders-list-cancelled');

    console.log('Customer order cancellation test passed successfully!');
  } finally {
    if (context) await context.close();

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
