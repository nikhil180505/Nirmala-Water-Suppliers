import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

async function captureScreenshot(page: any, testInfo: any, name: string) {
  const dir = testInfo.outputPath('screenshots');
  await fs.mkdir(dir, { recursive: true });
  const filename = `${String(testInfo.attachments.length + 1).padStart(2, '0')}-${name}.png`;
  const filePath = path.join(dir, filename);
  await page.screenshot({ path: filePath, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: filePath, contentType: 'image/png' });
}

test('one-tanker-per-supplier rule is strictly enforced in UI, API, and DB', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
  const apiURL = 'http://localhost:4101';
  const seed = `${Date.now()}`;
  const password = 'TestPassword123!';

  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users in database before test: ${baselineUsers}`);

  const createdUserIds: string[] = [];
  let contextA: any;
  let contextB: any;

  try {
    // 1. Register Supplier A and Supplier B
    const suppAPhone = phoneFor(`${seed}11`);
    const suppBPhone = phoneFor(`${seed}22`);
    const suppAEmail = `suppA_${seed.slice(-4)}@e2e.test`;
    const suppBEmail = `suppB_${seed.slice(-4)}@e2e.test`;

    const regARes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fleet Owner Alpha', phone: suppAPhone, email: suppAEmail, password, role: 'SUPPLIER' }),
    });
    const regAData = await regARes.json();
    expect(regAData.success).toBe(true);
    createdUserIds.push(regAData.data.user.id);
    const tokenA = regAData.data.accessToken;

    const regBRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fleet Owner Beta', phone: suppBPhone, email: suppBEmail, password, role: 'SUPPLIER' }),
    });
    const regBData = await regBRes.json();
    expect(regBData.success).toBe(true);
    createdUserIds.push(regBData.data.user.id);

    // Approve both suppliers in database
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 0.006000, longitude = 0.005000 
        WHERE "userId" IN ('${regAData.data.user.id}', '${regBData.data.user.id}');
      `,
      encoding: 'utf8',
    });

    // Get active capacity and water type
    const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capsData = await capsRes.json();
    const capId = capsData.data[0].id;

    const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const typesData = await typesRes.json();
    const waterTypeId = typesData.data[0].id;

    // 2. Open visible browser for Supplier A
    contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();

    // Log in as Supplier A
    await pageA.goto(`${baseURL}/login`);
    await pageA.getByLabel('Phone Number or Legacy Email').fill(suppAPhone);
    await pageA.getByLabel('Password').fill(password);
    await pageA.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(pageA.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

    // Supplier A navigates to tankers fleet
    await pageA.goto(`${baseURL}/supplier/tankers`);
    await expect(pageA.getByRole('link', { name: /\+ Add Tanker/i })).toBeVisible({ timeout: 15_000 });
    await captureScreenshot(pageA, testInfo, '01-supplierA-no-tanker-can-add');

    // Supplier A adds their single tanker via UI
    await pageA.getByRole('link', { name: /\+ Add Tanker/i }).click();
    await expect(pageA).toHaveURL(/\/supplier\/tankers\/new$/);
    await expect(pageA.getByRole('heading', { name: 'Register New Tanker' })).toBeVisible({ timeout: 15_000 });
    await pageA.getByLabel('Vehicle Registration Number').fill(`TN${seed.slice(-4)}A`);
    await pageA.locator('#capacity-liters').fill('6000');
    await pageA.locator('#waterType').selectOption({ index: 1 });
    await pageA.getByRole('button', { name: /Continue to Photos/i }).click();
    await expect(pageA).toHaveURL(/\/supplier\/tankers\/[^/]+\/photos$/, { timeout: 20_000 });
    await captureScreenshot(pageA, testInfo, '02-supplierA-tanker-created-photos-page');

    // Return to fleet page: "+ Add Tanker" link MUST be gone and replaced with restriction message
    await pageA.goto(`${baseURL}/supplier/tankers`);
    await expect(pageA.getByRole('link', { name: /\+ Add Tanker/i })).toHaveCount(0);
    await expect(pageA.getByText(/This driver account manages one tanker/i)).toBeVisible({ timeout: 15_000 });
    await captureScreenshot(pageA, testInfo, '03-supplierA-one-tanker-fleet-blocked');

    // Attempt direct UI navigation to /supplier/tankers/new
    await pageA.goto(`${baseURL}/supplier/tankers/new`);
    await expect(pageA.getByRole('heading', { name: 'One tanker per driver account' })).toBeVisible({ timeout: 20_000 });
    await expect(pageA.getByText(/This account already has a tanker. Each driver should register with a separate supplier account/i)).toBeVisible();
    await expect(pageA.getByLabel('Vehicle Registration Number')).toHaveCount(0);
    await captureScreenshot(pageA, testInfo, '04-supplierA-direct-add-blocked');

    // 3. Attempt API creation of second tanker for Supplier A -> MUST be rejected with HTTP 409
    const secondTankerRes = await fetch(`${apiURL}/api/tankers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        registrationNumber: `TN${seed.slice(-4)}SECOND`,
        capacityId: capId,
        waterTypeId: waterTypeId,
        description: 'Illegal second tanker attempt',
      }),
    });

    expect(secondTankerRes.status).toBe(409);
    const secondTankerErr = await secondTankerRes.json();
    expect(secondTankerErr.success).toBe(false);
    expect(secondTankerErr.message).toContain('Each driver account can register one tanker');

    // 4. Attempt direct DB insert for Supplier A -> DB unique constraint must fail
    const dbResult = execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db 2>&1`, {
      input: `
        INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "updatedAt")
        VALUES (gen_random_uuid(), (SELECT id FROM supplier_profiles WHERE "userId" = '${regAData.data.user.id}'), 'DB-ILLEGAL-2', '${capId}', '${waterTypeId}', 5000, 'ACTIVE', NOW());
      `,
      encoding: 'utf8',
    });
    expect(dbResult).toContain('tankers_supplierId_key');

    // 5. Verify Supplier B can independently register their one tanker
    contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    await pageB.goto(`${baseURL}/login`);
    await pageB.getByLabel('Phone Number or Legacy Email').fill(suppBPhone);
    await pageB.getByLabel('Password').fill(password);
    await pageB.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(pageB.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

    await pageB.goto(`${baseURL}/supplier/tankers`);
    await expect(pageB.getByRole('link', { name: /\+ Add Tanker/i })).toBeVisible({ timeout: 15_000 });
    await captureScreenshot(pageB, testInfo, '05-supplierB-can-add-their-tanker');
  } finally {
    if (contextA) await contextA.close();
    if (contextB) await contextB.close();

    console.log('Performing provably run-scoped cleanup of tracked IDs...');
    if (createdUserIds.length > 0) {
      const uIds = createdUserIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM tanker_approval_history WHERE "tankerId" IN (SELECT id FROM tankers WHERE "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM tankers WHERE "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM supplier_profiles WHERE "userId" IN (${uIds});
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
