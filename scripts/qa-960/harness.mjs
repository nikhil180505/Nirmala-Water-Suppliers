import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import playwright from "../../e2e-playwright/node_modules/playwright/index.js";
import bcrypt from "../../backend/node_modules/bcryptjs/index.js";
import { sql, getCounts, BASELINE, FixtureTracker, API_BASE, WEB_BASE } from "./fixture-helper.mjs";
export { API_BASE, WEB_BASE, sql, getCounts, BASELINE, FixtureTracker };

const { chromium } = playwright;

export const RUN_ID = "run-20261102-1305";
export const RUN_DIR = path.resolve(`artifacts/qa-960/${RUN_ID}`);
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
    globalBrowser = await chromium.launch({ channel: "chrome", headless: true });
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
    this.csvPath = path.resolve("docs/qa/NWS_BROWSER_QA_960_CASES.csv");
    this.outCsvPath = path.join(RUN_DIR, "NWS_BROWSER_QA_960_CASES.csv");
    this.results = new Map();
    this.defects = new Map();
    this.loadInitial();
  }

  loadInitial() {
    const targetPath = fs.existsSync(this.outCsvPath) ? this.outCsvPath : this.csvPath;
    const raw = fs.readFileSync(targetPath, "utf8");
    const lines = raw.split(/\r?\n/).filter(l => l.trim().length > 0);
    this.header = lines[0];
    for (let i = 1; i < lines.length; i++) {
      const match = lines[i].match(/^"([^"]+)"/);
      if (match) {
        const caseId = match[1];
        // Parse current result if resuming
        const parts = lines[i].split('","');
        const result = parts[13] ? parts[13].replace(/"/g, "") : "NOT RUN";
        const evidence = parts[14] ? parts[14].replace(/"/g, "") : "";
        const defectId = parts[15] ? parts[15].replace(/"/g, "") : "";
        this.results.set(caseId, {
          caseId,
          rawLine: lines[i],
          result,
          evidence,
          defectId,
          observation: ""
        });
      }
    }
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
        result
      });
    }
    this.save();
  }

  save() {
    const lines = [this.header];
    for (const [caseId, entry] of this.results.entries()) {
      // replace result, evidence, defect_id in rawLine
      // The last 3 columns in CSV: result,evidence,defect_id
      // Let's parse CSV row properly
      const cols = [];
      let cur = "";
      let inQuotes = false;
      for (let j = 0; j < entry.rawLine.length; j++) {
        const char = entry.rawLine[j];
        if (char === '"') {
          if (inQuotes && entry.rawLine[j + 1] === '"') {
            cur += '"';
            j++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === ',' && !inQuotes) {
          cols.push(cur);
          cur = "";
        } else {
          cur += char;
        }
      }
      cols.push(cur);

      // cols: [0..12, result(13), evidence(14), defect_id(15)]
      cols[13] = entry.result;
      cols[14] = entry.evidence;
      cols[15] = entry.defectId;

      const escaped = cols.map(c => `"${String(c).replaceAll('"', '""')}"`).join(",");
      lines.push(escaped);
    }
    fs.writeFileSync(this.outCsvPath, lines.join("\r\n") + "\r\n", "utf8");
  }

  getSummary() {
    let pass = 0, fail = 0, blocked = 0, notRun = 0;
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

  page.on("console", msg => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Redact potential PII
      const redacted = text.replace(/(\+91\d{10})/g, "[REDACTED_PHONE]").replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]");
      consoleErrors.push(redacted);
    }
  });

  page.on("pageerror", err => {
    pageErrors.push(err.message);
  });

  page.on("requestfailed", req => {
    networkErrors.push(`${req.method()} ${req.url()} failed: ${req.failure()?.errorText || "unknown"}`);
  });

  return { context, page, consoleErrors, pageErrors, networkErrors };
}

export async function checkResponsiveLayout(page, width, height) {
  const issues = [];
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  
  if (scrollWidth > width + 1) {
    issues.push(`Horizontal overflow: scrollWidth ${scrollWidth}px > viewport ${width}px`);
  }

  // Touch target check on touch viewports (< 1024px)
  if (width < 1024) {
    const smallTargets = await page.evaluate(() => {
      const interactive = Array.from(document.querySelectorAll('button, a, input[type="submit"], input[type="button"], [role="button"]'));
      const small = [];
      for (const el of interactive) {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        if (style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0) {
          if (rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth) {
            // Check bounding dimensions
            if ((rect.width < 32 || rect.height < 32) && !el.closest('p, span, footer, nav[aria-label="Breadcrumb"]')) {
              small.push({ tag: el.tagName, text: el.innerText?.slice(0, 20).trim() || el.getAttribute('aria-label') || '', w: Math.round(rect.width), h: Math.round(rect.height) });
            }
          }
        }
      }
      return small.slice(0, 3);
    });
    if (smallTargets.length > 0) {
      issues.push(`Small touch target: ${JSON.stringify(smallTargets[0])}`);
    }
  }

  return issues;
}

export async function captureScreenshot(page, caseId) {
  const filename = `${caseId}.png`;
  const filePath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: false });
  return `artifacts/qa-960/${RUN_ID}/screenshots/${filename}`;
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
