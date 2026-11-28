import { test, expect, type Page } from '@playwright/test';

test.describe('JalSeva Porter-Inspired Redesign & E2E Verification', () => {
  test.describe('1. First Launch & Returning User Flow', () => {
    test('new user sees location rationale modal without getting trapped', async ({ page, context }) => {
      // Clear localStorage to simulate fresh first-time user
      await page.addInitScript(() => {
        localStorage.clear();
        sessionStorage.clear();
      });

      await page.goto('/');

      // Verify Welcome to JalSeva location rationale modal appears
      const modal = page.locator('#first-launch-title');
      await expect(modal).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('To check active water tankers in your area')).toBeVisible();

      // Verify user is not trapped: "Skip for now" dismisses modal gracefully
      const skipBtn = page.getByRole('button', { name: 'Skip for now' });
      await expect(skipBtn).toBeVisible();
      await skipBtn.click();
      await expect(modal).not.toBeVisible();

      // Top location bar is visible with fallback area
      await expect(page.getByText('Deliver to')).toBeVisible();
      await expect(page.getByText('Sector 23, Gurugram, Haryana')).toBeVisible();
    });

    test('returning user with stored location does not see onboarding modal', async ({ page }) => {
      // Simulate returning user with stored location
      await page.addInitScript(() => {
        localStorage.setItem('jalseva_onboarding_completed', 'true');
        localStorage.setItem(
          'jalseva_user_location',
          JSON.stringify({
            address: 'DLF Phase 4, Gurugram, Haryana',
            coords: { lat: 28.4682, lng: 77.0853 },
          })
        );
      });

      await page.goto('/');

      // Modal should NOT be visible
      const modal = page.locator('#first-launch-title');
      await expect(modal).not.toBeVisible();

      // Top location bar displays stored address
      await expect(page.getByText('DLF Phase 4, Gurugram, Haryana')).toBeVisible();
    });

    test('handles location permission granted gracefully via GPS', async ({ page, context }) => {
      // Grant geolocation permission with mock coordinates
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 28.5135, longitude: 77.0392 });

      await page.addInitScript(() => {
        localStorage.clear();
      });

      await page.goto('/');

      const useGpsBtn = page.getByRole('button', { name: 'Use Current Location' });
      if (await useGpsBtn.isVisible()) {
        await useGpsBtn.click();
      }

      // Modal closes and location bar updates
      await expect(page.locator('#first-launch-title')).not.toBeVisible();
      await expect(page.getByText('Deliver to')).toBeVisible();
    });

    test('handles location permission denied gracefully with manual fallback', async ({ page, context }) => {
      // Deny geolocation permission
      await context.clearPermissions();

      await page.addInitScript(() => {
        localStorage.clear();
      });

      await page.goto('/');

      // Click "Select Area Manually"
      const manualBtn = page.getByRole('button', { name: 'Select Area Manually' });
      await expect(manualBtn).toBeVisible();
      await manualBtn.click();

      // Location picker sheet opens
      await expect(page.locator('#location-sheet-title')).toBeVisible();

      // Select preset locality
      const preset = page.getByRole('button', { name: /Cyber City, Gurugram/i });
      await expect(preset).toBeVisible();
      await preset.click();

      // Sheet closes, top bar has selected location
      await expect(page.locator('#location-sheet-title')).not.toBeVisible();
      await expect(page.getByText('Cyber City, Gurugram, Haryana')).toBeVisible();
    });
  });

  test.describe('2. Main Dashboard & Primary Actions (Porter Reference)', () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('jalseva_onboarding_completed', 'true');
      });
      await page.goto('/');
    });

    test('renders top location bar with change trigger', async ({ page }) => {
      const topBar = page.getByText('Deliver to');
      await expect(topBar).toBeVisible();

      // Clicking opens LocationPickerSheet
      await topBar.click();
      await expect(page.locator('#location-sheet-title')).toBeVisible();

      // Close it
      await page.getByLabel('Close location selector').click();
      await expect(page.locator('#location-sheet-title')).not.toBeVisible();
    });

    test('renders 4 prominent service cards and navigates to booking wizard', async ({ page }) => {
      // Service cards exist
      await expect(page.getByRole('heading', { name: 'Standard Tanker' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Society Tanker' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Commercial Bulk' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Potable / Custom' })).toBeVisible();

      // Click Standard Tanker (6000L)
      await page.getByRole('button', { name: /Standard Tanker/i }).click();

      // Navigates to /request-tanker?capacity=6000
      await expect(page).toHaveURL(/.*request-tanker.*capacity=6000/);
    });

    test('renders rewards banner and announcements', async ({ page }) => {
      // Rewards banner
      const rewardsBanner = page.getByRole('heading', { name: 'Explore JalSeva Rewards' });
      await expect(rewardsBanner).toBeVisible();
      await page.getByText('Earn 2 drops for every ₹100 spent').click();
      await expect(page).toHaveURL(/.*rewards/);

      // Back to home
      await page.goto('/');

      // Announcements card
      await expect(page.getByText('Announcements')).toBeVisible();
      await expect(page.getByText('Dedicated society bulk supply now active')).toBeVisible();
    });

    test('renders Knock Knock notification opt-in banner', async ({ page }) => {
      const knockKnock = page.getByRole('heading', { name: 'Knock Knock' });
      await expect(knockKnock).toBeVisible();
      await expect(page.getByText('Enable notifications to receive latest offers and live order updates.')).toBeVisible();

      // Has "Allow notifications" action
      await expect(page.getByRole('button', { name: 'Allow notifications' })).toBeVisible();
    });
  });

  test.describe('3. Bottom Navigation Between Screens (5 Tabs)', () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('jalseva_onboarding_completed', 'true');
      });
      await page.goto('/');
    });

    test('navigates seamlessly across Home, Orders, Coins, Payments, Account', async ({ page }) => {
      const bottomNav = page.getByLabel('Bottom navigation bar');
      await expect(bottomNav).toBeVisible();

      // Tab 1: Orders
      await bottomNav.getByRole('link', { name: 'Orders' }).click();
      await expect(page).toHaveURL(/.*orders/);

      // Tab 2: Coins (Rewards)
      await bottomNav.getByRole('link', { name: 'Coins' }).click();
      await expect(page).toHaveURL(/.*rewards/);
      await expect(page.getByRole('heading', { name: '0 Drops' })).toBeVisible();

      // Tab 3: Payments
      await bottomNav.getByRole('link', { name: 'Payments' }).click();
      await expect(page).toHaveURL(/.*payments/);
      await expect(page.getByText('Payments & Billing')).toBeVisible();
      await expect(page.getByText('Cash on Delivery (COD)')).toBeVisible();

      // Tab 4: Account (or Login if not signed in)
      await bottomNav.getByRole('link', { name: 'Account' }).click();
      await expect(page).toHaveURL(/.*(account|login)/);

      // Tab 5: Home
      await bottomNav.getByRole('link', { name: 'Home' }).click();
      await expect(page).toHaveURL(/.*(?:\/|\/#.*)$/);
    });
  });

  test.describe('4. Porter-Style Authentication Flow (Screenshots 1 & 2)', () => {
    test('renders mobile bottom sheet with brand logo, language pill, and continue action', async ({ page }) => {
      await page.goto('/login');

      // Verify Screen 1 elements
      await expect(page.getByText('Login/Signup with JalSeva')).toBeVisible();
      await expect(page.getByText('🌐')).toBeVisible();
      await expect(page.getByLabel('Mobile Number')).toBeVisible();
      await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeVisible();

      // Enter mobile number and continue to Screen 2
      await page.getByLabel('Mobile Number').fill('+91 98888 77777');
      await page.getByRole('button', { name: 'CONTINUE' }).click();

      // Verify Screen 2 Welcome to JalSeva
      await expect(page.getByRole('heading', { name: 'Welcome to JalSeva!' })).toBeVisible();
      await expect(page.getByText('+91 98888 77777')).toBeVisible();
      await expect(page.getByPlaceholder('Full Name')).toBeVisible();

      // Usage purpose selection pills
      await expect(page.getByRole('button', { name: 'Personal Usage' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Business Usage' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Society / High-Rise Shifting' })).toBeVisible();

      // WhatsApp checkbox
      await expect(page.getByText('WhatsApp')).toBeVisible();
    });
  });

  test.describe('5. Account & Profile Settings (Screenshot 4)', () => {
    test('renders header card, grouped action cards, and sub-modals', async ({ page }) => {
      // Mock authenticated session
      await page.addInitScript(() => {
        localStorage.setItem('jalseva_onboarding_completed', 'true');
      });

      // Sign in with test customer account via Porter 2-step registration
      const runSeed = `${Date.now()}`.slice(-6);
      const testPhone = `+9198${runSeed}01`;

      await page.goto('/login');
      await page.getByLabel('Mobile Number').fill(testPhone);
      await page.getByRole('button', { name: 'CONTINUE' }).click();

      // Step 2: Welcome to JalSeva
      await expect(page.getByRole('heading', { name: 'Welcome to JalSeva!' })).toBeVisible();
      await page.getByPlaceholder('Full Name').fill(`Account Test User ${runSeed}`);
      await page.getByRole('button', { name: 'Continue' }).click();

      // Wait until redirection away from /login (customer default landing is /orders)
      await expect(page).toHaveURL(/.*orders/, { timeout: 15_000 });

      await page.goto('/account');

      // Check header card elements
      await expect(page.getByText('Saved Addresses')).toBeVisible();
      await expect(page.getByText('Business Details')).toBeVisible();
      await expect(page.getByText('JalSeva Rewards')).toBeVisible();
      await expect(page.getByText('Refer your friends!')).toBeVisible();
      await expect(page.getByText('JalSeva Enterprise')).toBeVisible();
      await expect(page.getByText('Notification Settings')).toBeVisible();
      await expect(page.getByText('Change Language')).toBeVisible();
      await expect(page.getByRole('button', { name: /Log Out/i }).first()).toBeVisible();

      // Click Saved Addresses to open drawer
      await page.getByText('Saved Addresses').click();
      await expect(page.getByRole('heading', { name: 'Saved Delivery Addresses' })).toBeVisible();
      await page.getByRole('button', { name: '✕' }).click();

      // Click Language to open language dialog
      await page.getByText('Change Language').click();
      await expect(page.getByRole('heading', { name: 'Select Language' })).toBeVisible();
      await expect(page.getByText('हिन्दी (Hindi)')).toBeVisible();
      await page.getByRole('button', { name: '✕' }).click();
    });
  });

  test.describe('6. Responsive Layout Viewports', () => {
    const viewports = [
      { name: 'Mobile Android (360x800)', width: 360, height: 800 },
      { name: 'Mobile iPhone (390x844)', width: 390, height: 844 },
      { name: 'Tablet iPad (768x1024)', width: 768, height: 1024 },
      { name: 'Desktop (1280x800)', width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      test(`renders cleanly on ${vp.name}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.addInitScript(() => {
          localStorage.setItem('jalseva_onboarding_completed', 'true');
        });

        await page.goto('/');

        // Verify top bar and bottom nav on mobile/desktop
        await expect(page.getByText('Deliver to')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Standard Tanker' })).toBeVisible();

        if (vp.width <= 768) {
          await expect(page.getByLabel('Bottom navigation bar')).toBeVisible();
        }
      });
    }
  });
});
