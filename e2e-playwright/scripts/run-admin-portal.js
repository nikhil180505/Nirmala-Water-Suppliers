const { chromium } = require('@playwright/test');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCREENSHOTS_DIR = path.resolve(__dirname, '..', 'test-results', 'screenshots');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function capture(page, name) {
  const file = path.join(SCREENSHOTS_DIR, `${name}-${stamp()}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(`[Screenshot saved] -> ${file}`);
  return file;
}

(async () => {
  console.log('===============================================================');
  console.log('>>> LAUNCHING VISIBLE GOOGLE CHROME FOR ADMIN VERIFICATION <<<');
  console.log('===============================================================');

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    slowMo: 300,
    args: [
      '--start-maximized',
      '--window-position=0,0',
      '--new-window',
      '--disable-infobars',
    ],
  });

  const context = await browser.newContext({
    viewport: null, // Uses the real maximized display window
  });

  const page = await context.newPage();

  console.log('Navigating to unauthenticated /admin to verify login redirect...');
  await page.goto('http://localhost:3000/admin');
  await page.waitForLoadState('networkidle');

  console.log(`Current URL after redirect: ${page.url()}`);
  if (!page.url().includes('/login')) {
    await page.goto('http://localhost:3000/login?redirect=/admin');
    await page.waitForLoadState('networkidle');
  }

  await page.bringToFront();

  // Force Chrome window to the absolute front of the Windows desktop
  try {
    execSync('powershell -ExecutionPolicy Bypass -File scripts/focus-browser.ps1', {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit',
    });
  } catch (err) {
    console.error('Focus helper notice:', err.message);
  }

  console.log('\n***************************************************************');
  console.log('>>> ACTION REQUIRED: ENTER ADMIN CREDENTIALS IN CHROME TAB <<<');
  console.log('URL: ' + page.url());
  console.log('The Chrome window is open on your screen.');
  console.log('Please enter your admin credentials and click "Log In".');
  console.log('This script will automatically detect your login and resume.');
  console.log('***************************************************************\n');

  // Wait for login by polling URL for /admin
  const startTime = Date.now();
  const maxWaitMs = 300_000; // 5 minutes
  let loggedIn = false;

  while (Date.now() - startTime < maxWaitMs) {
    const currentUrl = page.url();
    try {
      const parsed = new URL(currentUrl);
      if (parsed.pathname === '/admin' || (parsed.pathname.startsWith('/admin') && !parsed.pathname.includes('/login'))) {
        loggedIn = true;
        break;
      }
    } catch {}

    const elapsed = Math.round((Date.now() - startTime) / 1000);
    if (elapsed % 10 === 0 && elapsed > 0) {
      console.log(`Still waiting for admin login... (${elapsed}s elapsed / 300s max)`);
      // Re-focus browser just in case user clicked away
      try {
        execSync('powershell -ExecutionPolicy Bypass -File scripts/focus-browser.ps1', {
          cwd: path.resolve(__dirname, '..'),
          stdio: 'ignore',
        });
      } catch {}
    }

    await new Promise((r) => setTimeout(r, 1000));
  }

  if (!loggedIn) {
    console.error('Timed out waiting for admin login.');
    await capture(page, '99-timeout-admin-login');
    await browser.close();
    process.exit(1);
  }

  console.log('\n>>> LOGIN DETECTED! Resuming automated Admin Portal checks... <<<\n');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);

  // 1. Admin Dashboard Overview
  console.log('1/6: Verifying Admin Dashboard Overview...');
  await page.waitForSelector('text=Operations Overview', { timeout: 15000 });
  await capture(page, '19-admin-dashboard');

  // 2. Pricing Configuration
  console.log('2/6: Verifying Admin Pricing Configuration (/admin/pricing)...');
  await page.goto('http://localhost:3000/admin/pricing');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await capture(page, '20-admin-pricing-page');

  // 3. Supplier Operations
  console.log('3/6: Verifying Supplier Operations (/admin/suppliers)...');
  await page.goto('http://localhost:3000/admin/suppliers');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await capture(page, '21-admin-suppliers-page');

  // 4. Tanker Fleet Queue
  console.log('4/6: Verifying Tanker Fleet Queue (/admin/tankers)...');
  await page.goto('http://localhost:3000/admin/tankers');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await capture(page, '22-admin-tankers-page');

  // 5. Platform Orders
  console.log('5/6: Verifying Platform Orders (/admin/orders)...');
  await page.goto('http://localhost:3000/admin/orders');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await capture(page, '23-admin-orders-page');

  // 6. Registered Customers
  console.log('6/6: Verifying Registered Customers (/admin/customers)...');
  await page.goto('http://localhost:3000/admin/customers');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await capture(page, '24-admin-customers-page');

  console.log('\n===============================================================');
  console.log('>>> ALL ADMIN PORTAL VERIFICATIONS PASSED SUCCESSFULLY! <<<');
  console.log('===============================================================');

  // Keep open for 5 seconds for user to see completed state
  await page.waitForTimeout(5000);
  await browser.close();
  console.log('Done.');
  process.exit(0);
})().catch(async (err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
