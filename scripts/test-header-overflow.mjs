import playwright from "../e2e-playwright/node_modules/playwright/index.js";

const { chromium } = playwright;
const viewports = [320, 360, 375, 390, 430, 768, 1024, 1440];

async function testHeader() {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log("Testing Public Header across viewports on http://localhost:3101/ ...");
  let allPassed = true;

  for (const w of viewports) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto("http://localhost:3101/", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const headerWidth = await page.evaluate(() => {
      const h = document.querySelector("header");
      return h ? h.scrollWidth : 0;
    });

    const loginVisible = await page.locator('header a[href*="/login"]').isVisible();
    const registerVisible = await page.locator('header a[href*="/register"]').isVisible();
    const langVisible = await page.locator('header select[id="site-language"]').isVisible();

    const ok = scrollWidth <= w && headerWidth <= w && loginVisible && registerVisible && langVisible;
    if (!ok) allPassed = false;

    console.log(`Viewport ${w}px: scrollWidth=${scrollWidth} (viewport=${w}), headerWidth=${headerWidth}, Login=${loginVisible}, SignUp=${registerVisible}, Lang=${langVisible} -> ${ok ? "PASS" : "FAIL"}`);
  }

  // Also test signed-in ops header (supplier/admin)
  console.log("\nTesting Operations Header on http://localhost:3101/login ...");
  await page.goto("http://localhost:3101/login#credentials");
  await page.locator('input[type="text"]').fill("+919457756571");
  await page.locator('input[type="password"]').fill("Password!2026");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForTimeout(1000);

  // Navigate to /supplier (or /admin)
  await page.goto("http://localhost:3101/supplier");
  for (const w of [320, 360, 390, 1440]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(200);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const headerWidth = await page.evaluate(() => document.querySelector("header")?.scrollWidth ?? 0);
    console.log(`Ops Header ${w}px: scrollWidth=${scrollWidth}, headerWidth=${headerWidth} -> ${scrollWidth <= w ? "PASS" : "FAIL"}`);
  }

  await browser.close();
  console.log(`\nOverall Header Overflow Test: ${allPassed ? "PASSED" : "FAILED"}`);
}

testHeader().catch(console.error);
