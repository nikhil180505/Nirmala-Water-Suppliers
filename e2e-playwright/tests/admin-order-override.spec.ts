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
  console.log(`Saved screenshot: ${filename}.png`);
}

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test('admin order management: admin completes an order when supplier fails to do so', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'AdminOverridePass123!';

  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users in database before test: ${baselineUsers}`);

  const createdUserIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdTankerIds: string[] = [];
  const createdAddressIds: string[] = [];

  let adminContext: any;

  try {
    // Get active capacity and water type
    const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capId = (await capsRes.json()).data[0].id;
    const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const waterTypeId = (await typesRes.json()).data[0].id;

    // 1. Setup supplier with active tanker
    const suppPhone = phoneFor(`${runSeed}55`);
    const suppEmail = `admin.supp.${runSeed}@example.test`;
    const suppReg = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Override Supplier ${runSeed}`, phone: suppPhone, email: suppEmail, password, role: 'SUPPLIER' }),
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
        registrationNumber: `MH12OVR${runSeed.slice(-4)}`,
        capacityId: capId,
        waterTypeId: waterTypeId,
        description: 'Tanker for Admin Override Flow',
      }),
    }).then(r => r.json());
    expect(tankerRes.success).toBe(true);
    const tankerId = tankerRes.data.id;
    createdTankerIds.push(tankerId);

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `UPDATE tankers SET status = 'ACTIVE' WHERE id = '${tankerId}';`,
      encoding: 'utf8',
    });

    // 2. Customer places order
    const custPhone = phoneFor(`${runSeed}66`);
    const custReg = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Override Customer ${runSeed}`, phone: custPhone, password, role: 'CUSTOMER' }),
    }).then(r => r.json());
    expect(custReg.success).toBe(true);
    createdUserIds.push(custReg.data.user.id);
    const custToken = custReg.data.accessToken;

    const addrRes = await fetch(`${apiURL}/api/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        label: 'Delivery Point',
        formattedAddress: '42 Sector 10 Admin Lane',
        latitude: 0.006000,
        longitude: 0.005000,
        isDefault: true,
      }),
    }).then(r => r.json());
    expect(addrRes.success).toBe(true);
    createdAddressIds.push(addrRes.data.id);

    const orderRes = await fetch(`${apiURL}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        tankerId,
        addressId: addrRes.data.id,
        paymentMethod: 'COD',
        customerNote: 'Admin override test order',
      }),
    }).then(r => r.json());
    expect(orderRes.success).toBe(true);
    const orderId = orderRes.data.id;
    const orderNumber = orderRes.data.orderNumber;
    console.log(`Created Order #${orderNumber} (${orderId})`);

    // 3. Supplier accepts order and starts trip (DISPATCHED)
    const acceptRes = await fetch(`${apiURL}/api/orders/${orderId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(acceptRes.status).toBe(200);

    const dispatchRes = await fetch(`${apiURL}/api/orders/${orderId}/dispatch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(dispatchRes.status).toBe(200);

    // Supplier fails / forgets to mark delivered; order is stuck in DISPATCHED
    console.log(`Order #${orderNumber} is now in DISPATCHED state. Admin will override in UI.`);

    // 4. Admin opens /admin/orders in visible Chrome
    adminContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const adminPage = await adminContext.newPage();
    await adminPage.bringToFront();

    // Setup dialog handlers for confirm and prompt
    let confirmDialogHandled = false;
    let promptDialogHandled = false;
    adminPage.on('dialog', async (dialog) => {
      console.log(`Admin dialog appeared: ${dialog.type()} -> "${dialog.message()}"`);
      if (dialog.type() === 'confirm') {
        confirmDialogHandled = true;
        await dialog.accept();
      } else if (dialog.type() === 'prompt') {
        promptDialogHandled = true;
        await dialog.accept('Driver phone battery died — verified with customer at destination.');
      }
    });

    const adminEmail = process.env.E2E_LOCAL_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || 'tempadmin@e2e.test';
    const adminPassword = process.env.E2E_LOCAL_ADMIN_PASSWORD || process.env.E2E_ADMIN_PASSWORD || 'TempAdmin!9a68c86a9edfbca5';

    await adminPage.goto(`${baseURL}/login`);
    await adminPage.getByLabel('Phone Number or Legacy Email').fill(adminEmail);
    await adminPage.getByLabel('Password').fill(adminPassword);
    await adminPage.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(adminPage.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

    await adminPage.goto(`${baseURL}/admin/orders`);
    await expect(adminPage.getByRole('heading', { name: 'Platform Orders' })).toBeVisible({ timeout: 15_000 });
    await expect(adminPage.getByRole('status', { name: 'Loading' })).toHaveCount(0, { timeout: 30_000 });
    const pageWidths = await adminPage.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(pageWidths.document).toBeLessThanOrEqual(pageWidths.viewport + 1);

    // Locate the mobile order card so the actions remain readable and usable.
    const orderCard = adminPage.locator('article').filter({ hasText: orderNumber });
    await expect(orderCard).toBeVisible({ timeout: 15_000 });
    await saveScreenshot(adminPage, testInfo, 'admin-mobile-01-order-dispatched-card');

    // Verify "Mark as Delivered" button exists on this row
    const markDeliveredBtn = orderCard.getByRole('button', { name: /Mark (as )?Delivered/i });
    await expect(markDeliveredBtn).toBeVisible({ timeout: 10_000 });

    // Admin clicks "Mark as Delivered"
    console.log(`Admin clicking "Mark as Delivered" for order ${orderNumber}...`);
    await markDeliveredBtn.click();

    // Verify status updates to "COMPLETED"
    await expect(orderCard.getByText('Completed')).toBeVisible({ timeout: 20_000 });
    await expect(orderCard.getByRole('button', { name: /Mark (as )?Delivered/i })).toHaveCount(0);
    await saveScreenshot(adminPage, testInfo, 'admin-mobile-02-order-completed-card');

    expect(confirmDialogHandled).toBe(true);
    expect(promptDialogHandled).toBe(true);

    // 5. Verify backend order status via API
    const finalOrderRes = await fetch(`${apiURL}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${custToken}` },
    }).then(r => r.json());

    expect(finalOrderRes.data.status).toBe('COMPLETED');
    console.log(`Admin override successfully completed order #${orderNumber}!`);
  } finally {
    if (adminContext) await adminContext.close();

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
