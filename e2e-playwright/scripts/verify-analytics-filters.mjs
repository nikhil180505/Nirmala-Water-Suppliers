import fs from "node:fs";
import { chromium } from "playwright";

const envPath = new URL("../.env", import.meta.url);
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) {
      process.env[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, "");
    }
  }
}

const baseUrl = process.env.E2E_BASE_URL || "http://localhost:3101";
if (!["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)) {
  throw new Error("Refusing to run analytics verification against a non-local environment.");
}

const adminIdentifier = process.env.E2E_LOCAL_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_LOCAL_ADMIN_PASSWORD || process.env.E2E_ADMIN_PASSWORD;
const supplierIdentifier = process.env.E2E_SUPPLIER_EMAIL;
const supplierPassword = process.env.E2E_SUPPLIER_PASSWORD;
if (!adminIdentifier || !adminPassword || !supplierIdentifier || !supplierPassword) {
  throw new Error("Set isolated local admin and supplier credentials in e2e-playwright/.env.");
}

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const periods = ["daily", "weekly", "monthly", "yearly"];
const failures = [];
let adminCombinations = 0;
const verifiedSupplierPeriods = new Set();

async function login(page, identifier, password, role) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Phone Number or Legacy Email").fill(identifier);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(`**/${role}`, { timeout: 20_000 });
}

async function verifyResult(page, response, label) {
  let body = {};
  try {
    body = await response.json();
  } catch {
    // A non-JSON response is reported below as an HTTP failure if applicable.
  }
  const uiErrors = (await page.locator('[role="alert"]').allTextContents())
    .map((message) => message.trim())
    .filter(Boolean);
  if (!response.ok() || body.success === false || uiErrors.length) {
    failures.push({
      selection: label,
      status: response.status(),
      message: body.message || uiErrors.join(" | ") || "Analytics request failed",
    });
  }
}

try {
  const adminPage = await browser.newPage();
  await login(adminPage, adminIdentifier, adminPassword, "admin");
  await adminPage.goto(`${baseUrl}/admin/analytics`);
  const tankerSelect = adminPage.getByLabel("Select tanker");
  const adminPeriodSelect = adminPage.getByLabel("Analytics period");
  await tankerSelect.waitFor({ state: "visible", timeout: 15_000 });
  const initialAdminResponse = await adminPage.waitForResponse(
    (response) => response.url().includes("/api/admin/analytics/fleet"),
    { timeout: 15_000 },
  );
  const tankers = await tankerSelect.locator("option").evaluateAll((options) =>
    options.map((option) => ({ id: option.value, label: option.textContent?.trim() ?? option.value }))
      .filter((option) => option.id),
  );
  if (tankers.length === 0) throw new Error("Admin analytics did not provide any tanker options.");

  let currentTankerId = await tankerSelect.inputValue();
  let currentPeriod = await adminPeriodSelect.inputValue();
  const verifiedAdminPairs = new Set();
  const recordAdminResult = async (response, tankerId, period) => {
    await verifyResult(adminPage, response, `${tankerId}/${period}`);
    verifiedAdminPairs.add(`${tankerId}/${period}`);
    adminCombinations += 1;
  };
  await recordAdminResult(initialAdminResponse, currentTankerId, currentPeriod);

  for (const tanker of tankers) {
    if (currentTankerId !== tanker.id) {
      const responsePromise = adminPage.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname.endsWith("/api/admin/analytics/fleet") &&
          url.searchParams.get("tankerId") === tanker.id &&
          url.searchParams.get("period") === currentPeriod;
      }, { timeout: 15_000 });
      await tankerSelect.selectOption(tanker.id);
      await recordAdminResult(await responsePromise, tanker.id, currentPeriod);
      currentTankerId = tanker.id;
    }

    for (const period of periods) {
      if (currentPeriod !== period) {
        const responsePromise = adminPage.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.pathname.endsWith("/api/admin/analytics/fleet") &&
            url.searchParams.get("tankerId") === tanker.id &&
            url.searchParams.get("period") === period;
        }, { timeout: 15_000 });
        await adminPeriodSelect.selectOption(period);
        await recordAdminResult(await responsePromise, tanker.id, period);
        currentPeriod = period;
      } else if (!verifiedAdminPairs.has(`${tanker.id}/${period}`)) {
        throw new Error(`Missing observed analytics response for ${tanker.id}/${period}.`);
      }
    }
  }

  if (verifiedAdminPairs.size !== tankers.length * periods.length) {
    throw new Error(`Expected ${tankers.length * periods.length} admin combinations; observed ${verifiedAdminPairs.size}.`);
  }

  const supplierPage = await browser.newPage();
  const initialSupplierResponsePromise = supplierPage.waitForResponse(
    (response) => response.url().includes("/api/suppliers/me/analytics/fleet"),
    { timeout: 20_000 },
  );
  await login(supplierPage, supplierIdentifier, supplierPassword, "supplier");
  const supplierPeriodSelect = supplierPage.getByLabel("Analytics period");
  await supplierPeriodSelect.waitFor({ state: "visible", timeout: 15_000 });
  const initialSupplierResponse = await initialSupplierResponsePromise;
  let currentSupplierPeriod = await supplierPeriodSelect.inputValue();
  await verifyResult(supplierPage, initialSupplierResponse, currentSupplierPeriod);
  verifiedSupplierPeriods.add(currentSupplierPeriod);
  for (const period of periods) {
    if (currentSupplierPeriod === period) continue;
    const responsePromise = supplierPage.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/api/suppliers/me/analytics/fleet") &&
        url.searchParams.get("period") === period;
    }, { timeout: 15_000 });
    await supplierPeriodSelect.selectOption(period);
    await verifyResult(supplierPage, await responsePromise, period);
    verifiedSupplierPeriods.add(period);
    currentSupplierPeriod = period;
  }
  if (verifiedSupplierPeriods.size !== periods.length) {
    throw new Error(`Expected ${periods.length} supplier periods; observed ${verifiedSupplierPeriods.size}.`);
  }

  console.log(JSON.stringify({
    environment: new URL(baseUrl).origin,
    adminTankers: tankers.length,
    adminTankerPeriodCombinations: verifiedAdminPairs.size,
    supplierPeriods: verifiedSupplierPeriods.size,
    failures,
  }));
  if (failures.length) process.exitCode = 1;
} finally {
  await browser.close();
}
