import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const bcrypt = require('../../backend/node_modules/bcryptjs');

const apiURL = 'http://localhost:4101';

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

test.describe('Role-Based Booking Guards, Profiles & Delivery Scheduling Verification', () => {
  let baselineUsers = 0;
  const createdUserIds: string[] = [];
  const createdAddressIds: string[] = [];
  const createdScheduleIds: string[] = [];

  test.beforeAll(async () => {
    baselineUsers = getBaselineCounts();
    console.log(`Baseline users before test: ${baselineUsers}`);
  });

  test.afterAll(async () => {
    // Delete schedules
    if (createdUserIds.length > 0) {
      const uIds = createdUserIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM scheduled_occurrences WHERE "scheduleId" IN (SELECT id FROM delivery_schedules WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM delivery_schedules WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}));
        `,
        encoding: 'utf8',
      });
    }

    if (createdScheduleIds.length > 0) {
      const sIds = createdScheduleIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM scheduled_occurrences WHERE "scheduleId" IN (${sIds});
          DELETE FROM delivery_schedules WHERE id IN (${sIds});
        `,
        encoding: 'utf8',
      });
    }

    // Delete addresses
    if (createdAddressIds.length > 0) {
      const aIds = createdAddressIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `DELETE FROM addresses WHERE id IN (${aIds});`,
        encoding: 'utf8',
      });
    }

    // Delete users
    if (createdUserIds.length > 0) {
      const uIds = createdUserIds.map(id => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM customer_profiles WHERE "userId" IN (${uIds});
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
  });

  test('Supplier is blocked from booking routes and header links', async ({ page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const suppPhone = phoneFor(`${seed}31`);
    const password = 'RoleGuardPass123!';

    // Register supplier
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Supplier Guard ${seed}`,
        businessName: `Supplier Fleet ${seed}`,
        phone: suppPhone,
        password,
        role: 'SUPPLIER',
      }),
    });
    const regData = await regRes.json();
    expect(regData.success).toBe(true);
    createdUserIds.push(regData.data.user.id);

    // Login as supplier in browser
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', suppPhone);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/supplier', { timeout: 15_000 });

    // Verify "Book a Tanker" / "Book Tanker" is NOT in the header
    const bookLinks = page.locator('header a:has-text("Book")');
    await expect(bookLinks).toHaveCount(0);

    // Attempt direct navigation to /request-tanker -> should redirect to /supplier
    await page.goto('/request-tanker');
    await page.waitForURL('**/supplier', { timeout: 15_000 });
    expect(page.url()).toContain('/supplier');

    // Attempt direct navigation to /book/test-tanker-id -> should redirect to /supplier
    await page.goto('/book/tanker-abc-123');
    await page.waitForURL('**/supplier', { timeout: 15_000 });
    expect(page.url()).toContain('/supplier');
  });

  test('Admin is blocked from booking routes and header links', async ({ page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const password = 'RoleGuardPass123!';
    const adminPhone = phoneFor(`${seed}32`);
    const adminEmail = `admin.guard.${seed}@example.test`;
    const adminUserId = crypto.randomUUID();
    const adminPwHash = bcrypt.hashSync(password, 10);
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ('${adminUserId}', '${adminPhone}', '${adminEmail}', '${adminPwHash}', 'ADMIN', 'ACTIVE', NOW(), NOW());`,
      encoding: 'utf8',
    });
    createdUserIds.push(adminUserId);

    // Login as Admin
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', adminPhone);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin', { timeout: 15_000 });

    // Verify "Book a Tanker" / "Book Tanker" is NOT in the header for Admin
    const adminBookLinks = page.locator('header a:has-text("Book")');
    await expect(adminBookLinks).toHaveCount(0);

    // Attempt direct navigation to /request-tanker -> should redirect to /admin
    await page.goto('/request-tanker');
    await page.waitForURL('**/admin', { timeout: 15_000 });
    expect(page.url()).toContain('/admin');

    // Attempt direct navigation to /book/test-tanker-id -> should redirect to /admin
    await page.goto('/book/tanker-abc-123');
    await page.waitForURL('**/admin', { timeout: 15_000 });
    expect(page.url()).toContain('/admin');
  });

  test('Customer, Supplier, and Admin Profile management at /account', async ({ page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const password = 'ProfilePass123!';
    const newPassword = 'NewProfilePass123!';

    // --- 1. Customer Profile and Password Change ---
    const custPhone = phoneFor(`${seed}41`);
    const regCust = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Customer OldName ${seed}`,
        phone: custPhone,
        password,
        role: 'CUSTOMER',
      }),
    });
    const custData = await regCust.json();
    expect(custData.success).toBe(true);
    createdUserIds.push(custData.data.user.id);

    // Login as customer
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', custPhone);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 15_000 });

    // Navigate to /account
    await page.goto('/account');
    await expect(page.getByText('Customer Account', { exact: true })).toBeVisible();

    // Edit full name
    const nameInput = page.locator('#customer-name');
    await nameInput.fill(`Customer NewName ${seed}`);
    await page.click('button:has-text("Save Details")');
    await expect(page.getByText('Account details saved successfully.', { exact: true })).toBeVisible();

    // Change password
    await page.fill('#current-pw', password);
    await page.fill('#new-pw', newPassword);
    await page.fill('#confirm-pw', newPassword);
    await page.click('button:has-text("Update Password")');
    await expect(page.getByText('Password changed successfully.', { exact: true })).toBeVisible();

    // Verify login with new password works
    await page.context().clearCookies();
    await page.goto('/login');

    await page.fill('input[autocomplete="username"]', custPhone);
    await page.fill('input[type="password"]', newPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 15_000 });

    // --- 2. Supplier Profile and Password Change ---
    await page.context().clearCookies();
    const suppPhone = phoneFor(`${seed}42`);
    const regSupp = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Supplier Name ${seed}`,
        businessName: `Fleet OldName ${seed}`,
        phone: suppPhone,
        password,
        role: 'SUPPLIER',
      }),
    });
    const suppData = await regSupp.json();
    expect(suppData.success).toBe(true);
    createdUserIds.push(suppData.data.user.id);

    // Login as supplier
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', suppPhone);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/supplier', { timeout: 15_000 });

    // Navigate to /account
    await page.goto('/account');
    await expect(page.getByText('Supplier / Driver Account', { exact: true })).toBeVisible();

    // Edit business name
    await page.locator('#business-name').fill(`Fleet NewName ${seed}`);
    await page.click('button:has-text("Save Details")');
    await expect(page.getByText('Account details saved successfully.', { exact: true })).toBeVisible();

    // Change password
    await page.fill('#current-pw', password);
    await page.fill('#new-pw', newPassword);
    await page.fill('#confirm-pw', newPassword);
    await page.click('button:has-text("Update Password")');
    await expect(page.getByText('Password changed successfully.', { exact: true })).toBeVisible();

    // Verify login with new password works
    await page.context().clearCookies();
    await page.goto('/login');

    await page.fill('input[autocomplete="username"]', suppPhone);
    await page.fill('input[type="password"]', newPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/supplier', { timeout: 15_000 });

    // --- 3. Admin Profile and Password Change ---
    await page.context().clearCookies();
    const adminPhone2 = phoneFor(`${seed}43`);
    const adminEmail2 = `admin.prof.${seed}@example.test`;
    const adminUserId2 = crypto.randomUUID();
    const adminPwHash2 = bcrypt.hashSync(password, 10);
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ('${adminUserId2}', '${adminPhone2}', '${adminEmail2}', '${adminPwHash2}', 'ADMIN', 'ACTIVE', NOW(), NOW());`,
      encoding: 'utf8',
    });
    createdUserIds.push(adminUserId2);

    // Login as admin
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', adminPhone2);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin', { timeout: 15_000 });

    // Navigate to /account
    await page.goto('/account');
    await expect(page.getByText('Admin Account', { exact: true })).toBeVisible();

    // Change password
    await page.fill('#current-pw', password);
    await page.fill('#new-pw', newPassword);
    await page.fill('#confirm-pw', newPassword);
    await page.click('button:has-text("Update Password")');
    await expect(page.getByText('Password changed successfully.', { exact: true })).toBeVisible();

    // Verify login with new password works
    await page.context().clearCookies();
    await page.goto('/login');

    await page.fill('input[autocomplete="username"]', adminPhone2);
    await page.fill('input[type="password"]', newPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin', { timeout: 15_000 });
  });

  test('Customer scheduling: one-time and recurring delivery creation & listing', async ({ page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const custPhone = phoneFor(`${seed}51`);
    const password = 'SchedulePass123!';

    // Register customer
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Sched Cust ${seed}`,
        phone: custPhone,
        password,
        role: 'CUSTOMER',
      }),
    });
    const regData = await regRes.json();
    expect(regData.success).toBe(true);
    const custUserId = regData.data.user.id;
    const token = regData.data.accessToken;
    createdUserIds.push(custUserId);

    // Create address for customer
    const addrRes = await fetch(`${apiURL}/api/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        label: 'Home',
        formattedAddress: '123 Scheduling Way, Pune, Maharashtra 411001',
        latitude: 18.5204,
        longitude: 73.8567,
      }),
    });
    const addrData = await addrRes.json();
    expect(addrData.success).toBe(true);
    const addressId = addrData.data.id;
    createdAddressIds.push(addressId);

    // Get active capacity and water type
    const capsRes = await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capId = (await capsRes.json()).data[0].id;
    const typesRes = await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const waterTypeId = (await typesRes.json()).data[0].id;

    // Create recurring schedule (EVERY_TWO_DAYS) via API
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const startDateStr = tomorrow.toISOString().split('T')[0];

    const schedRes = await fetch(`${apiURL}/api/schedules`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        addressId,
        capacityId: capId,
        waterTypeId,
        frequency: 'EVERY_TWO_DAYS',
        startDate: startDateStr,
        deliveryTime: '08:30',
        customerNote: 'Deliver every 2 days please',
      }),
    });
    const schedData = await schedRes.json();
    expect(schedData.success).toBe(true);
    expect(schedData.data.schedule.frequency).toBe('EVERY_TWO_DAYS');
    expect(schedData.data.schedule.status).toBe('ACTIVE');
    const scheduleId = schedData.data.schedule.id;
    createdScheduleIds.push(scheduleId);

    // Login as customer in browser and check Orders page -> Scheduled Deliveries tab
    await page.goto('/login');
    await page.fill('input[autocomplete="username"]', custPhone);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 15_000 });

    await page.goto('/orders?tab=scheduled');
    await expect(page.locator('h1')).toContainText('My Bookings & Orders');
    await expect(page.locator('button:has-text("Scheduled Deliveries")')).toBeVisible();

    // Verify the schedule card is visible
    await expect(page.getByText('Every 2 Days', { exact: true })).toBeVisible();
    await expect(page.locator('text=08:30')).toBeVisible();
    await expect(page.locator('text=123 Scheduling Way')).toBeVisible();

    // Test Pause schedule
    await page.click('button:has-text("Pause")');
    await expect(page.getByText('PAUSED', { exact: true })).toBeVisible();

    // Test Resume schedule
    await page.click('button:has-text("Resume")');
    await expect(page.getByText('ACTIVE', { exact: true })).toBeVisible();
  });

  test('POST /api/schedules/process-due is secured against public and customer access', async () => {
    // 1. Unauthenticated request must return 401
    const unauthRes = await fetch(`${apiURL}/api/schedules/process-due`, {
      method: 'POST',
    });
    expect(unauthRes.status).toBe(401);

    // 2. Request with invalid cron secret must return 403
    const badSecretRes = await fetch(`${apiURL}/api/schedules/process-due`, {
      method: 'POST',
      headers: { 'x-cron-secret': 'invalid-secret-key-12345' },
    });
    expect(badSecretRes.status).toBe(403);

    // 3. Customer authenticated request must return 403
    const seed = `${Date.now()}`.slice(-6);
    const custPhone = phoneFor(`${seed}61`);
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Cust AuthTest ${seed}`,
        phone: custPhone,
        password: 'PassWord123!',
        role: 'CUSTOMER',
      }),
    });
    const regData = await regRes.json();
    createdUserIds.push(regData.data.user.id);
    const customerToken = regData.data.accessToken;

    const custCallRes = await fetch(`${apiURL}/api/schedules/process-due`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(custCallRes.status).toBe(403);

    // 4. Invocation with valid internal cron secret succeeds with 200
    const cronSecret = process.env.INTERNAL_CRON_SECRET || 'test-internal-cron-secret-32-chars-long';
    const cronRes = await fetch(`${apiURL}/api/schedules/process-due`, {
      method: 'POST',
      headers: { 'x-cron-secret': cronSecret },
    });
    expect(cronRes.status).toBe(200);
    const cronData = await cronRes.json();
    expect(cronData.success).toBe(true);
    expect(typeof cronData.data.processed).toBe('number');
  });

  test('Password change invalidates existing refresh token sessions', async () => {
    const seed = `${Date.now()}`.slice(-6);
    const custPhone = phoneFor(`${seed}71`);
    const oldPassword = 'OldPassword123!';
    const newPassword = 'NewPassword456!';

    // Register user and capture initial refresh token
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Token Revoke Cust ${seed}`,
        phone: custPhone,
        password: oldPassword,
        role: 'CUSTOMER',
      }),
    });
    const regData = await regRes.json();
    createdUserIds.push(regData.data.user.id);
    const initialAccessToken = regData.data.accessToken;

    // Extract httpOnly refresh token cookie from response headers
    const setCookies = (regRes.headers as any).getSetCookie ? (regRes.headers as any).getSetCookie() : [regRes.headers.get('set-cookie') || ''];
    let initialRefreshToken = '';
    for (const c of setCookies) {
      const match = c.match(/refreshToken=([^;]+)/);
      if (match) {
        initialRefreshToken = match[1];
        break;
      }
    }
    expect(initialRefreshToken).toBeTruthy();

    // Verify initial refresh token works to refresh session via cookie
    const refreshRes1 = await fetch(`${apiURL}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refreshToken=${initialRefreshToken}` },
    });
    expect(refreshRes1.status).toBe(200);

    // Change password via API
    const changePwRes = await fetch(`${apiURL}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${initialAccessToken}`,
      },
      body: JSON.stringify({
        currentPassword: oldPassword,
        newPassword: newPassword,
      }),
    });
    expect(changePwRes.status).toBe(200);

    // Attempting to refresh with the pre-change refresh token MUST now fail with 401
    const refreshRes2 = await fetch(`${apiURL}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refreshToken=${initialRefreshToken}` },
    });
    expect(refreshRes2.status).toBe(401);
  });

  test('Profile photo upload validation rejects non-image files and validates image signature', async () => {
    const seed = `${Date.now()}`.slice(-6);
    const custPhone = phoneFor(`${seed}81`);
    const password = 'AvatarTestPass1!';

    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Avatar Cust ${seed}`,
        phone: custPhone,
        password,
        role: 'CUSTOMER',
      }),
    });
    const regData = await regRes.json();
    createdUserIds.push(regData.data.user.id);
    const token = regData.data.accessToken;

    // 1. Unauthenticated request must return 401
    const unauthRes = await fetch(`${apiURL}/api/auth/avatar`, { method: 'POST' });
    expect(unauthRes.status).toBe(401);

    // 2. Upload without file must return 400
    const noFileForm = new FormData();
    const noFileRes = await fetch(`${apiURL}/api/auth/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: noFileForm,
    });
    expect(noFileRes.status).toBe(400);

    // 3. Upload with text/spoofed image content must be rejected with 400
    const badForm = new FormData();
    const fakeBlob = new Blob(['not an image content'], { type: 'image/jpeg' });
    badForm.append('avatar', fakeBlob, 'fake.jpg');
    const badRes = await fetch(`${apiURL}/api/auth/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: badForm,
    });
    expect(badRes.status).toBe(400);
    const badBody = await badRes.json();
    expect(badBody.message).toContain('supported image type');

    // 4. Upload with valid image header (JPEG signature 0xFF 0xD8 0xFF)
    // Passes Multer & magic-byte validation and reaches image service (503 if Cloudinary unconfigured)
    const validForm = new FormData();
    const validJpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    const validBlob = new Blob([validJpegBytes], { type: 'image/jpeg' });
    validForm.append('avatar', validBlob, 'test.jpg');
    const validRes = await fetch(`${apiURL}/api/auth/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: validForm,
    });
    // Must be either 200 (if Cloudinary credentials configured) or 503 (assertConfigured) — never 400 validation error
    expect([200, 503]).toContain(validRes.status);
  });
});


