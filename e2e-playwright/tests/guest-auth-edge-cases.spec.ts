import { expect, test, type Page } from '@playwright/test';

const capacity = {
  id: 'capacity-test-6000',
  label: '6,000 L',
  liters: 6000,
  isActive: true,
  displayOrder: 1,
};

const waterType = {
  id: 'water-test-drinking',
  name: 'Drinking Water',
  description: 'Potable water',
  isActive: true,
  displayOrder: 1,
};

async function mockGuestSession(page: Page) {
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'No test route configured.' }) }),
  );
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false }) }),
  );
}

async function seedBookingLocation(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('nws:request-location', JSON.stringify({
      coords: { lat: 23.2599, lng: 77.4126 },
      location: 'Test delivery location',
      locationAccuracyMeters: 12,
      locationCapturedAt: '2026-11-09T08:00:00.000Z',
      quantity: 2,
      paymentMethod: 'COD',
      activeStep: 1,
    }));
  });
  await page.route('**/api/tankers/marketplace-options**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          capacities: [capacity],
          waterTypes: [waterType],
          pairs: [{ capacityId: capacity.id, waterTypeId: waterType.id, available: true, activeTankerCount: 1, availableTankerCount: 1 }],
        },
      }),
    }),
  );
}

test('guest navigation stays public and pinned until authentication completes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestSession(page);
  for (const path of ['/', '/login', '/register']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Bottom navigation bar' });
    await expect(nav).toBeVisible();
    expect(await nav.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
    await expect(nav.getByRole('link', { name: 'Orders' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Account' })).toHaveCount(0);
    if (path === '/') {
      await expect(page.getByRole('link', { name: /Your orders/i })).toHaveCount(0);
      await expect(page.getByRole('link', { name: /^Account/i })).toHaveCount(0);
      await expect(nav.getByRole('link', { name: 'Login' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Sign Up' })).toBeVisible();
    }
  }
  await page.goto('/request-tanker', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('navigation', { name: 'Bottom navigation bar' })).toHaveCount(0);
});

test('guest Home exposes only public navigation, never account or order shortcuts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestSession(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const nav = page.getByRole('navigation', { name: 'Bottom navigation bar' });
  await expect(nav).toBeVisible();
  expect(await nav.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
  await expect(nav.getByRole('link', { name: 'Account' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Orders' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Booking shortcuts' })).toHaveCount(0);
});

test('booking action panel is fixed and above map layers in the native tablet viewport', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.addInitScript(() => document.body.classList.add('capacitor-app'));
  await mockGuestSession(page);
  await seedBookingLocation(page);
  await page.goto('/request-tanker');

  const panel = page.getByRole('region', { name: 'Booking action panel' });
  await expect(panel).toBeVisible();
  const layout = await panel.evaluate((element) => ({
    position: getComputedStyle(element).position,
    zIndex: Number(getComputedStyle(element).zIndex),
    bottom: Math.round(element.getBoundingClientRect().bottom),
    viewportHeight: window.innerHeight,
  }));
  expect(layout.position).toBe('fixed');
  expect(layout.zIndex).toBeGreaterThan(400);
  expect(layout.bottom).toBeLessThanOrEqual(layout.viewportHeight);
});

test('admin account reuses the fixed role navigation on mobile', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: 'browser-test-token' } }) }),
  );
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'admin-test', email: null, phone: '+919876543212', role: 'ADMIN', name: 'Synthetic Admin' } } }) }),
  );
  await page.route('**/api/notifications', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }) }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/account');
  const nav = page.locator('nav.ops-mobile-nav');
  await expect(nav).toBeVisible();
  await expect(nav).toHaveAttribute('aria-label', 'Admin navigation');
  expect(await nav.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
  await expect(nav.getByRole('link', { name: 'Account' })).toHaveAttribute('aria-current', 'page');
});

