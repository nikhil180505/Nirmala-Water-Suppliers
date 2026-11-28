import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
const { chromium } = playwright;
import path from "node:path";
import fs from "node:fs";

const viewports = [
  ["320x568", 320, 568, "small Android / iPhone SE"],
  ["360x800", 360, 800, "Android phone"],
  ["375x812", 375, 812, "iPhone compact"],
  ["390x844", 390, 844, "iPhone standard"],
  ["430x932", 430, 932, "large phone"],
  ["768x1024", 768, 1024, "tablet portrait"],
  ["1024x768", 1024, 768, "tablet landscape"],
  ["1440x900", 1440, 900, "desktop"],
];

const screenshotsDir = path.resolve("artifacts/qa-960/run-20261102-1305/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const start = Date.now();
  for (const [vp, width, height, device] of viewports) {
    const caseId = `NWS-QA-001-${vp.replace("x", "W")}H`;
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto("http://localhost:3101", { waitUntil: "domcontentloaded" });
    const screenshotPath = path.join(screenshotsDir, `${caseId}.png`);
    await page.screenshot({ path: screenshotPath });
    await context.close();
    console.log(`Executed ${caseId} (${width}x${height}) in ${Date.now() - start}ms`);
  }
  await browser.close();
  console.log(`Total 8 viewports took: ${Date.now() - start}ms`);
}

run().catch(console.error);
