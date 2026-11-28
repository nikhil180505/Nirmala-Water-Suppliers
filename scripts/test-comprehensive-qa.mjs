import playwright from "../e2e-playwright/node_modules/playwright/index.js";

const { chromium } = playwright;
const viewports = [320, 360, 375, 390, 430, 768, 1024, 1440];

async function runQa() {
  console.log("=== NWS Comprehensive QA Verification Suite ===");
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext();
  const page = await context.newPage();

  let headerPassed = true;
  let opsHeaderPassed = true;
  let recoveryPassed = true;

  // --- 1. Public Header Across Viewports ---
  console.log("\n[1] Testing Public Header Across Viewports (Zero Scroll, Touch Targets >= 44px)...");
  for (const w of viewports) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto("http://localhost:3101/", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(400);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const headerWidth = await page.evaluate(() => document.querySelector("header")?.scrollWidth ?? 0);

    const loginEl = page.locator('header a[href*="/login"]');
    const registerEl = page.locator('header a[href*="/register"]');
    const langEl = page.locator('header select#site-language');

    const loginVis = await loginEl.isVisible();
    const regVis = await registerEl.isVisible();
    const langVis = await langEl.isVisible();

    const loginBox = loginVis ? await loginEl.boundingBox() : null;
    const regBox = regVis ? await registerEl.boundingBox() : null;

    const loginTouchOk = loginBox ? loginBox.height >= 43.5 && loginBox.width >= 43.5 : false;
    const regTouchOk = regBox ? regBox.height >= 43.5 && regBox.width >= 43.5 : false;

    const ok = scrollWidth <= w && headerWidth <= w && loginVis && regVis && langVis && loginTouchOk && regTouchOk;
    if (!ok) headerPassed = false;

    console.log(
      `Viewport ${w}px: scroll=${scrollWidth}/${w}, hdr=${headerWidth}, Login=${loginVis} (${loginBox ? Math.round(loginBox.width) + "x" + Math.round(loginBox.height) : "none"}), SignUp=${regVis} (${regBox ? Math.round(regBox.width) + "x" + Math.round(regBox.height) : "none"}), Lang=${langVis} -> ${ok ? "PASS" : "FAIL"}`
    );
  }

  // --- 2. Operations Header Across Viewports ---
  console.log("\n[2] Testing Operations Header Across Viewports (Supplier Portal)...");
  await page.goto("http://localhost:3101/login#credentials", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  // Sign in as existing supplier
  await page.locator('input[autocomplete="username"]').fill("+919457756571");
  await page.locator('input[autocomplete="current-password"]').fill("Password!2026");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForTimeout(1500);

  await page.goto("http://localhost:3101/supplier", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  for (const w of [320, 360, 375, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(300);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const headerWidth = await page.evaluate(() => document.querySelector("header")?.scrollWidth ?? 0);
    const ok = scrollWidth <= w && headerWidth <= w;
    if (!ok) opsHeaderPassed = false;

    console.log(`Ops Header ${w}px: scrollWidth=${scrollWidth}/${w}, headerWidth=${headerWidth} -> ${ok ? "PASS" : "FAIL"}`);
  }

  // --- 3. WhatsApp Password Recovery Flow ---
  console.log("\n[3] Testing WhatsApp Password Recovery Flow...");
  // Clear cookies to log out
  await context.clearCookies();
  await page.goto("http://localhost:3101/login#credentials", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  const forgotBtn = page.getByRole("button", { name: /forgot password/i });
  const forgotBtnVis = await forgotBtn.isVisible();
  console.log(`"Forgot password?" button visible: ${forgotBtnVis}`);

  if (forgotBtnVis) {
    await forgotBtn.click();
    await page.waitForTimeout(400);

    const modal = page.locator('div[role="dialog"][aria-labelledby="recovery-modal-title"]');
    const modalVis = await modal.isVisible();
    console.log(`Recovery Modal opened: ${modalVis}`);

    const modalHeading = await page.locator("#recovery-modal-title").innerText();
    console.log(`Modal Heading: "${modalHeading}"`);

    // Verify phone input or unavailable banner
    const phoneInput = modal.locator('input[type="tel"]');
    const unavailableBanner = modal.getByText(/WhatsApp Service Currently Unavailable/i);

    const hasPhone = await phoneInput.isVisible();
    const hasUnavailable = await unavailableBanner.isVisible();

    console.log(`State: Phone Input=${hasPhone}, Truthful Unavailable Banner=${hasUnavailable}`);
    if (!modalVis || (!hasPhone && !hasUnavailable)) {
      recoveryPassed = false;
    }
  } else {
    recoveryPassed = false;
  }

  await browser.close();

  console.log("\n=== QA VERIFICATION SUMMARY ===");
  console.log(`Public Header Overflow & Touch Targets: ${headerPassed ? "PASSED" : "FAILED"}`);
  console.log(`Operations Header Compact Display:      ${opsHeaderPassed ? "PASSED" : "FAILED"}`);
  console.log(`WhatsApp Password Recovery Interface:   ${recoveryPassed ? "PASSED" : "FAILED"}`);
}

runQa().catch(console.error);