test('browser footer remains visible while the native shell hides it', async ({ page }) => {
  await mockGuestSession(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const footer = page.locator('footer.site-footer');
  await expect(footer).toBeVisible();
  await page.evaluate(() => document.body.classList.add('capacitor-app'));
  await expect(footer).toBeHidden();
});

test('guest advances from water selection to login and resumes at delivery details with draft intact', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestSession(page);
  await seedBookingLocation(page);

  await page.goto('/request-tanker');
  await page.getByRole('button', { name: /Confirm this location/i }).click();
  await expect(page.getByRole('heading', { name: /Choose water and tanker size/i })).toBeVisible();
  await page.getByRole('button', { name: /Drinking Water/i }).click();
  await page.locator('input[name="tanker-capacity"]').check();

  const continueButton = page.getByRole('button', { name: /Sign in to continue/i });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();
  await expect(page).toHaveURL(/\/login\?redirect=%2Frequest-tanker|\/login\?redirect=\/request-tanker/);
  await expect(page.getByLabel('Phone Number or Email')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Bottom navigation bar' })).toBeVisible();

  const savedDraft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('nws:request-location') ?? '{}'));
  expect(savedDraft).toMatchObject({
    coords: { lat: 23.2599, lng: 77.4126 },
    location: 'Test delivery location',
    capacityId: 'capacity-test-6000',
    waterTypeId: 'water-test-drinking',
    quantity: 2,
    activeStep: 3,
  });

  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { user: { id: 'customer-test', email: null, phone: '+919876543210', role: 'CUSTOMER', name: 'Test Customer' }, accessToken: 'browser-test-token' } }),
    }),
  );
  await page.route('**/api/addresses', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
  );
  await page.route('**/api/addresses/temporary', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { id: 'temporary-address-test' } }) }),
  );
  await page.route('**/api/tankers/pricing/quote**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { pricingRuleId: 'pricing-test', capacityId: capacity.id, capacityLabel: capacity.label, waterTypeId: waterType.id, waterTypeName: waterType.name, tankerPrice: 1000, deliveryCharge: 100, totalAmount: 1100 } }),
    }),
  );
  await page.getByLabel('Phone Number or Email').fill('+919876543210');
  await page.getByLabel('Password').fill('BrowserTest!123');
  await page.getByRole('button', { name: /Sign In/i }).click();

  await expect(page).toHaveURL(/\/request-tanker/);
  await expect(page.getByRole('heading', { name: /Delivery Details & Instructions/i })).toBeVisible();
  await expect(page.getByText('Test delivery location').last()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Bottom navigation bar' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Booking action panel' })).toBeVisible();
  expect(await page.getByRole('region', { name: 'Booking action panel' }).evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
  await expect(page.getByRole('button', { name: /Sign in to continue/i })).toHaveCount(0);
  await page.route('**/api/tanker-requests/estimate', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {
        availabilityRevision: 'estimate-test', quantity: 2, totalQuantityLitres: 12000, totalAmount: 2200,
        quote: { pricingRuleId: 'pricing-test', capacityId: capacity.id, capacityLabel: capacity.label, waterTypeId: waterType.id, waterTypeName: waterType.name, tankerPrice: 1000, deliveryCharge: 100, totalAmount: 1100 },
        availability: { known: true, eligibleTankerCount: 1, firstCycleQuantity: 2, slots: [{ deliveryNumber: 1, earliest: '2026-11-10T10:00:00.000Z', latest: '2026-11-10T11:30:00.000Z', waitMinutes: 0 }], reason: null, provisional: true, arrivalEtaAvailable: false },
      } }),
    }),
  );
  await page.getByRole('region', { name: 'Booking action panel' }).getByRole('button', { name: /Next Step/i }).click();
  const estimateHeading = page.getByRole('heading', { name: 'Estimated Delivery Window' }).first();
  await expect(estimateHeading).toBeVisible();
  await expect.poll(async () => estimateHeading.evaluate((element) => {
    const top = element.getBoundingClientRect().top;
    const panelTop = document.querySelector('[aria-label="Booking action panel"]')?.getBoundingClientRect().top ?? window.innerHeight;
    const stickyHeaderBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const cardBottom = element.closest('[class*="rounded-2xl"]')?.getBoundingClientRect().bottom ?? element.getBoundingClientRect().bottom;
    return top >= stickyHeaderBottom && cardBottom < panelTop;
  })).toBe(true);
  const estimateDialog = page.getByRole('dialog', { name: /Estimated delivery/i });
  await expect(estimateDialog).toBeVisible();
  await expect(estimateDialog.getByText(/\d{1,2}:\d{2}/)).toBeVisible();
  await estimateDialog.getByRole('button', { name: 'Edit details' }).click();
  await expect(estimateDialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Delivery Details & Instructions/i })).toBeVisible();
  await page.getByRole('region', { name: 'Booking action panel' }).getByRole('button', { name: /Next Step/i }).click();
  await expect(estimateDialog).toBeVisible();
  await estimateDialog.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => sessionStorage.getItem('nws:request-location'))).toBeNull();
});

