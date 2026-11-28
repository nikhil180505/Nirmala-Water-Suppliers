import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';

function phoneFor(seed: string) {
  const digits = seed.replace(/\D/g, '').slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

test.describe('Scheduled Deliveries Disabled For Launch Verification', () => {
  const webURL = process.env.WEB_URL || 'http://localhost:3101';
  const apiURL = process.env.API_URL || 'http://localhost:4101';

  test('1. Homepage does not advertise scheduled recurring deliveries as available', async ({ page }) => {
    await page.goto(`${webURL}/`);

    // Verify page content does not advertise scheduled recurring supply
    await expect(page.locator('text=On request & scheduled recurring supply')).not.toBeVisible();
    await expect(page.locator('text=On-demand custom bulk supply')).toBeVisible();
  });

  test('2. Booking wizard disables schedule selection and guides customer to on-demand booking', async ({ page, request }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}77`);
    const password = 'TestPassword123!';

    const reg = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust Wizard ${seed}`, phone, password, role: 'CUSTOMER' },
    });
    const regData = await reg.json();
    const userId = regData.data.user.id;
    const token = regData.data.accessToken;

    try {
      // Get capacities
      const caps = (await (await request.get(`${apiURL}/api/tankers/capacities`)).json()).data[0].id;
      const wts = (await (await request.get(`${apiURL}/api/tankers/water-types`)).json()).data[0].id;

      // Create address with default preferences so Step 2 is pre-selected
      const addrRes = await request.post(`${apiURL}/api/addresses`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          label: 'Test House',
          formattedAddress: '12 Pioneer Marg, Indore',
          latitude: 22.7196,
          longitude: 75.8577,
          preferredCapacityId: caps,
          preferredWaterTypeId: wts,
        },
      });
      expect(addrRes.status()).toBe(201);

      // Login
      await page.goto(`${webURL}/login`);
      await page.getByLabel('Phone Number or Legacy Email').fill(phone);
      await page.getByLabel('Password').fill(password);
      await page.getByRole('button', { name: /Log In/i }).click();
      await page.waitForURL(`${webURL}/orders`);

      // Go to request-tanker
      await page.goto(`${webURL}/request-tanker`);

      // Select address and proceed to Step 3
      const addrPill = page.locator('button', { hasText: 'Test House' });
      await expect(addrPill).toBeVisible();
      await addrPill.click();

      const confirmLocBtn = page.locator('button:has-text("Confirm this location →")');
      await expect(confirmLocBtn).toBeEnabled();
      await confirmLocBtn.click();

      const nextDetailsBtn = page.locator('button:has-text("Next Step →")');
      await expect(nextDetailsBtn).toBeVisible({ timeout: 15_000 });
      await expect(nextDetailsBtn).toBeEnabled({ timeout: 15_000 });
      await nextDetailsBtn.click();

      // Step 3 is reached
      await expect(page.locator('text=Delivery Details & Instructions')).toBeVisible();

      // Instant dispatch is checked by default
      const instantRadio = page.locator('input[name="timingMode"][type="radio"]').first();
      await expect(instantRadio).toBeChecked();

      // Schedule delivery option is disabled and displays Paused badge
      await expect(page.locator('text=📅 Schedule Delivery')).toBeVisible();
      await expect(page.locator('text=Paused')).toBeVisible();
      await expect(page.locator('text=Disabled for launch (on-demand active)')).toBeVisible();

      // Schedule frequency inputs must not be rendered
      await expect(page.locator('text=Schedule Frequency')).not.toBeVisible();
      await expect(page.locator('text=Starting Date')).not.toBeVisible();
    } finally {
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM addresses WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" = '${userId}');
          DELETE FROM customer_profiles WHERE "userId" = '${userId}';
          DELETE FROM users WHERE id = '${userId}';
        `,
        encoding: 'utf8',
      });
    }
  });

  test('3. Orders page renders launch dormancy banner and disables schedule creation CTA', async ({ page, request }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}88`);
    const password = 'TestPassword123!';

    const reg = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust Dormant ${seed}`, phone, password, role: 'CUSTOMER' },
    });
    const regData = await reg.json();
    const userId = regData.data.user.id;

    try {
      // Login
      await page.goto(`${webURL}/login`);
      await page.getByLabel('Phone Number or Legacy Email').fill(phone);
      await page.getByLabel('Password').fill(password);
      await page.getByRole('button', { name: /Log In/i }).click();
      await page.waitForURL(`${webURL}/orders`);

      // Go to scheduled tab
      await page.goto(`${webURL}/orders?tab=scheduled`);

      // Verify dormancy notice banner
      await expect(page.locator('text=Scheduled Delivery Processing Paused for Launch')).toBeVisible();
      await expect(page.locator('text=Automated scheduled delivery processing is currently disabled for launch')).toBeVisible();

      // Verify "+ New Schedule" is replaced with on-demand booking CTA
      await expect(page.locator('text=+ New Schedule')).not.toBeVisible();
      await expect(page.locator('text=+ Book On-Demand Tanker')).toBeVisible();

      // Empty state displays paused message
      await expect(page.locator('text=Scheduled Deliveries Paused')).toBeVisible();
      await expect(page.locator('text=Book an On-Demand Tanker Now')).toBeVisible();
    } finally {
      // Clean up
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM customer_profiles WHERE "userId" = '${userId}';
          DELETE FROM users WHERE id = '${userId}';
        `,
        encoding: 'utf8',
      });
    }
  });

  test('4. API rejects POST /api/schedules when scheduled delivery processing is disabled', async ({ request }) => {
    const seed = `${Date.now()}`.slice(-6);
    const phone = phoneFor(`${seed}99`);
    const password = 'TestPassword123!';

    const reg = await request.post(`${apiURL}/api/auth/register`, {
      data: { name: `Cust ApiCheck ${seed}`, phone, password, role: 'CUSTOMER' },
    });
    const regData = await reg.json();
    const userId = regData.data.user.id;
    const token = regData.data.accessToken;

    try {
      // Create address
      const addrRes = await request.post(`${apiURL}/api/addresses`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          label: 'Test Addr',
          formattedAddress: '42 MG Road, Indore',
          latitude: 22.7196,
          longitude: 75.8577,
        },
      });
      const addr = (await addrRes.json()).data;

      // Get capacities
      const caps = (await (await request.get(`${apiURL}/api/tankers/capacities`)).json()).data[0].id;
      const wts = (await (await request.get(`${apiURL}/api/tankers/water-types`)).json()).data[0].id;

      // Attempt schedule creation
      const res = await request.post(`${apiURL}/api/schedules`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          addressId: addr.id,
          capacityId: caps,
          waterTypeId: wts,
          frequency: 'DAILY',
          startDate: '2026-10-25',
          deliveryTime: '10:00',
        },
      });

      expect(res.status()).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.message).toContain('Scheduled delivery processing is currently disabled for launch');
    } finally {
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM addresses WHERE "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" = '${userId}');
          DELETE FROM customer_profiles WHERE "userId" = '${userId}';
          DELETE FROM users WHERE id = '${userId}';
        `,
        encoding: 'utf8',
      });
    }
  });
});
