import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const evidenceDir = path.resolve(__dirname, '..', '..', 'screenshots', 'redesign-evidence');

test.beforeAll(() => {
  if (!fs.existsSync(evidenceDir)) {
    fs.mkdirSync(evidenceDir, { recursive: true });
  }
});

test('capture redesign evidence screenshots', async ({ browser }) => {
  // 1. First launch location modal (Mobile 390x844)
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: [],
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto('http://localhost:3101/');
  await mobilePage.waitForSelector('#first-launch-title', { timeout: 10_000 });
  await mobilePage.screenshot({ path: path.join(evidenceDir, '01-first-launch-location-modal.png') });

  // Dismiss modal
  await mobilePage.getByRole('button', { name: 'Skip for now' }).click();
  await mobilePage.waitForTimeout(500);

  // 2. Main Dashboard Mobile with Bottom Navigation
  await mobilePage.screenshot({ path: path.join(evidenceDir, '02-home-dashboard-mobile.png'), fullPage: true });

  // 3. Location Picker Sheet
  await mobilePage.getByText('Deliver to').click();
  await mobilePage.waitForSelector('#location-sheet-title');
  await mobilePage.screenshot({ path: path.join(evidenceDir, '03-location-picker-sheet.png') });
  await mobilePage.getByLabel('Close location selector').click();

  // 4. Porter Login Sheet (Step 1)
  await mobilePage.goto('http://localhost:3101/login');
  await mobilePage.waitForSelector('text=Login/Signup with JalSeva');
  await mobilePage.screenshot({ path: path.join(evidenceDir, '04-auth-step1-login.png') });

  // 5. Porter Welcome & Profile Setup (Step 2)
  await mobilePage.getByLabel('Mobile Number').fill('+91 98765 43210');
  await mobilePage.getByRole('button', { name: 'CONTINUE' }).click();
  await mobilePage.waitForSelector('text=Welcome to JalSeva!');
  await mobilePage.screenshot({ path: path.join(evidenceDir, '05-auth-step2-welcome.png') });

  // 6. Desktop Dashboard View (1280x800)
  const desktopContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const desktopPage = await desktopContext.newPage();
  await desktopPage.addInitScript(() => {
    localStorage.setItem('jalseva_onboarding_completed', 'true');
  });
  await desktopPage.goto('http://localhost:3101/');
  await desktopPage.waitForTimeout(1000);
  await desktopPage.screenshot({ path: path.join(evidenceDir, '06-home-dashboard-desktop.png') });

  // 7. Redesigned Account Screen
  const runSeed = `${Date.now()}`.slice(-6);
  await desktopPage.goto('http://localhost:3101/login');
  await desktopPage.getByLabel('Mobile Number').fill(`+9198${runSeed}02`);
  await desktopPage.getByRole('button', { name: 'CONTINUE' }).click();
  await desktopPage.waitForSelector('text=Welcome to JalSeva!');
  await desktopPage.getByPlaceholder('Full Name').fill(`Dev Verification ${runSeed}`);
  await desktopPage.getByRole('button', { name: 'Continue' }).click();
  await desktopPage.waitForURL(/.*orders/, { timeout: 15_000 });

  await desktopPage.goto('http://localhost:3101/account');
  await desktopPage.waitForSelector('text=Saved Addresses');
  await desktopPage.screenshot({ path: path.join(evidenceDir, '07-account-screen-desktop.png') });

  // 8. Rewards Screen
  await desktopPage.goto('http://localhost:3101/rewards');
  await desktopPage.waitForSelector('text=JalSeva Rewards');
  await desktopPage.screenshot({ path: path.join(evidenceDir, '08-rewards-page.png') });

  // 9. Payments Screen
  await desktopPage.goto('http://localhost:3101/payments');
  await desktopPage.waitForSelector('text=Payments & Billing');
  await desktopPage.screenshot({ path: path.join(evidenceDir, '09-payments-page.png') });

  await mobileContext.close();
  await desktopContext.close();
});
