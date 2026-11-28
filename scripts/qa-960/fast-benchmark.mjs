import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
import path from "node:path";
import fs from "node:fs";

const { chromium } = playwright;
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

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("http://localhost:3101", { waitUntil: "domcontentloaded" });

  const start = Date.now();
  for (const [vp, w, h, dev] of viewports) {
    await page.setViewportSize({ width: w, height: h });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const caseId = `FAST-${vp}`;
    await page.screenshot({ path: path.resolve(`artifacts/qa-960/run-20261102-1305/screenshots/${caseId}.png`) });
    console.log(`Viewport ${vp} (${w}x${h}) took ${Date.now() - start}ms (scrollWidth: ${scrollWidth})`);
  }
  console.log(`All 8 viewports took: ${Date.now() - start}ms`);
  await browser.close();
}

run().catch(console.error);
