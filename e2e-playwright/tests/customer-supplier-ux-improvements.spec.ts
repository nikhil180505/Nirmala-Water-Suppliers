import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';

const apiURL = 'http://localhost:4101';
const webURL = 'http://localhost:3101';

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

function getBaselineCounts(): number {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test.describe('NWS Customer & Supplier UX Improvements Verification', () => {
  let baselineUsers = 0;
  const createdUserIds: string[] = [];

  test.beforeAll(async () => {
    baselineUsers = getBaselineCounts();
    expect(baselineUsers).toBeGreaterThan(0);
  });

  test.afterAll(async () => {
    if (createdUserIds.length > 0) {
      const uIds = createdUserIds.map((id) => `'${id}'`).join(',');
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM scheduled_occurrences WHERE "scheduleId" IN (SELECT id FROM delivery_schedules WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM delivery_schedules WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM order_status_history WHERE "orderId" IN (SELECT id FROM orders WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds})) OR "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM payments WHERE "orderId" IN (SELECT id FROM orders WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds})) OR "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM orders WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds})) OR "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM tanker_request_offers WHERE "requestId" IN (SELECT id FROM tanker_requests WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}))) OR "tankerId" IN (SELECT id FROM tankers WHERE "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds})));
          DELETE FROM tanker_requests WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM tanker_booking_groups WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM tankers WHERE "supplierId" IN (SELECT id FROM supplier_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM addresses WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${uIds}));
          DELETE FROM customer_profiles WHERE "userId" IN (${uIds});
          DELETE FROM supplier_profiles WHERE "userId" IN (${uIds});
          DELETE FROM notifications WHERE "userId" IN (${uIds});
          DELETE FROM users WHERE id IN (${uIds});
        `,
        encoding: 'utf8',
      });
    }

    const postUsers = getBaselineCounts();
    expect(postUsers).toBe(baselineUsers);
  });

  test('1. Customer address nickname and preferred capacity/water type defaults', async ({ request, page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}11`);
    const password = 'TestPassword123!';

    // Register customer
    const regRes = await request.post(`${apiURL}/api/auth/register`, {
      data: {
        name: `Cust Prefs ${seed}`,
        phone,
        password,
        role: 'CUSTOMER',
      },
    });
    expect(regRes.status()).toBe(201);
    const regJson = await regRes.json();
    createdUserIds.push(regJson.data.user.id);
    const token = regJson.data.accessToken;

    // Get capacities and water types
    const capsRes = await request.get(`${apiURL}/api/tankers/capacities`);
    const caps = (await capsRes.json()).data;
    const wtRes = await request.get(`${apiURL}/api/tankers/water-types`);
    const waterTypes = (await wtRes.json()).data;

    expect(caps.length).toBeGreaterThan(0);
    expect(waterTypes.length).toBeGreaterThan(0);

    const targetCap = caps[0];
    const targetWt = waterTypes[0];

    // Create address with nickname and preferences
    const addrRes = await request.post(`${apiURL}/api/addresses`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        label: 'Villa Sunny',
        formattedAddress: '42 Orchid Boulevard, Indore',
        landmark: 'Near Club House',
        latitude: 22.7196,
        longitude: 75.8577,
        preferredCapacityId: targetCap.id,
        preferredWaterTypeId: targetWt.id,
      },
    });
    expect(addrRes.status()).toBe(201);
    const addrJson = await addrRes.json();
    expect(addrJson.data.label).toBe('Villa Sunny');
    expect(addrJson.data.preferredCapacityId).toBe(targetCap.id);
    expect(addrJson.data.preferredWaterTypeId).toBe(targetWt.id);

    // Create a second address with NO preferences
    const addr2Res = await request.post(`${apiURL}/api/addresses`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        label: 'Office Plaza',
        formattedAddress: '55 Commerce Hub, Indore',
        latitude: 22.7196,
        longitude: 75.8577,
      },
    });
    expect(addr2Res.status()).toBe(201);

    // Verify in Web UI: Login as customer and check Request Tanker page auto-selection
    await page.goto(`${webURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await page.waitForURL(`${webURL}/orders`);

    await page.goto(`${webURL}/request-tanker`);

    // The address pill "Villa Sunny" should be rendered
    const addrPill = page.locator('button', { hasText: 'Villa Sunny' });
    await expect(addrPill).toBeVisible();

    // Confirm clicking the address pill auto-selects preferred defaults
    await addrPill.click();
    await page.click('button:has-text("Confirm this location â†’")');

    // Step 2: Tanker & Water selection should reflect preferred selections
    await expect(page.locator(`button:has-text("${targetWt.name}")`)).toHaveClass(/border-primary-500/);

    // Now navigate back to Step 1 and select the address with NO preferences
    await page.click('button:has-text("Back")');
    const addr2Pill = page.locator('button', { hasText: 'Office Plaza' });
    await expect(addr2Pill).toBeVisible();
    await addr2Pill.click();
    await page.click('button:has-text("Confirm this location â†’")');

    // Step 2: Previously inherited preferences MUST BE CLEARED
    await expect(page.locator(`button:has-text("${targetWt.name}")`)).not.toHaveClass(/border-primary-500/);
  });

  test('2. Booking flow keeps water type selection and omits removed site and vehicle access fields', async ({ page, request }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}22`);
    const password = 'TestPassword123!';

    const regRes = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust Access ${seed}`, phone, password, role: 'CUSTOMER' },
    });
    const regJson = await regRes.json();
    createdUserIds.push(regJson.data.user.id);
    const token = regJson.data.accessToken;

    const capsRes = await request.get(`${apiURL}/api/tankers/capacities`);
    const capId = (await capsRes.json()).data[0].id;
    const wtRes = await request.get(`${apiURL}/api/tankers/water-types`);
    const waterType = (await wtRes.json()).data[0];
    const wtId = waterType.id;

    // Create address for customer with default preferences
    const addrRes = await request.post(`${apiURL}/api/addresses`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        label: 'Palm Residency',
        formattedAddress: '15 Lotus Court, Indore',
        latitude: 22.7196,
        longitude: 75.8577,
        preferredCapacityId: capId,
        preferredWaterTypeId: wtId,
      },
    });
    expect(addrRes.status()).toBe(201);

    // Login and navigate to request-tanker
    await page.goto(`${webURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await page.waitForURL(`${webURL}/orders`);

    await page.goto(`${webURL}/request-tanker`);

    // Select the saved address pill to populate location
    const addrPill = page.locator('button', { hasText: 'Palm Residency' });
    await expect(addrPill).toBeVisible();
    await addrPill.click();

    // Confirm location to reach Step 2
    const confirmLocBtn = page.getByRole('button', { name: /confirm this location/i });
    await expect(confirmLocBtn).toBeEnabled();
    await confirmLocBtn.click();

    await expect(page.getByRole('button', { name: new RegExp(waterType.name, 'i') })).toBeVisible();
    const removedAccessFields = /site\s*&\s*vehicle access|water storage type|hose distance|road access|underground sump/i;
    await expect(page.locator('body')).not.toContainText(removedAccessFields);

    // Step 2: Proceed to Delivery Details
    const nextDetailsBtn = page.getByRole('button', { name: /next step/i });
    await expect(nextDetailsBtn).toBeVisible({ timeout: 15_000 });
    await expect(nextDetailsBtn).toBeEnabled({ timeout: 15_000 });
    await nextDetailsBtn.click();

    await expect(page.locator('body')).not.toContainText(removedAccessFields);
  });

  test('3. Per-tanker maintenance control on supplier dashboard with 44px touch target', async ({ page, request }) => {
    const seed = `${Date.now()}`.slice(-6);
    const suppPhone = phoneFor(`${seed}33`);
    const password = 'TestPassword123!';

    // Register supplier
    const regRes = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Maint Supplier ${seed}`, phone: suppPhone, password, role: 'SUPPLIER' },
    });
    const regData = await regRes.json();
    expect(regData.success).toBe(true);
    createdUserIds.push(regData.data.user.id);
    const token = regData.data.accessToken;

    // Approve supplier
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 22.719600, longitude = 75.857700 
        WHERE "userId" = '${regData.data.user.id}';
      `,
      encoding: 'utf8',
    });

    // Create tanker
    const capsRes = await request.get(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capId = (await capsRes.json()).data[0].id;
    const wtRes = await request.get(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const wtId = (await wtRes.json()).data[0].id;

    const tRes = await request.post(`${apiURL}/api/tankers`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        registrationNumber: `MP09${seed.slice(-4)}M`,
        capacityId: capId,
        waterTypeId: wtId,
        description: 'Test Tanker Maintenance',
      },
    });
    expect(tRes.status()).toBe(201);

    // Activate tanker
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE tankers 
        SET status = 'ACTIVE' 
        WHERE "supplierId" = (SELECT id FROM supplier_profiles WHERE "userId" = '${regData.data.user.id}');
      `,
      encoding: 'utf8',
    });

    // Login as supplier
    await page.goto(`${webURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(suppPhone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await page.waitForURL(`${webURL}/supplier`);

    // Verify My Tankers section
    await expect(page.locator('h3:has-text("My Tankers")')).toBeVisible();

    // Check toggle switch touch target dimensions (>= 44x44px container)
    const tankerSwitch = page.locator('button[role="switch"][aria-label*="maintenance"], button[role="switch"][aria-label*="Resume"]').first();
    await expect(tankerSwitch).toBeVisible();

    const switchTouchArea = tankerSwitch.locator('..');
    const box = await switchTouchArea.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    // Toggle switch to maintenance / paused
    await expect(tankerSwitch).toHaveAttribute('aria-checked', 'true');
    await tankerSwitch.click();
    await expect(tankerSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('text=Maintenance / Paused')).toBeVisible();

    // Toggle switch back to active
    await tankerSwitch.click();
    await expect(tankerSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('text=In Service').first()).toBeVisible();
  });

  test('4. Customer Calendar View and "Deliver Today Instead" dispatch', async ({ request, page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}44`);
    const password = 'TestPassword123!';

    const regRes = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust Sched ${seed}`, phone, password, role: 'CUSTOMER' },
    });
    const regJson = await regRes.json();
    createdUserIds.push(regJson.data.user.id);
    const token = regJson.data.accessToken;

    // Create address
    const addrRes = await request.post(`${apiURL}/api/addresses`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        label: 'Home Bungalow',
        formattedAddress: '78 Lake View, Indore',
        latitude: 22.7196,
        longitude: 75.8577,
      },
    });
    const addr = (await addrRes.json()).data;

    // Get active capacity and water type
    const capsRes = await request.get(`${apiURL}/api/tankers/capacities`);
    const capId = (await capsRes.json()).data[0].id;
    const wtRes = await request.get(`${apiURL}/api/tankers/water-types`);
    const wtId = (await wtRes.json()).data[0].id;

    // Verify API rejects schedule creation when scheduled deliveries are disabled for launch
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const disabledSchedRes = await request.post(`${apiURL}/api/schedules`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        addressId: addr.id,
        capacityId: capId,
        waterTypeId: wtId,
        frequency: 'EVERY_TWO_DAYS',
        startDate: tomorrow,
        deliveryTime: '09:00',
      },
    });
    expect(disabledSchedRes.status()).toBe(400);
    const disabledErr = await disabledSchedRes.json();
    expect(disabledErr.message).toContain('Scheduled delivery processing is currently disabled for launch');

    // Insert a dormant schedule directly in the database to test UI dormancy handling & Deliver Today Instead
    const schedId = `sched-dormant-${seed}`;
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        INSERT INTO delivery_schedules ("id", "customerId", "addressId", "capacityId", "waterTypeId", "frequency", "deliveryTime", "startDate", "nextRunAt", "status", "createdAt", "updatedAt")
        VALUES ('${schedId}', (SELECT id FROM customer_profiles WHERE "userId" = '${regJson.data.user.id}'), '${addr.id}', '${capId}', '${wtId}', 'EVERY_TWO_DAYS', '09:00', '${tomorrow}T09:00:00+05:30', '${tomorrow}T09:00:00+05:30', 'ACTIVE', NOW(), NOW());
      `,
      encoding: 'utf8',
    });

    // Login and view Orders page
    await page.goto(`${webURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await page.waitForURL(`${webURL}/orders`);

    await page.goto(`${webURL}/orders?tab=scheduled`);

    // Verify dormancy warning banner is visible
    await expect(page.locator('text=Scheduled Delivery Processing Paused for Launch')).toBeVisible();
    await expect(page.locator('text=Automated scheduled delivery processing is currently disabled for launch')).toBeVisible();

    // Verify subtabs: List View and Calendar View
    const calendarViewBtn = page.locator('button:has-text("Calendar View ðŸ“…")');
    await expect(calendarViewBtn).toBeVisible();

    // Click Calendar View
    await calendarViewBtn.click();

    // Calendar grid should be visible with month header and legend
    await expect(page.getByText('Dispatched', { exact: true })).toBeVisible();
    await expect(page.locator('text=Upcoming Dispatch')).toBeVisible();
    await expect(page.locator('text=Deliveries For Selected Date')).toBeVisible();

    // Switch back to List View
    await page.click('button:has-text("List View")');

    // Verify "Deliver Today Instead" action button
    const deliverTodayBtn = page.locator('button:has-text("Deliver Today Instead")');
    await expect(deliverTodayBtn).toBeVisible();

    // Click "Deliver Today Instead"
    await deliverTodayBtn.click();

    // Should redirect to the newly dispatched request tracking page
    await page.waitForURL(/\/requests\/.+/);
    await expect(page.locator('text=Tanker Request Status')).toBeVisible();
  });

  test('5. Delivery OTP lifecycle, arrival reveal, attempt throttling, and audited admin recovery without verified flag', async ({ request, page }) => {
    const seed = `${Date.now()}`.slice(-6);
    const custPhone = phoneFor(`${seed}55`);
    const suppPhone = phoneFor(`${seed}66`);
    const password = 'TestPassword123!';

    // Register Customer
    const regCust = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust OTP ${seed}`, phone: custPhone, password, role: 'CUSTOMER' },
    });
    const regCustData = await regCust.json();
    createdUserIds.push(regCustData.data.user.id);
    const custToken = regCustData.data.accessToken;

    // Register Supplier
    const regSupp = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Supp OTP ${seed}`, phone: suppPhone, password, role: 'SUPPLIER' },
    });
    const regSuppData = await regSupp.json();
    createdUserIds.push(regSuppData.data.user.id);
    const suppToken = regSuppData.data.accessToken;

    // Approve supplier
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE supplier_profiles 
        SET "verificationStatus" = 'APPROVED', "isAvailable" = true, latitude = 22.719600, longitude = 75.857700 
        WHERE "userId" = '${regSuppData.data.user.id}';
      `,
      encoding: 'utf8',
    });

    // Create address
    const addrRes = await request.post(`${apiURL}/api/addresses`, {
      headers: { Authorization: `Bearer ${custToken}` },
      data: {
        label: 'OTP Test House',
        formattedAddress: '100 MG Road, Indore',
        latitude: 22.7196,
        longitude: 75.8577,
      },
    });
    const addressId = (await addrRes.json()).data.id;

    // Capacities
    const capsRes = await request.get(`${apiURL}/api/tankers/capacities?supplierOptions=true`);
    const capId = (await capsRes.json()).data[0].id;
    const wtRes = await request.get(`${apiURL}/api/tankers/water-types?supplierOptions=true`);
    const wtId = (await wtRes.json()).data[0].id;

    // Add tanker
    const tankerRes = await request.post(`${apiURL}/api/tankers`, {
      headers: { Authorization: `Bearer ${suppToken}` },
      data: {
        registrationNumber: `MP09${seed.slice(-4)}O`,
        capacityId: capId,
        waterTypeId: wtId,
        description: 'OTP Verification Tanker',
      },
    });
    const tankerId = (await tankerRes.json()).data.id;

    // Approve tanker
    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: `
        UPDATE tankers 
        SET status = 'ACTIVE' 
        WHERE id = '${tankerId}';
      `,
      encoding: 'utf8',
    });

    // Create direct order with advisory site details
    const orderRes = await request.post(`${apiURL}/api/orders`, {
      headers: { Authorization: `Bearer ${custToken}` },
      data: {
        tankerId,
        addressId,
      },
    });
    expect(orderRes.status()).toBe(201);
    const orderId = (await orderRes.json()).data.id;

    // Customer views order in PENDING -> OTP is NOT yet generated/revealed
    const custPendingRes = await request.get(`${apiURL}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    const custPending = (await custPendingRes.json()).data;
    expect(custPending.deliveryOtp).toBeUndefined();
    expect(custPending.deliveryStorageTypeSnapshot).toBeNull();
    expect(custPending.deliveryHoseDistanceMetersSnapshot).toBeNull();
    expect(custPending.deliveryRoadAccessTypeSnapshot).toBeNull();

    // Supplier views order in PENDING -> deliveryOtp must NOT be visible, isOtpRequired is false
    const suppPendingRes = await request.get(`${apiURL}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    const suppPending = (await suppPendingRes.json()).data;
    expect(suppPending.deliveryOtp).toBeUndefined();
    expect(suppPending.isOtpRequired).toBe(false);

    // Customer logs into web UI
    await page.goto(`${webURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(custPhone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await page.waitForURL(`${webURL}/orders`);

    await page.goto(`${webURL}/orders/${orderId}`);
    // Code is not revealed during PENDING
    await expect(page.locator('text=Your Delivery Confirmation Code')).not.toBeVisible();

    // Supplier accepts and dispatches order
    const accRes = await request.post(`${apiURL}/api/orders/${orderId}/accept`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(accRes.status()).toBe(200);

    const dispRes = await request.post(`${apiURL}/api/orders/${orderId}/dispatch`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(dispRes.status()).toBe(200);

    // While DISPATCHED, customer UI shows pre-arrival security notice, code still hidden
    await page.reload();
    await expect(page.locator('text=Reveals upon arrival')).toBeVisible();
    await expect(page.locator('text=Your Delivery Confirmation Code')).not.toBeVisible();

    // Supplier arrives at destination (ARRIVED)
    const arrRes = await request.post(`${apiURL}/api/orders/${orderId}/arrived`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(arrRes.status()).toBe(200);

    // Supplier views order -> OTP must still NEVER be exposed to supplier!
    const suppArrivedRes = await request.get(`${apiURL}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    const suppArrived = (await suppArrivedRes.json()).data;
    expect(suppArrived.deliveryOtp).toBeUndefined();
    expect(suppArrived.isOtpRequired).toBe(true);

    // Customer views order -> OTP is now revealed upon arrival!
    const custArrivedRes = await request.get(`${apiURL}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    const custArrived = (await custArrivedRes.json()).data;
    expect(custArrived.deliveryOtp).toMatch(/^\d{6}$/);
    const validOtp = custArrived.deliveryOtp;

    // Customer UI now renders the OTP confirmation card
    await page.reload();
    await expect(page.locator('text=Your Delivery Confirmation Code')).toBeVisible();
    await expect(page.locator(`text=${validOtp}`)).toBeVisible();

    // Supplier starts delivering
    const sdRes = await request.post(`${apiURL}/api/orders/${orderId}/start-delivery`, {
      headers: { Authorization: `Bearer ${suppToken}` },
    });
    expect(sdRes.status()).toBe(200);

    // Supplier attempts complete with WRONG OTP -> rejected 400 with remaining attempts count
    const wrongOtpRes = await request.post(`${apiURL}/api/orders/${orderId}/complete`, {
      headers: { Authorization: `Bearer ${suppToken}` },
      data: { latitude: 22.7196, longitude: 75.8577, otp: '000000' },
    });
    expect(wrongOtpRes.status()).toBe(400);
    const wrongErr = await wrongOtpRes.json();
    expect(wrongErr.message).toContain('4 attempts remaining');

    // Customer UI updates attempt count
    await page.reload();
    await expect(page.locator('text=1 of 5 attempts used')).toBeVisible();

    // Exhaust remaining attempts (attempts 2 through 5)
    for (let i = 2; i <= 5; i++) {
      await request.post(`${apiURL}/api/orders/${orderId}/complete`, {
        headers: { Authorization: `Bearer ${suppToken}` },
        data: { latitude: 22.7196, longitude: 75.8577, otp: '000000' },
      });
    }

    // 6th attempt with valid OTP is blocked due to retry limit exceeded (409)
    const lockedRes = await request.post(`${apiURL}/api/orders/${orderId}/complete`, {
      headers: { Authorization: `Bearer ${suppToken}` },
      data: { latitude: 22.7196, longitude: 75.8577, otp: validOtp },
    });
    expect(lockedRes.status()).toBe(409);
    const lockedErr = await lockedRes.json();
    expect(lockedErr.message).toContain('Maximum delivery OTP verification attempts exceeded');

    // Admin recovery path: Admin executes audited override without customer OTP
    const adminLogin = await request.post(`${apiURL}/api/auth/login`, {
      data: { identifier: 'tempadmin@e2e.test', password: 'TempAdmin!9a68c86a9edfbca5' },
    });
    expect(adminLogin.status()).toBe(200);
    const adminToken = (await adminLogin.json()).data.accessToken;

    const adminOverrideRes = await request.post(`${apiURL}/api/admin/orders/${orderId}/complete`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        reason: 'Customer phone battery depleted; delivery verified physically at gate.',
        confirmedDelivery: true,
      },
    });
    expect(adminOverrideRes.status()).toBe(200);
    const adminOverrideData = (await adminOverrideRes.json()).data;
    expect(adminOverrideData.status).toBe('COMPLETED');
    // deliveryOtpVerifiedAt MUST NOT be set!
    expect(adminOverrideData.deliveryOtpVerifiedAt).toBeNull();

    // Customer UI displays the audited admin override outcome banner
    await page.reload();
    await expect(page.locator('text=Completed via Administrator Override')).toBeVisible();
    await expect(page.locator('text=Delivery was completed via audited administrator override (OTP bypassed). Customer OTP was not verified.')).toBeVisible();

    // Supplier UI also shows the administrator override note
    const suppPage = await page.context().newPage();
    await suppPage.goto(`${webURL}/login`);
    await suppPage.getByLabel('Phone Number or Legacy Email').fill(suppPhone);
    await suppPage.getByLabel('Password').fill(password);
    await suppPage.getByRole('button', { name: /Log In/i }).click();
    await suppPage.waitForURL(/\/supplier/);

    await suppPage.goto(`${webURL}/supplier/orders/${orderId}`);
    await expect(suppPage.locator('text=Completed via administrator override (OTP bypassed)')).toBeVisible();
    await suppPage.close();
  });
});
