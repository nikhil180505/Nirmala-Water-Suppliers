import { test, expect } from '@playwright/test';

test('marketplace loading, reload, filtering, empty state, and recovery', async ({ page }) => {
  let tankerListCalls = 0;
  let failNextList = false;
  const seenQueries: string[] = [];

  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'No session' }) }));
  await page.route('**/api/tankers**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/capacities')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [{ id: 'capacity-test', label: '6,000 L', liters: 6000 }, { id: 'capacity-stale', label: '7,000 L', liters: 7000 }] }) });
    }
    if (url.pathname.endsWith('/water-types')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [{ id: 'water-test', name: 'Drinking/Potable' }] }) });
    }
    tankerListCalls += 1;
    seenQueries.push(url.search);
    if (url.searchParams.get('capacityId') === 'capacity-stale') {
      await new Promise(resolve => setTimeout(resolve, 500));
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Stale marketplace response.' }) });
    }
    if (tankerListCalls === 1) await new Promise(resolve => setTimeout(resolve, 600));
    if (failNextList) {
      failNextList = false;
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Marketplace temporarily unavailable.' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], meta: { page: 1, limit: 20, totalCount: 0, totalPages: 1 } }) });
  });

  await page.goto('/tankers');
  await expect(page.getByText('Finding nearby tankers...')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();
  expect(tankerListCalls).toBe(1);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();
  expect(tankerListCalls).toBe(2);

  await page.getByLabel('Filter by capacity').selectOption('capacity-test');
  await expect(page).toHaveURL(/capacityId=capacity-test/);
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();
  expect(seenQueries.at(-1)).toContain('capacityId=capacity-test');

  await page.getByRole('button', { name: /Clear Filters/ }).click();
  await expect(page).toHaveURL(/\/tankers$/);
  await expect.poll(() => tankerListCalls).toBe(4);
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();

  await page.getByLabel('Filter by capacity').selectOption('capacity-stale');
  await expect.poll(() => seenQueries.some(query => query.includes('capacityId=capacity-stale'))).toBe(true);
  await page.getByLabel('Filter by capacity').selectOption('');
  await expect(page).toHaveURL(/\/tankers$/);
  await expect.poll(() => tankerListCalls).toBe(6);
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.getByText('Stale marketplace response.')).toHaveCount(0);

  failNextList = true;
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Marketplace temporarily unavailable.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try loading again' })).toBeVisible();
  const callsBeforeRetry = tankerListCalls;
  await page.getByRole('button', { name: 'Try loading again' }).click();
  await expect(page.getByRole('heading', { name: 'No tankers found' })).toBeVisible();
  await expect.poll(() => tankerListCalls).toBe(callsBeforeRetry + 1);
});
