const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE_URL = 'http://localhost:3101';
const API_URL = 'http://localhost:4101';
const EVIDENCE_DIR = path.resolve(__dirname, '..', '..', 'screenshots', 'ui-review-evidence');

const VIEWPORTS = [
  { width: 320, height: 568, name: '320px-iphone-se' },
  { width: 360, height: 800, name: '360px-galaxy' },
  { width: 375, height: 667, name: '375px-iphone-8' },
  { width: 390, height: 844, name: '390px-iphone-13' },
  { width: 768, height: 1024, name: '768px-ipad' },
];

function getBaselineUserCount() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

async function checkPageOverflow(page, route, vpName) {
  return await page.evaluate(({ route, vpName }) => {
    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    const bodyWidth = document.body.scrollWidth;
    const isOverflowing = docWidth > winWidth + 1 || bodyWidth > winWidth + 1;

    // Check for elements causing horizontal overflow
    const overflowElements = [];
    if (isOverflowing) {
      const all = document.querySelectorAll('*');
      for (const el of all) {
        const rect = el.getBoundingClientRect();
        if (rect.right > winWidth + 1) {
          overflowElements.push({
            tag: el.tagName,
            id: el.id,
            className: (el.className || '').toString().slice(0, 100),
            right: Math.round(rect.right),
            winWidth,
          });
          if (overflowElements.length >= 5) break;
        }
      }
    }

    // Check for touch targets smaller than 36px in main interactive buttons
    const smallButtons = [];
    const buttons = document.querySelectorAll('button:not([hidden]), a[role="button"]');
    for (const b of buttons) {
      const rect = b.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (rect.height < 36 || rect.width < 36)) {
        smallButtons.push({
          text: (b.innerText || '').trim().slice(0, 30),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          className: (b.className || '').toString().slice(0, 80),
        });
        if (smallButtons.length >= 5) break;
      }
    }

    return {
      docWidth,
      winWidth,
      isOverflowing,
      overflowElements,
      smallButtons,
    };
  }, { route, vpName });
}

