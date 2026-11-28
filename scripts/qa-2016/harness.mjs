import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
import { sql, getCounts, FixtureTracker, API_BASE, WEB_BASE } from "../qa-960/fixture-helper.mjs";

export const BASELINE = {
  users: 121,
  customer_profiles: 62,
  supplier_profiles: 57,
  tankers: 23,
  orders: 32,
  tanker_requests: 6,
  addresses: 54,
  notifications: 284,
  tanker_approval_history: 9,
  payments: 32,
  reviews: 0,
  tanker_pricing_rules: 1,
};

export { API_BASE, WEB_BASE, sql, getCounts, FixtureTracker };

const { chromium } = playwright;

export const RUN_ID = "run-20261109-1345";
export const RUN_DIR = path.resolve(`artifacts/qa-2016/${RUN_ID}`);
export const SCREENSHOTS_DIR = path.join(RUN_DIR, "screenshots");
export const TRACES_DIR = path.join(RUN_DIR, "traces");

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(TRACES_DIR, { recursive: true });

export const VIEWPORTS = [
  ["320x568", 320, 568, "small Android / iPhone SE"],
  ["360x800", 360, 800, "Android phone"],
  ["375x812", 375, 812, "iPhone compact"],
  ["390x844", 390, 844, "iPhone standard"],
  ["430x932", 430, 932, "large phone"],
  ["768x1024", 768, 1024, "tablet portrait"],
  ["1024x768", 1024, 768, "tablet landscape"],
  ["1440x900", 1440, 900, "desktop"],
];

let globalBrowser = null;
export async function getBrowser() {
  if (!globalBrowser) {
    globalBrowser = await chromium.launch({
      channel: "chrome",
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }
  return globalBrowser;
}

export async function closeBrowser() {
  if (globalBrowser) {
    await globalBrowser.close();
    globalBrowser = null;
  }
}

export class TestResultStore {
  constructor() {
    this.csvPath = path.resolve("docs/qa/NWS_BROWSER_QA_2016_CASES.csv");
    this.outCsvPath = path.join(RUN_DIR, "NWS_BROWSER_QA_2016_CASES.csv");
    this.results = new Map();
    this.defects = new Map();
    this.loadInitial();
  }

  loadInitial() {
    const targetPath = fs.existsSync(this.outCsvPath) ? this.outCsvPath : this.csvPath;
    const raw = fs.readFileSync(targetPath, "utf8");
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    this.header = lines[0];
    for (let i = 1; i < lines.length; i++) {
      const match = lines[i].match(/^"([^"]+)"/);
      if (match) {
        const caseId = match[1];
        // Parse CSV row respecting quoted fields
        const cols = this.parseCsvRow(lines[i]);
        const result = cols[13] ? cols[13].replace(/"/g, "") : "NOT RUN";
        const evidence = cols[14] ? cols[14].replace(/"/g, "") : "";
        const defectId = cols[15] ? cols[15].replace(/"/g, "") : "";
        this.results.set(caseId, {
          caseId,
          rawLine: lines[i],
          result,
          evidence,
          defectId,
          observation: "",
        });
        if (defectId && result === "FAIL") {
          this.defects.set(defectId, {
            id: defectId,
            caseId,
            observation: "Recorded failure",
            result,
          });
        }
      }
    }
  }

  parseCsvRow(line) {
    const cols = [];
    let cur = "";
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const char = line[j];
      if (char === '"') {
        if (inQuotes && line[j + 1] === '"') {
          cur += '"';
          j++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        cols.push(cur);
        cur = "";
      } else {
        cur += char;
      }
    }
    cols.push(cur);
    return cols;
  }

  record(caseId, result, evidence, defectId = "", observation = "") {
    const entry = this.results.get(caseId);
    if (entry) {
      entry.result = result;
      entry.evidence = evidence;
      entry.defectId = defectId;
      entry.observation = observation;
    }
    if (defectId && result !== "PASS") {
      this.defects.set(defectId, {
        id: defectId,
        caseId,
        observation,
        result,
      });
    }
    // Periodic write
    this.dirty = (this.dirty || 0) + 1;
    if (this.dirty >= 40) {
      this.save();
      this.dirty = 0;
    }
  }

  save() {
    const lines = [this.header];
    for (const [caseId, entry] of this.results.entries()) {
      const cols = this.parseCsvRow(entry.rawLine);
      cols[13] = entry.result;
      cols[14] = entry.evidence;
      cols[15] = entry.defectId;

      const escaped = cols.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",");
      lines.push(escaped);
    }
    fs.writeFileSync(this.outCsvPath, lines.join("\r\n") + "\r\n", "utf8");
  }

  getSummary() {
    let pass = 0,
      fail = 0,
      blocked = 0,
      notRun = 0;
    for (const e of this.results.values()) {
      if (e.result === "PASS") pass++;
      else if (e.result === "FAIL") fail++;
      else if (e.result === "BLOCKED") blocked++;
      else notRun++;
    }
    return { total: this.results.size, pass, fail, blocked, notRun };
  }
}

export const store = new TestResultStore();

export async function createPageWithViewport(width, height) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 1024,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const networkErrors = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      const redacted = text
        .replace(/(\+91\d{10})/g, "[REDACTED_PHONE]")
        .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]");
      consoleErrors.push(redacted);
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  page.on("requestfailed", (req) => {
    networkErrors.push(`${req.method()} ${req.url()} failed: ${req.failure()?.errorText || "unknown"}`);
  });

  return { context, page, consoleErrors, pageErrors, networkErrors };
}

export async function checkResponsiveLayout(page, width, height) {
  const issues = [];
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

  if (scrollWidth > width + 1) {
    issues.push(`Horizontal overflow: scrollWidth ${scrollWidth}px > viewport ${width}px`);
  }

  // Branding verification: strictly ensure NO "JalSeva" text in visible DOM or title
  const jalsevaCheck = await page.evaluate(() => {
    const text = document.body.innerText || "";
    const title = document.title || "";
    const hasJalSevaText = /\bJalSeva\b/i.test(text);
    const hasJalSevaTitle = /\bJalSeva\b/i.test(title);
    return { hasJalSevaText, hasJalSevaTitle };
  });

  if (jalsevaCheck.hasJalSevaText || jalsevaCheck.hasJalSevaTitle) {
    issues.push(`Incorrect branding found: "JalSeva" found in ${jalsevaCheck.hasJalSevaTitle ? "title" : "page content"}. Expected Nirmala Water Supplier.`);
  }

  return issues;
}

export async function captureScreenshot(page, caseId) {
  const filename = `${caseId}.png`;
  const filePath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: false });
  return `artifacts/qa-2016/${RUN_ID}/screenshots/${filename}`;
}

export function generateSyntheticPhone() {
  const digits = `${Date.now()}${crypto.randomInt(100, 999)}`.slice(-9);
  return `+919${digits}`;
}

export function generateSyntheticEmail(label = "test") {
  const u = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  return `${label}.${u}@nws.test`;
}

export async function apiCall(method, endpoint, body = null, token = null) {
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