test('login shows an honest password recovery option without claiming to send a reset', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestSession(page);
  await page.goto('/login');

  const recovery = page.getByRole('button', { name: 'Forgot password?' });
  await expect(recovery).toBeVisible();
  await recovery.click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await expect(modal.getByText(/WhatsApp Service Currently Unavailable/i)).toBeVisible();
  await expect(modal).not.toContainText(/sent a reset email/i);
});

test('failed login stays on the page and presents a recoverable field-level message', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestSession(page);
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Invalid phone number or password.' }) }),
  );
  await page.goto('/login');
  await page.getByLabel('Phone Number or Email').fill('+919876543210');
  await page.getByLabel('Password').fill('incorrect-password');
  await page.getByRole('button', { name: /Sign In/i }).click();

  await expect(page.locator('div[role="alert"]').filter({ hasText: /Invalid phone number or password/i })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('navigation', { name: 'Bottom navigation bar' })).toBeVisible();
});

test('pending supplier workspace header fits 320px and 360px screens', async ({ page }, testInfo) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: 'browser-test-token' } }) }),
  );
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'supplier-test', email: null, phone: '+919876543211', role: 'SUPPLIER', businessName: 'Synthetic Fleet Ops', verificationStatus: 'PENDING' } } }) }),
  );
  await page.route('**/api/suppliers/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { id: 'supplier-profile-test', businessName: 'Synthetic Fleet Ops', verificationStatus: 'PENDING', isAvailable: false, verificationNotes: null, email: null, phone: '+919876543211', latitude: null, longitude: null, createdAt: '2026-11-09T08:00:00.000Z', rating: { averageRating: 0, totalReviews: 0 } } }) }),
  );
  await page.route('**/api/tankers/mine', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
  );
  await page.route('**/api/orders/supplier/mine**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } }) }),
  );
  await page.route('**/api/notifications', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }) }),
  );

  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.goto('/supplier');
    await expect(page.getByRole('heading', { name: 'Account under review' })).toBeVisible();
    const mobileNavPosition = await page.locator('nav.ops-mobile-nav').evaluate((element) => getComputedStyle(element).position);
    expect(mobileNavPosition).toBe('fixed');
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      brand: document.querySelector('header a[aria-label="Nirmala Water Supplier operations home"]')?.getBoundingClientRect().height ?? 0,
      clippedControls: Array.from(document.querySelectorAll('header a, header button, header select'))
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.left < -1 || rect.right > window.innerWidth + 1;
        })
        .map((element) => element.getAttribute('aria-label') || element.textContent?.trim() || element.tagName),
      compactBrand: document.querySelector('header a[aria-label="Nirmala Water Supplier operations home"]')?.textContent?.includes('NWS') ?? false,
    }));
    expect(dimensions.page, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(dimensions.brand, `brand wrapped at ${width}px`).toBeLessThanOrEqual(44);
    expect(dimensions.clippedControls, `header controls clipped at ${width}px`).toEqual([]);
    expect(dimensions.compactBrand, `compact NWS brand missing at ${width}px`).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`supplier-pending-${width}.png`), fullPage: true });
  }
});