(async () => {
  if (!fs.existsSync(EVIDENCE_DIR)) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  }

  const baselineUsers = getBaselineUserCount();
  console.log(`Baseline database user count: ${baselineUsers}`);

  // Create scoped test users for customer and supplier
  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'UiReviewPass123!';
  const custPhone = `+9197${runSeed}11`.slice(0, 13);
  const suppPhone = `+9187${runSeed}22`.slice(0, 13);
  const adminEmail = 'tempadmin@e2e.test';
  const adminPassword = 'TempAdmin!9a68c86a9edfbca5';

  console.log('Registering Customer and Supplier for visual UI inspection...');
  const regCustRes = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `UI Cust ${runSeed}`, phone: custPhone, password, role: 'CUSTOMER' }),
  });
  const regCustJson = await regCustRes.json();
  const custUserId = regCustJson.data?.user?.id;

  const regSuppRes = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `UI Supp ${runSeed}`, phone: suppPhone, password, role: 'SUPPLIER' }),
  });
  const regSuppJson = await regSuppRes.json();
  const suppUserId = regSuppJson.data?.user?.id;

  console.log(`Created test users: Customer=${custUserId}, Supplier=${suppUserId}`);

  console.log('\n--- Launching Visible Chrome ---');
  let browser;
  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: false,
      args: ['--start-maximized', '--window-position=0,0']
    });
  } catch (e) {
    console.log('Falling back to default chromium bundle...');
    browser = await chromium.launch({ headless: false });
  }

  const findings = [];

  try {
    // -------------------------------------------------------------
    // WORKFLOW 1: CUSTOMER (Booking, Tracking, Profile, Scheduling)
    // -------------------------------------------------------------
    console.log('\n=== REVIEWING CUSTOMER WORKFLOWS ===');
    const custContext = await browser.newContext();
    const custPage = await custContext.newPage();

    // Login as Customer
    await custPage.goto(`${BASE_URL}/login`);
    await custPage.getByLabel('Phone Number or Legacy Email').fill(custPhone);
    await custPage.getByLabel('Password').fill(password);
    await custPage.getByRole('button', { name: /Log In/i }).click();
    await custPage.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });

    for (const vp of VIEWPORTS) {
      await custPage.setViewportSize({ width: vp.width, height: vp.height });
      console.log(`\nCustomer checks at ${vp.width}px (${vp.name}):`);

      // 1. Customer Profile (/account)
      await custPage.goto(`${BASE_URL}/account`);
      await custPage.waitForSelector('main, #main-content, form, h1', { timeout: 15000 });
      await custPage.waitForTimeout(500);
      const accOverflow = await checkPageOverflow(custPage, '/account', vp.name);
      const accScreenshot = path.join(EVIDENCE_DIR, `customer-account-${vp.name}.png`);
      await custPage.screenshot({ path: accScreenshot, fullPage: true });
      console.log(`  [/account] overflow=${accOverflow.isOverflowing} (${accOverflow.docWidth}px vs ${accOverflow.winWidth}px)`);
      if (accOverflow.isOverflowing) {
        findings.push({ role: 'Customer', page: '/account', vp: vp.width, issue: 'Horizontal overflow', details: accOverflow.overflowElements });
      }

      // 2. Customer Booking & Scheduling Wizard (/request-tanker)
      await custPage.goto(`${BASE_URL}/request-tanker`);
      await custPage.waitForSelector('main, #main-content, form, h3', { timeout: 15000 });
      await custPage.waitForTimeout(500);
      const bookOverflow = await checkPageOverflow(custPage, '/request-tanker', vp.name);
      const bookScreenshot = path.join(EVIDENCE_DIR, `customer-booking-${vp.name}.png`);
      await custPage.screenshot({ path: bookScreenshot, fullPage: true });
      console.log(`  [/request-tanker] overflow=${bookOverflow.isOverflowing} (${bookOverflow.docWidth}px vs ${bookOverflow.winWidth}px)`);
      if (bookOverflow.isOverflowing) {
        findings.push({ role: 'Customer', page: '/request-tanker', vp: vp.width, issue: 'Horizontal overflow', details: bookOverflow.overflowElements });
      }

      // Check Scheduling Tab in /request-tanker
      const scheduleTab = custPage.getByRole('button', { name: /Schedule for Later|Recurring/i }).first();
      if (await scheduleTab.isVisible()) {
        await scheduleTab.click();
        await custPage.waitForTimeout(400);
        const schedOverflow = await checkPageOverflow(custPage, '/request-tanker#schedule', vp.name);
        const schedScreenshot = path.join(EVIDENCE_DIR, `customer-scheduling-${vp.name}.png`);
        await custPage.screenshot({ path: schedScreenshot, fullPage: true });
        console.log(`  [/request-tanker#schedule] overflow=${schedOverflow.isOverflowing}`);
        if (schedOverflow.isOverflowing) {
          findings.push({ role: 'Customer', page: '/request-tanker#schedule', vp: vp.width, issue: 'Horizontal overflow', details: schedOverflow.overflowElements });
        }
      }

      // 3. Customer Orders & Tracking (/orders)
      await custPage.goto(`${BASE_URL}/orders`);
      await custPage.waitForTimeout(500);
      const ordersOverflow = await checkPageOverflow(custPage, '/orders', vp.name);
      const ordersScreenshot = path.join(EVIDENCE_DIR, `customer-orders-${vp.name}.png`);
      await custPage.screenshot({ path: ordersScreenshot, fullPage: true });
      console.log(`  [/orders] overflow=${ordersOverflow.isOverflowing} (${ordersOverflow.docWidth}px vs ${ordersOverflow.winWidth}px)`);
      if (ordersOverflow.isOverflowing) {
        findings.push({ role: 'Customer', page: '/orders', vp: vp.width, issue: 'Horizontal overflow', details: ordersOverflow.overflowElements });
      }
    }
    await custContext.close();

    // -------------------------------------------------------------
    // WORKFLOW 2: SUPPLIER / DRIVER (Queue, Orders, Details, Account)
    // -------------------------------------------------------------
    console.log('\n=== REVIEWING SUPPLIER / DRIVER WORKFLOWS ===');
    const suppContext = await browser.newContext();
    const suppPage = await suppContext.newPage();

    // Login as Supplier
    await suppPage.goto(`${BASE_URL}/login`);
    await suppPage.getByLabel('Phone Number or Legacy Email').fill(suppPhone);
    await suppPage.getByLabel('Password').fill(password);
    await suppPage.getByRole('button', { name: /Log In/i }).click();
    await suppPage.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });

    for (const vp of VIEWPORTS) {
      await suppPage.setViewportSize({ width: vp.width, height: vp.height });
      console.log(`\nSupplier checks at ${vp.width}px (${vp.name}):`);

      // 1. Supplier Console / Incoming Queue (/supplier)
      await suppPage.goto(`${BASE_URL}/supplier`);
      await suppPage.waitForTimeout(500);
      const suppConsoleOverflow = await checkPageOverflow(suppPage, '/supplier', vp.name);
      const suppConsoleScreenshot = path.join(EVIDENCE_DIR, `supplier-console-${vp.name}.png`);
      await suppPage.screenshot({ path: suppConsoleScreenshot, fullPage: true });
      console.log(`  [/supplier] overflow=${suppConsoleOverflow.isOverflowing} (${suppConsoleOverflow.docWidth}px vs ${suppConsoleOverflow.winWidth}px)`);
      if (suppConsoleOverflow.isOverflowing) {
        findings.push({ role: 'Supplier', page: '/supplier', vp: vp.width, issue: 'Horizontal overflow', details: suppConsoleOverflow.overflowElements });
      }

      // 2. Supplier Orders (/supplier/orders)
      await suppPage.goto(`${BASE_URL}/supplier/orders`);
      await suppPage.waitForTimeout(500);
      const suppOrdersOverflow = await checkPageOverflow(suppPage, '/supplier/orders', vp.name);
      const suppOrdersScreenshot = path.join(EVIDENCE_DIR, `supplier-orders-${vp.name}.png`);
      await suppPage.screenshot({ path: suppOrdersScreenshot, fullPage: true });
      console.log(`  [/supplier/orders] overflow=${suppOrdersOverflow.isOverflowing} (${suppOrdersOverflow.docWidth}px vs ${suppOrdersOverflow.winWidth}px)`);
      if (suppOrdersOverflow.isOverflowing) {
        findings.push({ role: 'Supplier', page: '/supplier/orders', vp: vp.width, issue: 'Horizontal overflow', details: suppOrdersOverflow.overflowElements });
      }

      // 3. Supplier Profile / Account (/account)
      await suppPage.goto(`${BASE_URL}/account`);
      await suppPage.waitForTimeout(500);
      const suppAccOverflow = await checkPageOverflow(suppPage, '/account', vp.name);
      const suppAccScreenshot = path.join(EVIDENCE_DIR, `supplier-account-${vp.name}.png`);
      await suppPage.screenshot({ path: suppAccScreenshot, fullPage: true });
      console.log(`  [/account (Supplier)] overflow=${suppAccOverflow.isOverflowing}`);
      if (suppAccOverflow.isOverflowing) {
        findings.push({ role: 'Supplier', page: '/account', vp: vp.width, issue: 'Horizontal overflow', details: suppAccOverflow.overflowElements });
      }
    }
    await suppContext.close();

    // -------------------------------------------------------------
    // WORKFLOW 3: ADMIN (Orders, Suppliers, Tankers, Account)
    // -------------------------------------------------------------
    console.log('\n=== REVIEWING ADMIN WORKFLOWS ===');
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    // Login as Admin
    await adminPage.goto(`${BASE_URL}/login`);
    await adminPage.getByLabel('Phone Number or Legacy Email').fill(adminEmail);
    await adminPage.getByLabel('Password').fill(adminPassword);
    await adminPage.getByRole('button', { name: /Log In/i }).click();
    await adminPage.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });

    for (const vp of VIEWPORTS) {
      await adminPage.setViewportSize({ width: vp.width, height: vp.height });
      console.log(`\nAdmin checks at ${vp.width}px (${vp.name}):`);

      // 1. Admin Orders Dashboard (/admin/orders)
      await adminPage.goto(`${BASE_URL}/admin/orders`);
      await adminPage.waitForTimeout(500);
      const adminOrdersOverflow = await checkPageOverflow(adminPage, '/admin/orders', vp.name);
      const adminOrdersScreenshot = path.join(EVIDENCE_DIR, `admin-orders-${vp.name}.png`);
      await adminPage.screenshot({ path: adminOrdersScreenshot, fullPage: true });
      console.log(`  [/admin/orders] overflow=${adminOrdersOverflow.isOverflowing} (${adminOrdersOverflow.docWidth}px vs ${adminOrdersOverflow.winWidth}px)`);
      if (adminOrdersOverflow.isOverflowing) {
        findings.push({ role: 'Admin', page: '/admin/orders', vp: vp.width, issue: 'Horizontal overflow', details: adminOrdersOverflow.overflowElements });
      }

      // 2. Admin Suppliers Management (/admin/suppliers)
      await adminPage.goto(`${BASE_URL}/admin/suppliers`);
      await adminPage.waitForTimeout(500);
      const adminSuppOverflow = await checkPageOverflow(adminPage, '/admin/suppliers', vp.name);
      const adminSuppScreenshot = path.join(EVIDENCE_DIR, `admin-suppliers-${vp.name}.png`);
      await adminPage.screenshot({ path: adminSuppScreenshot, fullPage: true });
      console.log(`  [/admin/suppliers] overflow=${adminSuppOverflow.isOverflowing} (${adminSuppOverflow.docWidth}px vs ${adminSuppOverflow.winWidth}px)`);
      if (adminSuppOverflow.isOverflowing) {
        findings.push({ role: 'Admin', page: '/admin/suppliers', vp: vp.width, issue: 'Horizontal overflow', details: adminSuppOverflow.overflowElements });
      }

      // 3. Admin Tankers Management (/admin/tankers)
      await adminPage.goto(`${BASE_URL}/admin/tankers`);
      await adminPage.waitForTimeout(500);
      const adminTankersOverflow = await checkPageOverflow(adminPage, '/admin/tankers', vp.name);
      const adminTankersScreenshot = path.join(EVIDENCE_DIR, `admin-tankers-${vp.name}.png`);
      await adminPage.screenshot({ path: adminTankersScreenshot, fullPage: true });
      console.log(`  [/admin/tankers] overflow=${adminTankersOverflow.isOverflowing} (${adminTankersOverflow.docWidth}px vs ${adminTankersOverflow.winWidth}px)`);
      if (adminTankersOverflow.isOverflowing) {
        findings.push({ role: 'Admin', page: '/admin/tankers', vp: vp.width, issue: 'Horizontal overflow', details: adminTankersOverflow.overflowElements });
      }

      // 4. Admin Account & Password Reset (/account)
      await adminPage.goto(`${BASE_URL}/account`);
      await adminPage.waitForTimeout(500);
      const adminAccOverflow = await checkPageOverflow(adminPage, '/account', vp.name);
      const adminAccScreenshot = path.join(EVIDENCE_DIR, `admin-account-${vp.name}.png`);
      await adminPage.screenshot({ path: adminAccScreenshot, fullPage: true });
      console.log(`  [/account (Admin)] overflow=${adminAccOverflow.isOverflowing}`);
      if (adminAccOverflow.isOverflowing) {
        findings.push({ role: 'Admin', page: '/account', vp: vp.width, issue: 'Horizontal overflow', details: adminAccOverflow.overflowElements });
      }
    }
    await adminContext.close();

  } finally {
    await browser.close();

    // Scoped cleanup
    console.log('\n--- Cleaning up UI review test records ---');
    try {
      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: `
          DELETE FROM customer_profiles WHERE "userId" = '${custUserId}';
          DELETE FROM supplier_profiles WHERE "userId" = '${suppUserId}';
          DELETE FROM users WHERE id IN ('${custUserId}', '${suppUserId}');
        `,
        encoding: 'utf8',
      });
      const postUsers = getBaselineUserCount();
      console.log(`Cleanup complete. Baseline: ${baselineUsers}, Post-cleanup: ${postUsers}`);
    } catch (e) {
      console.error('Cleanup error:', e.message);
    }
  }

  console.log('\n======================================================================');
  console.log(`>>> UI REVIEW FINDINGS SUMMARY (${findings.length} issues detected) <<<`);
  console.log('======================================================================');
  console.log(JSON.stringify(findings, null, 2));
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'findings.json'), JSON.stringify(findings, null, 2));
})();
