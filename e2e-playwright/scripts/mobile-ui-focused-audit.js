const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE_URL = 'http://localhost:3101';
const API_URL = 'http://localhost:4101';
const EVIDENCE_DIR = path.resolve(__dirname, '..', '..', 'screenshots', 'mobile-ui-audit-20261023');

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

async function analyzePage(page, screenName, vpName) {
  return await page.evaluate(({ screenName, vpName }) => {
    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    const bodyWidth = document.body.scrollWidth;
    const isOverflowing = docWidth > winWidth + 1 || bodyWidth > winWidth + 1;

    // 1. Elements causing horizontal overflow
    const overflowElements = [];
    if (isOverflowing) {
      const all = document.querySelectorAll('*');
      for (const el of all) {
        const rect = el.getBoundingClientRect();
        if (rect.right > winWidth + 1 && rect.width > 0) {
          overflowElements.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || undefined,
            className: (el.className || '').toString().slice(0, 100),
            right: Math.round(rect.right),
            winWidth,
          });
          if (overflowElements.length >= 8) break;
        }
      }
    }

    // 2. Interactive controls under 44x44 px touch target standard
    const smallTargets = [];
    const interactiveElements = document.querySelectorAll(
      'button:not([hidden]):not([disabled]), a[href]:not([hidden]), a[role="button"]:not([hidden]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), [role="switch"], [role="button"]'
    );

    for (const el of interactiveElements) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);

      // Skip elements that are genuinely invisible or zero-sized
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        continue;
      }

      // Check if either dimension is less than 44px
      if (rect.width < 44 || rect.height < 44) {
        const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.value || '').trim().slice(0, 40);
        smallTargets.push({
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute('type') || undefined,
          text: text || el.tagName.toLowerCase(),
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
          className: (el.className || '').toString().slice(0, 80),
        });
      }
    }

    // 3. Text clipping / overflow detection
    const clippedText = [];
    const textNodes = document.querySelectorAll('h1, h2, h3, h4, h5, p, span, label, div');
    for (const node of textNodes) {
      if (node.children.length === 0 && (node.textContent || '').trim().length > 0) {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const style = window.getComputedStyle(node);
          if (style.overflow === 'hidden' && style.textOverflow !== 'ellipsis') {
            if (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1) {
              clippedText.push({
                tag: node.tagName.toLowerCase(),
                text: (node.textContent || '').trim().slice(0, 50),
                scrollWidth: node.scrollWidth,
                clientWidth: node.clientWidth,
              });
              if (clippedText.length >= 5) break;
            }
          }
        }
      }
    }

    // 4. Map interaction check
    let mapStatus = 'none';
    const mapContainer = document.querySelector('.leaflet-container, #map, [data-testid="map-container"]');
    if (mapContainer) {
      const mRect = mapContainer.getBoundingClientRect();
      mapStatus = mRect.width > 0 && mRect.height > 100 ? 'valid' : 'too_small_or_hidden';
    }

    return {
      screenName,
      vpName,
      winWidth,
      docWidth,
      isOverflowing,
      overflowElements,
      smallTargets,
      smallTargetCount: smallTargets.length,
      clippedText,
      mapStatus,
    };
  }, { screenName, vpName });
}