test('admin Home shows one active workspace and keeps Operations and Analytics separate', async ({ page }, testInfo) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: 'browser-test-token' } }) }),
  );
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'admin-test', email: null, phone: '+919876543212', role: 'ADMIN', name: 'Synthetic Admin' } } }) }),
  );
  await page.route('**/api/admin/dashboard', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { totalCustomers: 2, totalSuppliers: 1, totalTankers: 1, activeOrders: 0, completedOrders: 0, revenue: 0, pendingApprovals: { suppliers: 1, tankers: 0 } } }) }),
  );
  await page.route('**/api/suppliers**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }) }),
  );
  await page.route('**/api/admin/orders**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }) }),
  );
  await page.route('**/api/notifications', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }) }),
  );

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/admin');
    const main = page.locator('main');
    await expect(main.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Operations' })).toHaveCount(0);
    await expect(main.getByRole('heading', { name: /Tanker analytics/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Home', exact: true }).last()).toHaveAttribute('aria-current', 'page');
    if (viewport.width < 900) {
      expect(await page.locator('nav.ops-mobile-nav').evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
    }
    for (const label of ['Operations', 'Analytics', 'Account']) {
      await expect(page.getByRole('link', { name: label, exact: true }).first()).toBeVisible();
    }
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
    expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport + 1);
    await page.screenshot({ path: testInfo.outputPath(`admin-home-${viewport.width}.png`), fullPage: true });
  }
});

test('admin customer payment terms submit the existing 7-day setting and reflect the server response', async ({ page }) => {
  const customer = {
    id: 'customer-profile-test',
    name: 'Synthetic Customer',
    premiumPaymentTermDays: null,
    createdAt: '2026-11-09T08:00:00.000Z',
    user: { id: 'customer-test', email: 'customer@example.test', phone: '+919876543210', status: 'ACTIVE' },
  };
  let patchBody: unknown;
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: 'browser-test-token' } }) }),
  );
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'admin-test', email: null, phone: '+919876543212', role: 'ADMIN', name: 'Synthetic Admin' } } }) }),
  );
  await page.route('**/api/admin/customers/**', async (route) => {
    patchBody = route.request().postDataJSON();
    const body = patchBody as { paymentTermDays: 7 | 30 | null };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { ...customer, premiumPaymentTermDays: body.paymentTermDays } }),
    });
  });
  await page.route('**/api/admin/customers?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [customer], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
    });
  });
  await page.route('**/api/notifications', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { items: [], unreadCount: 0 } }) }),
  );

  await page.goto('/admin/customers');
  await expect(page.getByText('Synthetic Customer')).toBeVisible();
  await page.getByLabel('Language').selectOption('hi');
  await expect(page.getByRole('heading', { name: 'रजिस्टर्ड ग्राहक' })).toBeVisible();
  await page.getByLabel('Language').selectOption('en');
  await page.getByRole('button', { name: '7 days' }).click();
  await expect(page.getByRole('status')).toContainText('Payment terms set to 7 days.');
  expect(patchBody).toEqual({ paymentTermDays: 7 });
});

test('admin All Suppliers cards stay within narrow and wide viewports', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: 'browser-test-token' } }) }),
  );
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'admin-test', email: null, phone: '+919876543212', role: 'ADMIN', name: 'Synthetic Admin' } } }) }),
  );
  await page.route('**/api/suppliers**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [{
        id: 'supplier-long', businessName: 'A Very Long Water Supplier Business Name That Must Wrap On Small Screens',
        verificationStatus: 'APPROVED', userStatus: 'ACTIVE', isAvailable: true,
        verificationNotes: 'Long verification note '.repeat(20),
        email: 'long-supplier-contact-address-that-needs-to-wrap@example.test', phone: '+919876543210123456',
        latitude: 23.2, longitude: 77.4, createdAt: '2026-11-10T08:00:00.000Z',
        rating: { averageRating: 4.5, totalReviews: 12 },
      }], meta: { page: 1, limit: 20, totalCount: 1, totalPages: 1 } }),
    }),
  );

  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/admin/suppliers', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'All Suppliers' }).click();
    await expect(page.getByText(/A Very Long Water Supplier Business Name/)).toBeVisible();
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
    expect(dimensions.page, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
    await expect(page.getByRole('button', { name: 'Suspend Supplier' })).toBeVisible();
  }
});
