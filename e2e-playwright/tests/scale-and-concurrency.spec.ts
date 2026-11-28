import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

const apiURL = 'http://localhost:4101';

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

async function captureScreenshot(page: any, testInfo: any, name: string) {
  const dir = testInfo.outputPath('screenshots');
  await fs.mkdir(dir, { recursive: true });
  const filename = `${String(testInfo.attachments.length + 1).padStart(2, '0')}-${name}.png`;
  const filePath = path.join(dir, filename);
  await page.screenshot({ path: filePath, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: filePath, contentType: 'image/png' });
}

test('scale dataset (20 suppliers, 10 tankers), simultaneous acceptance concurrency, and rejection queue rules', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'TestPassword123!';

  // Lookup capacity and water type
  const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
  const capId = (await capsRes.json()).data[0].id;
  const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
  const waterTypeId = (await typesRes.json()).data[0].id;

  // --------------------------------------------------------------------------
  // 1. Create Scale Dataset: 20 Suppliers (10 with 1 tanker, 10 with 0 tankers)
  // --------------------------------------------------------------------------
  console.log('Generating 20 suppliers...');
  const suppliers: { id: string; userId: string; phone: string; token: string; tankerId?: string }[] = [];

  for (let i = 1; i <= 20; i++) {
    const phone = phoneFor(`${runSeed}${i.toString().padStart(2, '0')}`);
    const email = `scale.supp.${runSeed}.${i}@example.test`;
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Scale Supplier ${i} (${runSeed})`, phone, email, password, role: 'SUPPLIER' }),
    });
    const regData = await regRes.json();
    if (!regData.success) throw new Error(`Supplier ${i} reg failed: ${JSON.stringify(regData)}`);

    // Fetch supplier profile id
    const profileRes = await fetch(`${apiURL}/api/suppliers/me`, {
      headers: { Authorization: `Bearer ${regData.data.accessToken}` },
    });
    const profileData = await profileRes.json();

    suppliers.push({
      id: profileData.data.id,
      userId: regData.data.user.id,
      phone,
      token: regData.data.accessToken,
    });
  }

  // Bulk approve all 20 suppliers and set service location
  const supplierIdsList = suppliers.map(s => `'${s.id}'`).join(',');
  execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
    input: `
      UPDATE supplier_profiles 
      SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 
      WHERE id IN (${supplierIdsList});
    `,
    encoding: 'utf8',
  });

  // Assign exactly 1 tanker to the first 10 suppliers; remaining 10 suppliers have NO tankers
  console.log('Registering 10 tankers for first 10 suppliers...');
  for (let i = 0; i < 10; i++) {
    const s = suppliers[i];
    const regNum = `SCALE${runSeed}${i.toString().padStart(2, '0')}`;
    const tRes = await fetch(`${apiURL}/api/tankers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
      body: JSON.stringify({
        registrationNumber: regNum,
        capacityId: capId,
        waterTypeId: waterTypeId,
        description: `Scale tanker ${i + 1}`,
      }),
    });
    const tData = await tRes.json();
    if (!tData.success) throw new Error(`Tanker ${i} creation failed: ${JSON.stringify(tData)}`);
    s.tankerId = tData.data.id;
  }

  // Admin approves the 10 new tankers
  const tankerIdsList = suppliers.slice(0, 10).map(s => `'${s.tankerId}'`).join(',');
  execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
    input: `UPDATE tankers SET status = 'ACTIVE' WHERE id IN (${tankerIdsList});`,
    encoding: 'utf8',
  });

  // DB Verification of the 20-supplier / 10-tanker constraint
  const verifyCounts = execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t`, {
    input: `
      SELECT 
        (SELECT count(*) FROM supplier_profiles WHERE id IN (${supplierIdsList})) AS total_suppliers,
        (SELECT count(DISTINCT "supplierId") FROM tankers WHERE "supplierId" IN (${supplierIdsList})) AS suppliers_with_tankers,
        (SELECT count(*) FROM tankers WHERE "supplierId" IN (${supplierIdsList})) AS total_tankers;
    `,
    encoding: 'utf8',
  }).trim().split('|').map(s => parseInt(s.trim(), 10));

  expect(verifyCounts[0]).toBe(20); // exactly 20 suppliers
  expect(verifyCounts[1]).toBe(10); // exactly 10 distinct suppliers have tankers
  expect(verifyCounts[2]).toBe(10); // exactly 10 tankers total (1 tanker per supplier)

  // --------------------------------------------------------------------------
  // 2. Marketplace UI Verification under Scale (Visible Chrome)
  // --------------------------------------------------------------------------
  const custPhone = phoneFor(`${runSeed}99`);
  const custReg = await fetch(`${apiURL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `Scale Customer ${runSeed}`, phone: custPhone, password, role: 'CUSTOMER' }),
  });
  const custToken = (await custReg.json()).data.accessToken;

  // Add saved delivery address
  const addrRes = await fetch(`${apiURL}/api/addresses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      label: 'Scale HQ',
      formattedAddress: 'Suite 100, Scale Expressway, Central District',
      latitude: 0.006000,
      longitude: 0.005000,
      isDefault: true,
    }),
  });
  const addrData = await addrRes.json();
  if (!addrData.success) throw new Error(`Address creation failed: ${JSON.stringify(addrData)}`);
  const addrId = addrData.data.id;

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.bringToFront();

  // Log in as customer and browse marketplace
  await page.goto(`${baseURL}/login`);
  await page.getByLabel('Phone Number or Legacy Email').fill(custPhone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /Log In/i }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

  await page.goto(`${baseURL}/tankers`);
  await expect(page.getByRole('heading', { name: 'Available Tankers' })).toBeVisible({ timeout: 15_000 });
  await captureScreenshot(page, testInfo, '01-marketplace-scale-10-tankers');

  // Verify tankers are listed and cards render
  const tankerCards = page.locator('article, .rounded-2xl.border');
  await expect.poll(async () => await tankerCards.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(10);

  // --------------------------------------------------------------------------
  // 3. Simultaneous Acceptance Concurrency Test
  // --------------------------------------------------------------------------
  console.log('Testing simultaneous acceptance of single request by 2 suppliers...');
  // Customer creates a request
  const reqRes = await fetch(`${apiURL}/api/tanker-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      capacityId: capId,
      waterTypeId: waterTypeId,
      addressId: addrId,
      quantity: 1,
      paymentMethod: 'COD',
      customerNote: `Concurrency Test ${runSeed}`,
      confirmedAvailability: true,
    }),
  });
  const reqData = await reqRes.json();
  expect(reqData.success).toBe(true);

  // Supplier 1 and Supplier 2 poll for incoming offers
  const pollOffers1 = await fetch(`${apiURL}/api/tanker-requests/incoming`, {
    headers: { Authorization: `Bearer ${suppliers[0].token}` },
  });
  const offers1 = await pollOffers1.json();

  const pollOffers2 = await fetch(`${apiURL}/api/tanker-requests/incoming`, {
    headers: { Authorization: `Bearer ${suppliers[1].token}` },
  });
  const offers2 = await pollOffers2.json();

  expect(offers1.data.length).toBeGreaterThan(0);
  expect(offers2.data.length).toBeGreaterThan(0);

  const offer1 = offers1.data[0];
  const offer2 = offers2.data[0];
  expect(offer1.requestId).toBe(offer2.requestId); // Both offered the SAME request

  const offer1Id = offer1.id || offer1.offerId;
  const offer2Id = offer2.id || offer2.offerId;

  // Send simultaneous accept requests from both suppliers
  const [res1, res2] = await Promise.all([
    fetch(`${apiURL}/api/tanker-requests/offers/${offer1Id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${suppliers[0].token}` },
    }),
    fetch(`${apiURL}/api/tanker-requests/offers/${offer2Id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${suppliers[1].token}` },
    }),
  ]);

  const statuses = [res1.status, res2.status].sort();
  console.log('Simultaneous acceptance HTTP statuses:', statuses);

  // EXACTLY ONE must win (HTTP 200) and the other must be rejected (HTTP 409 Conflict)
  expect(statuses).toEqual([200, 409]);

  const winningRes = res1.status === 200 ? res1 : res2;
  const losingRes = res1.status === 409 ? res1 : res2;

  const winData = await winningRes.json();
  const loseData = await losingRes.json();

  expect(winData.success).toBe(true);
  expect(loseData.success).toBe(false);
  expect(loseData.message).toMatch(/no longer accepting responses|already been answered/i);

  // --------------------------------------------------------------------------
  // 4. Rejection and Independent Follow-up Request Flow
  // --------------------------------------------------------------------------
  console.log('Testing rejection and subsequent acceptance queue rules...');
  // Customer creates Request 2
  const req2Res = await fetch(`${apiURL}/api/tanker-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      capacityId: capId,
      waterTypeId: waterTypeId,
      addressId: addrId,
      quantity: 1,
      paymentMethod: 'COD',
      customerNote: `Queue Follow-up 1 ${runSeed}`,
      confirmedAvailability: true,
    }),
  });
  const req2Data = await req2Res.json();
  expect(req2Data.success).toBe(true);

  // Supplier 3 receives Request 2
  const supp3Offers = await (await fetch(`${apiURL}/api/tanker-requests/incoming`, {
    headers: { Authorization: `Bearer ${suppliers[2].token}` },
  })).json();
  expect(supp3Offers.data.length).toBeGreaterThan(0);
  const offerToReject = supp3Offers.data[0];
  const offerToRejectId = offerToReject.id || offerToReject.offerId;

  // Supplier 3 rejects Request 2
  const rejectRes = await fetch(`${apiURL}/api/tanker-requests/offers/${offerToRejectId}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppliers[2].token}` },
  });
  expect(rejectRes.status).toBe(200);

  // Supplier 4 accepts Request 2 (Supplier 4 is now busy with Request 2)
  const supp4Offers = await (await fetch(`${apiURL}/api/tanker-requests/incoming`, {
    headers: { Authorization: `Bearer ${suppliers[3].token}` },
  })).json();
  expect(supp4Offers.data.length).toBeGreaterThan(0);
  const supp4OfferId = supp4Offers.data[0].id || supp4Offers.data[0].offerId;
  const supp4Accept = await fetch(`${apiURL}/api/tanker-requests/offers/${supp4OfferId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppliers[3].token}` },
  });
  expect(supp4Accept.status).toBe(200);

  // Customer creates Request 3
  const req3Res = await fetch(`${apiURL}/api/tanker-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      capacityId: capId,
      waterTypeId: waterTypeId,
      addressId: addrId,
      quantity: 1,
      paymentMethod: 'COD',
      customerNote: `Queue Follow-up 2 ${runSeed}`,
      confirmedAvailability: true,
    }),
  });
  const req3Data = await req3Res.json();
  expect(req3Data.success).toBe(true);

  // Verify Supplier 3 (who rejected Request 2) can now accept Request 3 while Supplier 4 is handling Request 2!
  const supp3NextOffers = await (await fetch(`${apiURL}/api/tanker-requests/incoming`, {
    headers: { Authorization: `Bearer ${suppliers[2].token}` },
  })).json();
  expect(supp3NextOffers.data.length).toBeGreaterThan(0);
  expect(supp3NextOffers.data[0].requestId).not.toBe(offerToReject.requestId);

  const supp3NextOfferId = supp3NextOffers.data[0].id || supp3NextOffers.data[0].offerId;
  const supp3Accept = await fetch(`${apiURL}/api/tanker-requests/offers/${supp3NextOfferId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppliers[2].token}` },
  });
  expect(supp3Accept.status).toBe(200);

  // Navigate Supplier 3 dashboard in visible Chrome
  const supp3Context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const supp3Page = await supp3Context.newPage();
  await supp3Page.bringToFront();
  await supp3Page.goto(`${baseURL}/login`);
  await supp3Page.getByLabel('Phone Number or Legacy Email').fill(suppliers[2].phone);
  await supp3Page.getByLabel('Password').fill(password);
  await supp3Page.getByRole('button', { name: /Log In/i }).click();
  await expect.poll(() => new URL(supp3Page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

  await supp3Page.goto(`${baseURL}/supplier/orders`);
  await expect(supp3Page.getByRole('heading', { name: /Orders|Bookings/i })).toBeVisible({ timeout: 15_000 });
  await captureScreenshot(supp3Page, testInfo, '02-supplier3-accepted-after-rejection');

  await context.close();
  await supp3Context.close();
  console.log('Scale, concurrency, and queue verification completed successfully!');
});
