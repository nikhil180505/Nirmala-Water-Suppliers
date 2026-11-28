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

test('browser simultaneous acceptance race: two visible browser users click accept on the exact same request', async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'RaceTestPassword123!';

  // Record baseline user count for exact cleanup assertion
  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users in database before test: ${baselineUsers}`);

  // Track exact IDs created by this test run
  const createdUserIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdTankerIds: string[] = [];
  const createdAddressIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdBookingGroupIds: string[] = [];

  // Get active capacity and water type
  const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
  const capId = (await capsRes.json()).data[0].id;
  const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
  const waterTypeId = (await typesRes.json()).data[0].id;

  try {
    // 1. Setup two distinct suppliers
    const supp1Phone = phoneFor(`${runSeed}01`);
    const supp2Phone = phoneFor(`${runSeed}02`);
    const supp1Email = `race.supp1.${runSeed}@example.test`;
    const supp2Email = `race.supp2.${runSeed}@example.test`;

    console.log('Registering Supplier 1 & Supplier 2 for browser acceptance race...');
    const [reg1Res, reg2Res] = await Promise.all([
      fetch(`${apiURL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Race Supplier 1 ${runSeed}`, phone: supp1Phone, email: supp1Email, password, role: 'SUPPLIER' }),
      }),
      fetch(`${apiURL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Race Supplier 2 ${runSeed}`, phone: supp2Phone, email: supp2Email, password, role: 'SUPPLIER' }),
      }),
    ]);

    const [reg1Data, reg2Data] = await Promise.all([reg1Res.json(), reg2Res.json()]);
    expect(reg1Data.success).toBe(true);
    expect(reg2Data.success).toBe(true);

    createdUserIds.push(reg1Data.data.user.id, reg2Data.data.user.id);
    const token1 = reg1Data.data.accessToken;
    const token2 = reg2Data.data.accessToken;

    // Fetch supplier profiles
    const [prof1, prof2] = await Promise.all([
      fetch(`${apiURL}/api/suppliers/me`, { headers: { Authorization: `Bearer ${token1}` } }).then(r => r.json()),
      fetch(`${apiURL}/api/suppliers/me`, { headers: { Authorization: `Bearer ${token2}` } }).then(r => r.json()),
    ]);

    const suppProfile1Id = prof1.data.id;
    const suppProfile2Id = prof2.data.id;
    createdSupplierIds.push(suppProfile1Id, suppProfile2Id);

    // Approve both suppliers & set service location (0.006, 0.005)
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 
        WHERE id IN ('${suppProfile1Id}', '${suppProfile2Id}');
      `,
      encoding: 'utf8',
    });

    // Register 1 tanker for each supplier
    const [tanker1Res, tanker2Res] = await Promise.all([
      fetch(`${apiURL}/api/tankers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
        body: JSON.stringify({
          registrationNumber: `RACE1${runSeed}`,
          capacityId: capId,
          waterTypeId: waterTypeId,
          description: 'Race Tanker 1',
        }),
      }),
      fetch(`${apiURL}/api/tankers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
        body: JSON.stringify({
          registrationNumber: `RACE2${runSeed}`,
          capacityId: capId,
          waterTypeId: waterTypeId,
          description: 'Race Tanker 2',
        }),
      }),
    ]);

    const [t1Data, t2Data] = await Promise.all([tanker1Res.json(), tanker2Res.json()]);
    expect(t1Data.success).toBe(true);
    expect(t2Data.success).toBe(true);

    createdTankerIds.push(t1Data.data.id, t2Data.data.id);

    // Approve both tankers
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `UPDATE tankers SET status = 'ACTIVE' WHERE id IN ('${t1Data.data.id}', '${t2Data.data.id}');`,
      encoding: 'utf8',
    });

    // 2. Open two separate browser contexts for Supplier 1 and Supplier 2 in visible Chrome
    console.log('Launching 2 browser contexts in visible Chrome...');
    const context1 = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const context2 = await browser.newContext({ viewport: { width: 1200, height: 800 } });

    const page1 = await context1.newPage();
    const page2 = await context2.newPage();

    // Log in Supplier 1 in Page 1
    await page1.bringToFront();
    await page1.goto(`${baseURL}/login`);
    await page1.getByLabel('Phone Number or Legacy Email').fill(supp1Phone);
    await page1.getByLabel('Password').fill(password);
    await page1.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(page1.url()).pathname, { timeout: 20_000 }).toBe('/supplier');

    // Log in Supplier 2 in Page 2
    await page2.bringToFront();
    await page2.goto(`${baseURL}/login`);
    await page2.getByLabel('Phone Number or Legacy Email').fill(supp2Phone);
    await page2.getByLabel('Password').fill(password);
    await page2.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(page2.url()).pathname, { timeout: 20_000 }).toBe('/supplier');

    // 3. Customer submits a new tanker request
    console.log('Customer submitting request matching both suppliers...');
    const custPhone = phoneFor(`${runSeed}99`);
    const custReg = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Race Customer ${runSeed}`, phone: custPhone, password, role: 'CUSTOMER' }),
    }).then(r => r.json());
    expect(custReg.success).toBe(true);
    createdUserIds.push(custReg.data.user.id);
    const custToken = custReg.data.accessToken;

    // Add delivery address
    const addrRes = await fetch(`${apiURL}/api/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        label: 'Race Delivery Point',
        formattedAddress: 'Sector 9, Water Concurrency Lane',
        latitude: 0.006000,
        longitude: 0.005000,
        isDefault: true,
      }),
    }).then(r => r.json());
    expect(addrRes.success).toBe(true);
    createdAddressIds.push(addrRes.data.id);

    const reqRes = await fetch(`${apiURL}/api/tanker-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        capacityId: capId,
        waterTypeId: waterTypeId,
        addressId: addrRes.data.id,
        quantity: 1,
        paymentMethod: 'COD',
        customerNote: `Simultaneous Acceptance Race ${runSeed}`,
        confirmedAvailability: true,
      }),
    }).then(r => r.json());

    expect(reqRes.success).toBe(true);
    createdBookingGroupIds.push(reqRes.data.id);
    const targetRequest = reqRes.data.requests[0];
    const requestId = targetRequest.id;
    const requestNumber = targetRequest.requestNumber;
    createdRequestIds.push(requestId);

    console.log(`Created request #${requestNumber} (ID: ${requestId}).`);
    console.log(`Verifying both supplier pages display the incoming offer for #${requestNumber}...`);

    // Verify both supplier pages display the exact same request number
    const card1 = page1.locator('div, section').filter({ hasText: `#${requestNumber}` }).first();
    const card2 = page2.locator('div, section').filter({ hasText: `#${requestNumber}` }).first();

    await expect(card1).toBeVisible({ timeout: 25_000 });
    await expect(card2).toBeVisible({ timeout: 25_000 });

    // Assert that both cards show the exact request number
    await expect(page1.getByText(`#${requestNumber}`)).toBeVisible();
    await expect(page2.getByText(`#${requestNumber}`)).toBeVisible();
    console.log(`Confirmed: Both Supplier 1 and Supplier 2 see request #${requestNumber} simultaneously!`);

    await saveScreenshot(page1, testInfo, 'race-01-supplier1-sees-incoming-offer');
    await saveScreenshot(page2, testInfo, 'race-02-supplier2-sees-incoming-offer');

    // Scope Accept buttons directly to each supplier's matching card
    const acceptBtn1 = card1.getByRole('button', { name: 'Accept', exact: true });
    const acceptBtn2 = card2.getByRole('button', { name: 'Accept', exact: true });

    await expect(acceptBtn1).toBeVisible();
    await expect(acceptBtn2).toBeVisible();

    // 4. THE SIMULTANEOUS BROWSER ACCEPTANCE RACE
    console.log(`Simultaneously clicking "Accept" on request #${requestNumber} in both visible browsers...`);
    const acceptResponses: { supplier: number; status: number }[] = [];
    page1.on('response', (res) => {
      if (res.url().includes('/accept') && res.request().method() === 'POST') {
        acceptResponses.push({ supplier: 1, status: res.status() });
      }
    });
    page2.on('response', (res) => {
      if (res.url().includes('/accept') && res.request().method() === 'POST') {
        acceptResponses.push({ supplier: 2, status: res.status() });
      }
    });

    await Promise.all([
      acceptBtn1.click(),
      acceptBtn2.click(),
    ]);

    await expect.poll(() => acceptResponses.length, { timeout: 25_000 }).toBe(2);

    console.log(`Captured Acceptance Responses: ${JSON.stringify(acceptResponses)}`);
    const statuses = acceptResponses.map(r => r.status).sort();
    expect(statuses).toEqual([200, 409]);

    const winnerEntry = acceptResponses.find(r => r.status === 200)!;
    const loserEntry = acceptResponses.find(r => r.status === 409)!;
    const isPage1Winner = winnerEntry.supplier === 1;
    const isPage2Winner = winnerEntry.supplier === 2;

    console.log(`Race Results: Supplier 1 won = ${isPage1Winner}, Supplier 2 won = ${isPage2Winner}`);
    expect(isPage1Winner !== isPage2Winner).toBe(true);

    const winningPage = isPage1Winner ? page1 : page2;
    const losingPage = isPage1Winner ? page2 : page1;
    const winnerLabel = isPage1Winner ? 'Supplier 1' : 'Supplier 2';
    const loserLabel = isPage1Winner ? 'Supplier 2' : 'Supplier 1';

    console.log(`WINNER: ${winnerLabel} -> Navigating to Order Details...`);
    console.log(`LOSER: ${loserLabel} -> Retained on /supplier with Safe Conflict Notice`);

    // Winner transitions to /supplier/orders/[id]
    await winningPage.waitForURL(/\/supplier\/orders\/[a-zA-Z0-9-]+/, { timeout: 45_000 });
    await expect(winningPage.getByRole('button', { name: /Start Trip \(Dispatch\)/i })).toBeVisible({ timeout: 25_000 });
    await saveScreenshot(winningPage, testInfo, `race-03-winner-${winnerLabel.toLowerCase().replace(' ', '')}-order-details`);

    // Loser receives safe conflict notification
    await expect(losingPage.getByText(/no longer accepting responses|already been answered/i)).toBeVisible({ timeout: 25_000 });
    await saveScreenshot(losingPage, testInfo, `race-04-loser-${loserLabel.toLowerCase().replace(' ', '')}-safe-conflict-notice`);

    await context1.close();
    await context2.close();
    console.log('Simultaneous browser acceptance race passed with exact request matching and verified results!');
  } finally {
    // Exact dependency-ordered cleanup using tracked IDs only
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

    if (createdRequestIds.length > 0) {
      const reqIds = createdRequestIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM tanker_request_supplier_decisions WHERE "requestId" IN (${reqIds});
          DELETE FROM tanker_request_offers WHERE "requestId" IN (${reqIds});
          DELETE FROM tanker_requests WHERE id IN (${reqIds});
        `,
        encoding: 'utf8',
      });
    }

    if (createdBookingGroupIds.length > 0) {
      const bgIds = createdBookingGroupIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `DELETE FROM tanker_booking_groups WHERE id IN (${bgIds});`,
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
