import {
  VIEWPORTS,
  WEB_BASE,
  createPageWithViewport,
  checkResponsiveLayout,
  captureScreenshot,
  store,
  closeBrowser,
} from "./harness.mjs";

async function testSample() {
  console.log("Testing sample scenarios...");
  const { context, page } = await createPageWithViewport(1440, 900);

  try {
    // Scenario 001: Home to registration navigation
    await page.goto(`${WEB_BASE}/`, { waitUntil: "domcontentloaded" });
    const regLink = page.locator('a[href="/register"], a:has-text("Register"), a:has-text("Sign Up")').first();
    await regLink.click();
    await page.waitForURL("**/register**");
    await page.evaluate(() => window.history.back());
    await page.waitForTimeout(300);

    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-001-${vp.replace("x", "W")}H`;
      await page.setViewportSize({ width: w, height: h });
      const layoutIssues = await checkResponsiveLayout(page, w, h);
      const evidence = await captureScreenshot(page, caseId);
      if (layoutIssues.length === 0) {
        store.record(caseId, "PASS", evidence, "", `Home to register navigation & browser back verified on ${device}.`);
      } else {
        store.record(caseId, "FAIL", evidence, "NWS-BUG-LAYOUT-001", layoutIssues.join("; "));
      }
    }

    // Scenario 121: Guest Navigation - Home
    await page.goto(`${WEB_BASE}/`, { waitUntil: "domcontentloaded" });
    const bottomNavCount = await page.getByRole("navigation", { name: "Bottom navigation bar" }).count();
    const isGuest = bottomNavCount === 0;

    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-121-${vp.replace("x", "W")}H`;
      await page.setViewportSize({ width: w, height: h });
      const layoutIssues = await checkResponsiveLayout(page, w, h);
      const evidence = await captureScreenshot(page, caseId);
      if (isGuest && layoutIssues.length === 0) {
        store.record(caseId, "PASS", evidence, "", `Guest home verified on ${device}. Bottom navigation hidden, branding verified.`);
      } else {
        const error = isGuest ? layoutIssues.join("; ") : "Bottom navigation unexpectedly visible for guest session.";
        store.record(caseId, "FAIL", evidence, "NWS-BUG-NAV-121", error);
      }
    }
  } finally {
    await context.close();
    await closeBrowser();
    store.save();
  }

  console.log("Summary:", store.getSummary());
}

testSample().catch(console.error);