(async () => {
  if (!fs.existsSync(EVIDENCE_DIR)) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  }

  const baselineUsers = getBaselineUserCount();
  console.log(`Baseline database user count: ${baselineUsers}`);

  const runSeed = `${Date.now()}`.slice(-6);
  const password = 'UiAuditPass123!';
  const custPhone = `+9196${runSeed}11`.slice(0, 13);
  const suppPhone = `+9186${runSeed}22`.slice(0, 13);
  const adminEmail = 'tempadmin@e2e.test';
  const adminPassword = 'TempAdmin!9a68c86a9edfbca5';

  console.log('Registering Customer and Supplier for focused UI review...');
  const regCustRes = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `Audit Cust ${runSeed}`, phone: custPhone, password, role: 'CUSTOMER' }),
  });
  const regCustJson = await regCustRes.json();
  const custUserId = regCustJson.data?.user?.id;

  const regSuppRes = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `Audit Supp ${runSeed}`, businessName: `Fleet Audit ${runSeed}`, phone: suppPhone, password, role: 'SUPPLIER' }),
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

  const allFindings = [];

  try {
    // =========================================================================
    // 1. CUSTOMER WORKFLOWS (Booking, Wizard, Scheduling, Orders, Account)
    // =========================================================================
    console.log('\n========================================');
    console.log('=== REVIEWING CUSTOMER WORKFLOWS ===');
    console.log('========================================');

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
      console.log(`\n--- Customer at ${vp.width}px (${vp.name}) ---`);

      // 1.1 Booking Step 1: Location & Map (/request-tanker)
      await custPage.goto(`${BASE_URL}/request-tanker`);
      await custPage.waitForSelector('main, #main-content, form, h3', { timeout: 15000 });
      await custPage.waitForTimeout(600);

      const bookStep1 = await analyzePage(custPage, 'customer-booking-step1', vp.name);
      await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-booking-step1-${vp.name}.png`), fullPage: true });
      console.log(`  [Booking Step 1] overflow=${bookStep1.isOverflowing}, smallTargets=${bookStep1.smallTargetCount}, map=${bookStep1.mapStatus}`);
      allFindings.push({ role: 'Customer', screen: 'Booking Step 1 (Location)', vp: vp.width, ...bookStep1 });

      // Click on map to set a location
      const mapEl = custPage.locator('.leaflet-container, #map').first();
      if (await mapEl.isVisible()) {
        await mapEl.click({ position: { x: Math.min(150, vp.width / 2), y: 150 } });
        await custPage.waitForTimeout(600);
      }

      // Confirm location to proceed to Step 2
      const confirmLocBtn = custPage.getByRole('button', { name: /Confirm this location/i });
      if (await confirmLocBtn.isVisible() && await confirmLocBtn.isEnabled()) {
        await confirmLocBtn.click();
        await custPage.waitForTimeout(600);

        // 1.2 Booking Step 2: Tanker & Water
        const bookStep2 = await analyzePage(custPage, 'customer-booking-step2', vp.name);
        await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-booking-step2-${vp.name}.png`), fullPage: true });
        console.log(`  [Booking Step 2] overflow=${bookStep2.isOverflowing}, smallTargets=${bookStep2.smallTargetCount}`);
        allFindings.push({ role: 'Customer', screen: 'Booking Step 2 (Tanker & Water)', vp: vp.width, ...bookStep2 });

        // Select first water type and capacity if available
        const waterTab = custPage.locator('button:has-text("Potable"), button:has-text("Drinking")').first();
        if (await waterTab.isVisible()) await waterTab.click();
        const capCard = custPage.locator('button:has-text("6000"), button:has-text("6,000")').first();
        if (await capCard.isVisible()) await capCard.click();
        await custPage.waitForTimeout(400);

        // Advance to Step 3: Timing & Scheduling
        const nextStepBtn = custPage.getByRole('button', { name: /Next Step/i });
        if (await nextStepBtn.isVisible() && await nextStepBtn.isEnabled()) {
          await nextStepBtn.click();
          await custPage.waitForTimeout(600);

          // Click Schedule Delivery radio
          const schedRadio = custPage.locator('label:has-text("Schedule Delivery")').first();
          if (await schedRadio.isVisible()) {
            await schedRadio.click();
            await custPage.waitForTimeout(500);
          }

          const bookStep3 = await analyzePage(custPage, 'customer-booking-step3-schedule', vp.name);
          await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-booking-step3-schedule-${vp.name}.png`), fullPage: true });
          console.log(`  [Booking Step 3 - Schedule] overflow=${bookStep3.isOverflowing}, smallTargets=${bookStep3.smallTargetCount}`);
          allFindings.push({ role: 'Customer', screen: 'Booking Step 3 (Preferences & Schedule)', vp: vp.width, ...bookStep3 });
        }
      }

      // 1.3 Orders List (/orders - Orders Tab)
      await custPage.goto(`${BASE_URL}/orders`);
      await custPage.waitForTimeout(600);
      const ordersTab = await analyzePage(custPage, 'customer-orders-tab', vp.name);
      await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-orders-tab-${vp.name}.png`), fullPage: true });
      console.log(`  [Orders Tab] overflow=${ordersTab.isOverflowing}, smallTargets=${ordersTab.smallTargetCount}`);
      allFindings.push({ role: 'Customer', screen: 'Orders Tab', vp: vp.width, ...ordersTab });

      // 1.4 Scheduled Deliveries Tab (/orders?tab=scheduled)
      const schedTabBtn = custPage.getByRole('button', { name: /Scheduled Deliveries/i }).first();
      if (await schedTabBtn.isVisible()) {
        await schedTabBtn.click();
        await custPage.waitForTimeout(600);
        const schedTab = await analyzePage(custPage, 'customer-scheduled-tab', vp.name);
        await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-scheduled-tab-${vp.name}.png`), fullPage: true });
        console.log(`  [Scheduled Tab] overflow=${schedTab.isOverflowing}, smallTargets=${schedTab.smallTargetCount}`);
        allFindings.push({ role: 'Customer', screen: 'Scheduled Deliveries Tab', vp: vp.width, ...schedTab });
      }

      // 1.5 Customer Account (/account)
      await custPage.goto(`${BASE_URL}/account`);
      await custPage.waitForTimeout(600);
      const custAccount = await analyzePage(custPage, 'customer-account', vp.name);
      await custPage.screenshot({ path: path.join(EVIDENCE_DIR, `customer-account-${vp.name}.png`), fullPage: true });
      console.log(`  [Customer Profile] overflow=${custAccount.isOverflowing}, smallTargets=${custAccount.smallTargetCount}`);
      allFindings.push({ role: 'Customer', screen: 'Customer Profile', vp: vp.width, ...custAccount });
    }
    await custContext.close();

    // =========================================================================
    // 2. SUPPLIER / DRIVER WORKFLOWS (Queue, Active Orders, Profile)
    // =========================================================================
    console.log('\n=============================================');
    console.log('=== REVIEWING SUPPLIER / DRIVER WORKFLOWS ===');
    console.log('=============================================');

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
      console.log(`\n--- Supplier at ${vp.width}px (${vp.name}) ---`);

      // 2.1 Supplier Dispatch Console (/supplier)
      await suppPage.goto(`${BASE_URL}/supplier`);
      await suppPage.waitForTimeout(600);
      const suppConsole = await analyzePage(suppPage, 'supplier-console', vp.name);
      await suppPage.screenshot({ path: path.join(EVIDENCE_DIR, `supplier-console-${vp.name}.png`), fullPage: true });
      console.log(`  [Supplier Console] overflow=${suppConsole.isOverflowing}, smallTargets=${suppConsole.smallTargetCount}`);
      allFindings.push({ role: 'Supplier', screen: 'Supplier Console', vp: vp.width, ...suppConsole });

      // 2.2 Supplier Orders Queue (/supplier/orders)
      await suppPage.goto(`${BASE_URL}/supplier/orders`);
      await suppPage.waitForTimeout(600);
      const suppOrders = await analyzePage(suppPage, 'supplier-orders', vp.name);
      await suppPage.screenshot({ path: path.join(EVIDENCE_DIR, `supplier-orders-${vp.name}.png`), fullPage: true });
      console.log(`  [Supplier Orders] overflow=${suppOrders.isOverflowing}, smallTargets=${suppOrders.smallTargetCount}`);
      allFindings.push({ role: 'Supplier', screen: 'Supplier Orders Queue', vp: vp.width, ...suppOrders });

      // 2.3 Supplier Profile (/account)
      await suppPage.goto(`${BASE_URL}/account`);
      await suppPage.waitForTimeout(600);
      const suppAccount = await analyzePage(suppPage, 'supplier-account', vp.name);
      await suppPage.screenshot({ path: path.join(EVIDENCE_DIR, `supplier-account-${vp.name}.png`), fullPage: true });
      console.log(`  [Supplier Profile] overflow=${suppAccount.isOverflowing}, smallTargets=${suppAccount.smallTargetCount}`);
      allFindings.push({ role: 'Supplier', screen: 'Supplier Profile', vp: vp.width, ...suppAccount });
    }
    await suppContext.close();

    // =========================================================================
    // 3. ADMIN WORKFLOWS (Orders, Suppliers, Tankers, Profile)
    // =========================================================================
    console.log('\n======================================');
    console.log('=== REVIEWING ADMIN WORKFLOWS ===');
    console.log('======================================');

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
      console.log(`\n--- Admin at ${vp.width}px (${vp.name}) ---`);

      // 3.1 Admin Orders Dashboard (/admin/orders)
      await adminPage.goto(`${BASE_URL}/admin/orders`);
      await adminPage.waitForTimeout(600);
      const adminOrders = await analyzePage(adminPage, 'admin-orders', vp.name);
      await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, `admin-orders-${vp.name}.png`), fullPage: true });
      console.log(`  [Admin Orders] overflow=${adminOrders.isOverflowing}, smallTargets=${adminOrders.smallTargetCount}`);
      allFindings.push({ role: 'Admin', screen: 'Admin Orders Dashboard', vp: vp.width, ...adminOrders });

      // 3.2 Admin Suppliers Verification (/admin/suppliers)
      await adminPage.goto(`${BASE_URL}/admin/suppliers`);
      await adminPage.waitForTimeout(600);
      const adminSuppliers = await analyzePage(adminPage, 'admin-suppliers', vp.name);
      await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, `admin-suppliers-${vp.name}.png`), fullPage: true });
      console.log(`  [Admin Suppliers] overflow=${adminSuppliers.isOverflowing}, smallTargets=${adminSuppliers.smallTargetCount}`);
      allFindings.push({ role: 'Admin', screen: 'Admin Suppliers Management', vp: vp.width, ...adminSuppliers });

      // 3.3 Admin Tankers Fleet Management (/admin/tankers)
      await adminPage.goto(`${BASE_URL}/admin/tankers`);
      await adminPage.waitForTimeout(600);
      const adminTankers = await analyzePage(adminPage, 'admin-tankers', vp.name);
      await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, `admin-tankers-${vp.name}.png`), fullPage: true });
      console.log(`  [Admin Tankers] overflow=${adminTankers.isOverflowing}, smallTargets=${adminTankers.smallTargetCount}`);
      allFindings.push({ role: 'Admin', screen: 'Admin Tankers Management', vp: vp.width, ...adminTankers });

      // 3.4 Admin Profile (/account)
      await adminPage.goto(`${BASE_URL}/account`);
      await adminPage.waitForTimeout(600);
      const adminAccount = await analyzePage(adminPage, 'admin-account', vp.name);
      await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, `admin-account-${vp.name}.png`), fullPage: true });
      console.log(`  [Admin Profile] overflow=${adminAccount.isOverflowing}, smallTargets=${adminAccount.smallTargetCount}`);
      allFindings.push({ role: 'Admin', screen: 'Admin Profile', vp: vp.width, ...adminAccount });
    }
    await adminContext.close();

  } finally {
    await browser.close();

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

  // Summary aggregation
  const overflowIssues = allFindings.filter(f => f.isOverflowing);
  const smallTargetIssues = [];
  const targetMap = new Map();

  for (const f of allFindings) {
    for (const t of f.smallTargets) {
      const key = `${f.role} | ${f.screen} | ${t.text} (${t.tag})`;
      if (!targetMap.has(key)) {
        targetMap.set(key, {
          role: f.role,
          screen: f.screen,
          tag: t.tag,
          text: t.text,
          dimensions: `${t.width} x ${t.height} px`,
          viewports: [f.vp],
          className: t.className,
        });
      } else {
        const existing = targetMap.get(key);
        if (!existing.viewports.includes(f.vp)) existing.viewports.push(f.vp);
      }
    }
  }

  const uniqueSmallTargets = Array.from(targetMap.values());

  const summary = {
    totalScreensAudited: allFindings.length,
    horizontalOverflows: overflowIssues.length,
    overflowDetails: overflowIssues,
    uniqueSmallTouchTargetsCount: uniqueSmallTargets.length,
    uniqueSmallTouchTargets: uniqueSmallTargets,
  };

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'findings.json'), JSON.stringify(summary, null, 2));

  console.log('\n======================================================================');
  console.log(`>>> MOBILE UI AUDIT SUMMARY <<<`);
  console.log(`Total Screens Checked: ${allFindings.length}`);
  console.log(`Horizontal Overflows: ${overflowIssues.length}`);
  console.log(`Unique Touch Targets Under 44x44px: ${uniqueSmallTargets.length}`);
  console.log('======================================================================');
  uniqueSmallTargets.forEach((t, i) => {
    console.log(`${i + 1}. [${t.role}] ${t.screen} -> "${t.text}" (${t.dimensions}) at viewports: ${t.viewports.join(', ')}px`);
  });
})();
