import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
import bcrypt from "../../backend/node_modules/bcryptjs/index.js";
import { sql, getCounts, BASELINE, FixtureTracker, API_BASE, WEB_BASE } from "./fixture-helper.mjs";

const { chromium } = playwright;

const RUN_DIR = path.resolve("artifacts/nws-product-audit-20261102-1810");
const SCREENSHOTS_DIR = path.join(RUN_DIR, "screenshots");

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

async function main() {
  console.log("=== Starting Evidence Capture for NWS Product & Release Audit ===");
  const initialCounts = getCounts();
  console.log("Initial database counts:", initialCounts);

  // Check trigger status
  const triggerRes = sql(`SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'tanker_approval_history_append_only';`);
  console.log("Trigger status:\n", triggerRes);

  // Retrieve an active tanker
  const tankerRaw = sql(`SELECT id, "registrationNumber" FROM tankers WHERE status = 'ACTIVE' LIMIT 1;`);
  console.log("Active tanker sample:\n", tankerRaw);
  const tankerMatch = tankerRaw.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  const tankerId = tankerMatch ? tankerMatch[1] : null;

  // Retrieve an order
  const orderRaw = sql(`SELECT id, "orderNumber", status FROM orders ORDER BY "createdAt" DESC LIMIT 1;`);
  console.log("Order sample:\n", orderRaw);
  const orderMatch = orderRaw.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  const orderId = orderMatch ? orderMatch[1] : null;

  const tracker = new FixtureTracker("audit");
  let browser = null;

  try {
    // Create temporary customer, supplier, and admin for browser session
    const custId = crypto.randomUUID();
    const suppId = crypto.randomUUID();
    const adminId = crypto.randomUUID();
    const custPhone = "9988770001";
    const suppPhone = "9988770002";
    const adminPhone = "9988770003";
    const custEmail = `audit.cust.${custId.slice(0, 8)}@nws.test`;
    const suppEmail = `audit.supp.${suppId.slice(0, 8)}@nws.test`;
    const adminEmail = `audit.admin.${adminId.slice(0, 8)}@nws.test`;
    const pwd = "AuditSecurePass!2026";
    const hash = bcrypt.hashSync(pwd, 10);

    sql(`
      INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt")
      VALUES 
        ('${custId}', '${custPhone}', '${custEmail}', '${hash}', 'CUSTOMER', 'ACTIVE', NOW(), NOW()),
        ('${suppId}', '${suppPhone}', '${suppEmail}', '${hash}', 'SUPPLIER', 'ACTIVE', NOW(), NOW()),
        ('${adminId}', '${adminPhone}', '${adminEmail}', '${hash}', 'ADMIN', 'ACTIVE', NOW(), NOW());
    `);
    tracker.trackUser(custId);
    tracker.trackUser(suppId);
    tracker.trackUser(adminId);

    // Create customer profile
    const custProfId = crypto.randomUUID();
    sql(`
      INSERT INTO customer_profiles ("id", "userId", "name", "createdAt", "updatedAt", "premiumPaymentTermDays")
      VALUES ('${custProfId}', '${custId}', 'Audit Customer Org', NOW(), NOW(), 7);
    `);
    tracker.trackCustomer(custProfId);

    // Create address for customer
    const addrId = crypto.randomUUID();
    sql(`
      INSERT INTO addresses ("id", "customerId", "label", "formattedAddress", "landmark", "latitude", "longitude", "isDefault", "createdAt", "updatedAt")
      VALUES ('${addrId}', '${custProfId}', 'Main Office', '123 Audit High Street, Sector 4', 'Near Water Works', 12.9716, 77.5946, true, NOW(), NOW());
    `);
    tracker.trackAddress(addrId);

    // Create supplier profile
    const suppProfId = crypto.randomUUID();
    sql(`
      INSERT INTO supplier_profiles ("id", "userId", "businessName", "verificationStatus", "isAvailable", "latitude", "longitude", "createdAt", "updatedAt")
      VALUES ('${suppProfId}', '${suppId}', 'Audit Fast Waters', 'APPROVED', true, 12.9720, 77.5950, NOW(), NOW());
    `);
    tracker.trackSupplier(suppProfId);

    browser = await chromium.launch({ channel: "chrome", headless: true });

  const viewports = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ];

  // 1. Audit Live Vercel Deployment Booking Page
  console.log("Checking live Vercel deployment: https://web-five-amber-51.vercel.app/request-tanker");
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      try {
        await page.goto("https://web-five-amber-51.vercel.app/request-tanker", { waitUntil: "networkidle", timeout: 25000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `live-vercel-request-tanker-${vp.name}.png`), fullPage: true });
        console.log(`Captured live-vercel-request-tanker-${vp.name}.png`);
      } catch (err) {
        console.warn(`Could not reach live vercel for ${vp.name}:`, err.message);
      } finally {
        await page.close();
      }
    }

    // 2. Audit Local QA Customer Booking Wizard (/request-tanker)
    console.log("Auditing Local QA Customer Booking Wizard...");
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      try {
        // Log in as customer
        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(custPhone);
        await page.getByLabel("Password").fill(pwd);
        await page.click('button[type="submit"]');
        await page.waitForTimeout(1500);

        // Go to request-tanker
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-request-step1-${vp.name}.png`), fullPage: true });

        // Advance to Step 2
        const nextBtn = await page.$('button:has-text("Next"), button:has-text("Continue"), button:has-text("Proceed")');
        if (nextBtn) {
          await nextBtn.click();
          await page.waitForTimeout(1000);
          await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-request-step2-${vp.name}.png`), fullPage: true });

          // Advance to Step 3
          const nextBtn2 = await page.$('button:has-text("Next"), button:has-text("Continue"), button:has-text("Proceed")');
          if (nextBtn2) {
            await nextBtn2.click();
            await page.waitForTimeout(1000);
            await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-request-step3-${vp.name}.png`), fullPage: true });
          }
        }

        // Direct Booking screen
        if (tankerId) {
          await page.goto(`${WEB_BASE}/book/${tankerId}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(1200);
          await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-direct-book-${vp.name}.png`), fullPage: true });
        }

        // Customer Account & Addresses
        await page.goto(`${WEB_BASE}/account`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-account-${vp.name}.png`), fullPage: true });

        // Customer Notifications
        await page.goto(`${WEB_BASE}/notifications`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-notifications-${vp.name}.png`), fullPage: true });

        // Customer Order Tracking
        if (orderId) {
          await page.goto(`${WEB_BASE}/orders/${orderId}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(1200);
          await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-customer-order-tracking-${vp.name}.png`), fullPage: true });
        }
      } finally {
        await context.close();
      }
    }

    // 3. Audit Local QA Supplier Dashboard & Orders
    console.log("Auditing Local QA Supplier Console...");
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      try {
        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(suppPhone);
        await page.getByLabel("Password").fill(pwd);
        await page.click('button[type="submit"]');
        await page.waitForTimeout(1500);

        // Supplier Dashboard
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-supplier-dashboard-${vp.name}.png`), fullPage: true });

        // Supplier Orders Queue
        await page.goto(`${WEB_BASE}/supplier/orders`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-supplier-orders-${vp.name}.png`), fullPage: true });

        // Supplier Order Detail Console
        if (orderId) {
          await page.goto(`${WEB_BASE}/supplier/orders/${orderId}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(1200);
          await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-supplier-order-console-${vp.name}.png`), fullPage: true });
        }
      } finally {
        await context.close();
      }
    }

    // 4. Audit Local QA Admin Screens
    console.log("Auditing Local QA Admin Console...");
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      try {
        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(adminPhone);
        await page.getByLabel("Password").fill(pwd);
        await page.click('button[type="submit"]');
        await page.waitForTimeout(1500);

        // Admin Analytics
        await page.goto(`${WEB_BASE}/admin/analytics`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-admin-analytics-${vp.name}.png`), fullPage: true });

        // Admin Customers
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-admin-customers-${vp.name}.png`), fullPage: true });

        // Admin Tankers Approval Queue
        await page.goto(`${WEB_BASE}/admin/tankers`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-admin-tankers-${vp.name}.png`), fullPage: true });

        // Admin Pricing Rules
        await page.goto(`${WEB_BASE}/admin/pricing`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `local-admin-pricing-${vp.name}.png`), fullPage: true });
      } finally {
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    console.log("Cleaning up temporary fixtures...");
    tracker.cleanup();
  }

  const finalCounts = getCounts();
  console.log("Final database counts:", finalCounts);

  const finalTriggerRes = sql(`SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'tanker_approval_history_append_only';`);
  console.log("Final trigger status:\n", finalTriggerRes);

  console.log("=== Evidence Capture Completed ===");
}

main().catch((err) => {
  console.error("Error running audit script:", err);
  process.exit(1);
});
