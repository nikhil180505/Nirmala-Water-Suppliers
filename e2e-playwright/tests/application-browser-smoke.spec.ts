import { test, expect } from '@playwright/test';

test('NWS homepage shows the correct browser title and branded navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/NWS.*Nirmala Water Supplier/i);
  await expect(page.getByRole('link', { name: /Nirmala Water Supplier home/i })).toContainText('NWS');
  await expect(page.getByRole('link', { name: /Book a Tanker/i }).first()).toBeVisible();
});

test('login page exposes labeled username and password controls', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Phone Number or Legacy Email')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
  await expect(page.getByRole('button', { name: /log in/i })).toBeEnabled();
});

test('registration page switches between customer and supplier fields', async ({ page }) => {
  await page.goto('/register');
  await expect(page.getByRole('button', { name: 'Customer (Order Water)', exact: true })).toBeVisible();
  await expect(page.getByLabel('Full Name')).toBeVisible();
  await page.getByRole('button', { name: 'Supplier (Fleet Owner)', exact: true }).click();
  await expect(page.getByLabel('Business / Fleet Name')).toBeVisible();
  await expect(page.getByLabel('Phone Number')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
});

test('public fleet page opens and shows tanker browsing content', async ({ page }) => {
  await page.goto('/tankers');
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/application error|internal server error/i);
});

test('unauthenticated users are redirected away from customer, supplier, and admin areas', async ({ page }) => {
  await page.goto('/orders');
  await expect(page.getByRole('link', { name: /login/i }).first()).toBeVisible();
  for (const path of ['/supplier', '/admin']) {
    await page.goto(path);
    await expect.poll(() => new URL(page.url()).pathname).not.toBe(path);
  }
});

for (const viewport of [
  { width: 320, height: 568, label: '320px narrow mobile' },
  { width: 360, height: 800, label: '360px Android mobile' },
  { width: 375, height: 812, label: '375px iPhone' },
  { width: 390, height: 844, label: '390px mobile' },
  { width: 430, height: 932, label: '430px large mobile' },
  { width: 768, height: 1024, label: '768px tablet portrait' },
  { width: 1024, height: 768, label: '1024px tablet landscape' },
]) {
  test(`homepage has no horizontal overflow at ${viewport.label}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/');
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
    }));
    expect(dimensions.page, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
  });
}
