import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test('a rejected access token is refreshed before a protected customer request', async ({ page }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL || process.env.E2E_BASE_URL || 'http://localhost:3101';
  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users before test: ${baselineUsers}`);

  const seed = `${Date.now()}`;
  const phone = `+919${seed.slice(-9)}`;
  const password = 'TestPassword123!';

  let createdUserId: string | null = null;

  try {
    const regPromise = page.waitForResponse(
      (response) => response.url().includes('/api/auth/register') && response.status() === 201
    );

    // Register a fresh customer so the test is isolated and never hits auth rate limits
    await page.goto(`${baseURL}/register`);
    await page.getByLabel('Full Name').fill('Test Refresh Customer');
    await page.getByLabel('Phone Number').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Create Account/i }).click();

    const regResponse = await regPromise;
    const regBody = await regResponse.json();
    createdUserId = regBody.data?.user?.id;

    await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe('/');

    const logoutBtn = page.getByRole('button', { name: /log out/i });
    if (await logoutBtn.isVisible()) {
      await logoutBtn.click();
    }

    const refreshStatuses: number[] = [];
    await page.route('**/api/auth/login', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body.data) {
        body.data.accessToken = 'expired.test.access.token';
      }
      await route.fulfill({ response, body: JSON.stringify(body) });
    });
    page.on('response', (response) => {
      if (response.url().includes('/api/auth/refresh')) refreshStatuses.push(response.status());
    });

    await page.goto(`${baseURL}/login`);
    await page.getByLabel('Phone Number or Legacy Email').fill(phone);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Log In/i }).click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe('/login');

    // Inject an expired token so this regression check does not depend on the
    // access-token lifetime configured by the running test API.
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /Book a Tanker/i }).click();
    await expect(page).toHaveURL(/\/request-tanker$/, { timeout: 20_000 });
    await expect(page.getByText('Step 1 of 4')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Set Delivery Location')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => refreshStatuses).toContain(200);
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible({ timeout: 15_000 });
  } finally {
    if (createdUserId) {
      console.log(`Performing run-scoped cleanup for user ${createdUserId}...`);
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
  }
});


