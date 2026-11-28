import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';

function getBaselineCounts() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

test('pending supplier can save, reload, and update a separate service location', async ({ browser }) => {
  const baselineUsers = getBaselineCounts();
  console.log(`Baseline users before test: ${baselineUsers}`);

  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    permissions: ['geolocation'],
    geolocation: { latitude: 0.006, longitude: 0.005 },
  });
  const page = await context.newPage();
  const runId = randomUUID().replaceAll('-', '').slice(0, 10);
  const phoneSuffix = (BigInt(`0x${runId}`) % 1_000_000_000n).toString().padStart(9, '0');

  let createdUserId: string | null = null;

  try {
    const regPromise = page.waitForResponse(
      (response) => response.url().includes('/api/auth/register') && response.status() === 201
    );

    await page.goto('/register');
    await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
    await page.getByLabel('Business / Fleet Name').fill(`Location test ${runId}`);
    await page.getByLabel('Email Address (optional)').fill(`supplier.location.${runId}@example.com`);
    await page.getByLabel('Phone Number').fill(`+918${phoneSuffix}`);
    await page.getByLabel('Password').fill(`LocTest!${runId}Aa`);
    await page.getByRole('button', { name: /Create Account/i }).click();

    const regResponse = await regPromise;
    const regBody = await regResponse.json();
    createdUserId = regBody.data?.user?.id;

    await expect(page).toHaveURL(/\/supplier$/, { timeout: 45_000 });
    await expect(page.getByText('Account Pending Admin Approval')).toBeVisible();

    const saveResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/suppliers/me') && response.request().method() === 'PUT' && response.status() === 200,
    );
    await page.getByRole('button', { name: /Use current GPS location/i }).click();
    await expect(page.getByRole('button', { name: 'Save service location', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Save service location', exact: true }).click();
    await saveResponse;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Selected location: 0\.006000, 0\.005000/i)).toBeVisible();
    await expect(page.getByText(/Saved supplier service location is used for nearby matching/i)).toBeVisible();

    await context.setGeolocation({ latitude: -0.006, longitude: 0.005 });
    const updateResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/suppliers/me') && response.request().method() === 'PUT' && response.status() === 200,
    );
    await page.getByRole('button', { name: /Use current GPS location/i }).click();
    await expect(page.getByRole('button', { name: 'Update service location', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Update service location', exact: true }).click();
    await updateResponse;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Selected location: -0\.006000, 0\.005000/i)).toBeVisible();
    await expect(page.getByText(/Saved supplier service location is used for nearby matching/i)).toBeVisible();
  } finally {
    await context.close();

    if (createdUserId) {
      console.log(`Performing run-scoped cleanup for user ${createdUserId}...`);
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM supplier_profiles WHERE "userId" = '${createdUserId}';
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
