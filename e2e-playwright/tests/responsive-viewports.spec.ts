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

const VIEWPORTS = [
  { width: 320, height: 568, name: '320px-iphone-se-1' },
  { width: 360, height: 800, name: '360px-android-galaxy' },
  { width: 375, height: 667, name: '375px-iphone-8' },
  { width: 390, height: 844, name: '390px-iphone-13' },
  { width: 768, height: 1024, name: '768px-ipad-tablet' },
];

test.describe('Responsive and Mobile Viewports Verification', () => {
  let custPhone = '';
  const custPassword = 'TestPassword123!';
  let createdUserId: string | null = null;
  let baselineUsers = 0;

  test.beforeAll(async () => {
    baselineUsers = getBaselineCounts();
    console.log(`Baseline users before responsive suite: ${baselineUsers}`);

    const seed = `${Date.now()}`.slice(-6);
    custPhone = phoneFor(`${seed}88`);
    const regRes = await fetch(`${apiURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Responsive Cust ${seed}`,
        phone: custPhone,
        password: custPassword,
        role: 'CUSTOMER',
      }),
    });
    const regData = await regRes.json();
    createdUserId = regData.data?.user?.id;
  });

  test.afterAll(async () => {
    if (createdUserId) {
      console.log(`Performing run-scoped cleanup for responsive user ${createdUserId}...`);
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM customer_profiles WHERE "userId" = '${createdUserId}';
          DELETE FROM notifications WHERE "userId" = '${createdUserId}';
          DELETE FROM users WHERE id = '${createdUserId}';
        `,
        encoding: 'utf8',
      });
    }

    const postUsers = getBaselineCounts();
    console.log(`Post-cleanup users: ${postUsers} (Baseline: ${baselineUsers})`);
    expect(postUsers).toBe(baselineUsers);
  });

  for (const vp of VIEWPORTS) {
    test(`responsive layout checks at ${vp.width}px (${vp.name})`, async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      const baseURL = testInfo.project.use.baseURL || 'http://localhost:3101';
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Public Homepage
      await page.goto(baseURL);
      await expect(page.getByRole('link', { name: 'Nirmala Water Supplier home' })).toBeVisible();
      await verifyNoHorizontalOverflow(page, vp.width, '/');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-homepage`);

      // 2. Login Page
      await page.goto(`${baseURL}/login`);
      await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
      await expect(page.getByLabel('Phone Number or Legacy Email')).toBeVisible();
      await verifyNoHorizontalOverflow(page, vp.width, '/login');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-login`);

      // 3. Register Page
      await page.goto(`${baseURL}/register`);
      await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
      await expect(page.getByLabel('Phone Number')).toBeVisible();
      await verifyNoHorizontalOverflow(page, vp.width, '/register');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-register`);

      // 4. Marketplace Tankers
      await page.goto(`${baseURL}/tankers`);
      await expect(page.getByRole('heading', { name: 'Available Tankers' })).toBeVisible();
      await verifyNoHorizontalOverflow(page, vp.width, '/tankers');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-marketplace`);

      // 5. Customer Login for Protected Routes
      await page.goto(`${baseURL}/login`);
      await page.getByLabel('Phone Number or Legacy Email').fill(custPhone);
      await page.getByLabel('Password').fill(custPassword);
      await page.getByRole('button', { name: /Log In/i }).click();
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');

      // 6. Request Tanker Wizard (authenticated)
      await page.goto(`${baseURL}/request-tanker`);
      await expect(page.getByRole('heading', { name: 'Search address or tap map' })).toBeVisible({ timeout: 15_000 });
      await verifyNoHorizontalOverflow(page, vp.width, '/request-tanker');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-request-wizard`);

      // 7. Customer Orders List
      await page.goto(`${baseURL}/orders`);
      await expect(page.getByRole('heading', { name: /My Bookings & Orders|Orders/i })).toBeVisible({ timeout: 15_000 });
      await verifyNoHorizontalOverflow(page, vp.width, '/orders');
      await saveScreenshot(page, testInfo, `mobile-${vp.name}-orders`);
    });
  }
});

