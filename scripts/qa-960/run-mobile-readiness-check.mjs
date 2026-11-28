import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
const { chromium } = playwright;
import { FixtureTracker, sql, getCounts, BASELINE } from "./fixture-helper.mjs";

export const READINESS_RUN_ID = "mobile-release-readiness-20261102-1640";
export const ARTIFACTS_DIR = path.resolve("artifacts", READINESS_RUN_ID);
export const SCREENSHOTS_DIR = path.join(ARTIFACTS_DIR, "screenshots");

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

export const WEB_BASE = "http://localhost:3101";
export const API_BASE = "http://localhost:4101";

function generateSyntheticPhone() {
  const digits = `${Date.now()}${crypto.randomInt(100, 999)}`.slice(-9);
  return `+919${digits}`;
}

async function apiCall(method, endpoint, body = null, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function runMobileTests() {
  console.log("=================================================================");
  console.log(`Starting NWS Mobile Release Readiness Verification (${READINESS_RUN_ID})`);
  console.log("=================================================================");

  const baselineBefore = getCounts();
  console.log("Pre-test DB counts:", baselineBefore);

  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const testLogs = [];
  function log(msg) {
    const l = `[${new Date().toISOString()}] ${msg}`;
    console.log(l);
    testLogs.push(l);
  }

  try {
    // 1. Test Standalone Mobile Shell on Android Viewport (360x800)
    log("Checking standalone mobile shell on Android (360x800)...");
    const androidCtx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      isMobile: true,
      hasTouch: true,
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    });
    const androidPage = await androidCtx.newPage();
    const shellFilePath = path.resolve("web/mobile-shell/index.html");
    await androidPage.goto(`file://${shellFilePath.replace(/\\/g, "/")}`, { waitUntil: "domcontentloaded" });

    const androidTitle = await androidPage.title();
    const androidHasBrand = (await androidPage.getByText("Nirmala Water Supplier").count()) > 0;
    const androidHasPermissions = (await androidPage.getByText("Delivery Location (GPS)").count()) > 0;
    const androidHasHelpline = (await androidPage.getByText("+91 80 4567 8900").count()) > 0;

    log(`Android shell assertions: title='${androidTitle}', brand=${androidHasBrand}, permissions=${androidHasPermissions}, helpline=${androidHasHelpline}`);

    const androidScreenshot = path.join(SCREENSHOTS_DIR, "mobile-shell-android-360x800.png");
    await androidPage.screenshot({ path: androidScreenshot, fullPage: true });
    await androidCtx.close();

    // 2. Test Standalone Mobile Shell on iOS Viewport (390x844)
    log("Checking standalone mobile shell on iOS iPhone (390x844)...");
    const iosCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    });
    const iosPage = await iosCtx.newPage();
    await iosPage.goto(`file://${shellFilePath.replace(/\\/g, "/")}`, { waitUntil: "domcontentloaded" });

    const iosTitle = await iosPage.title();
    const iosScreenshot = path.join(SCREENSHOTS_DIR, "mobile-shell-iphone-390x844.png");
    await iosPage.screenshot({ path: iosScreenshot, fullPage: true });
    await iosCtx.close();

    // 3. Test Location Permission & Pinpoint UI in Web App on Mobile Viewport
    log("Checking mobile address & location pinpoint UI on live stack...");
    const tracker = new FixtureTracker("mobreadiness");
    try {
      const phone = generateSyntheticPhone();
      const pwd = "Password!2026";
      const reg = await apiCall("POST", "/api/auth/register", {
        name: "Mobile Readiness Tester",
        phone,
        password: pwd,
        role: "CUSTOMER",
      });
      const userId = reg.data?.data?.user?.id;
      const token = reg.data?.data?.accessToken;
      if (userId) tracker.trackUser(userId);

      const appCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        permissions: ["geolocation"],
        geolocation: { latitude: 12.9716, longitude: 77.5946 },
      });
      const appPage = await appCtx.newPage();

      // Sign in
      await appPage.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
      await appPage.getByLabel("Phone Number or Legacy Email").fill(phone);
      await appPage.getByLabel("Password").fill(pwd);
      await appPage.getByRole("button", { name: /log in/i }).click();
      await appPage.waitForURL("**/orders**", { timeout: 15000 });

      // Request Tanker Page
      await appPage.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
      await appPage.waitForTimeout(1000);

      const reqScreenshot = path.join(SCREENSHOTS_DIR, "mobile-request-tanker-location-ui.png");
      await appPage.screenshot({ path: reqScreenshot, fullPage: false });

      // Test Location Map Pin Picker / Address creation
      const addrRes = await apiCall(
        "POST",
        "/api/addresses",
        {
          label: "Mobile Test Site",
          formattedAddress: "MG Road 50, Bangalore",
          latitude: 12.9716,
          longitude: 77.5946,
        },
        token
      );
      if (addrRes.data?.data?.id) {
        tracker.trackAddress(addrRes.data.data.id);
      }

      await appPage.reload({ waitUntil: "domcontentloaded" });
      await appPage.waitForTimeout(1000);

      const addrScreenshot = path.join(SCREENSHOTS_DIR, "mobile-address-location-pinpoint.png");
      await appPage.screenshot({ path: addrScreenshot, fullPage: false });

      await appCtx.close();
    } finally {
      await tracker.cleanup();
    }

    const baselineAfter = getCounts();
    console.log("Post-test DB counts:", baselineAfter);

    return {
      baselineBefore,
      baselineAfter,
      testLogs,
      screenshots: [
        "mobile-shell-android-360x800.png",
        "mobile-shell-iphone-390x844.png",
        "mobile-request-tanker-location-ui.png",
        "mobile-address-location-pinpoint.png",
      ],
    };
  } finally {
    await browser.close();
  }
}

export { runMobileTests };
