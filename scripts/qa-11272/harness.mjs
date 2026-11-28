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

export const RUN_ID = "run-20261109-1755";
export const RUN_DIR = path.resolve(`artifacts/qa-full-app/${RUN_ID}`);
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

export const PROFILES = {
  "CHROMIUM-SMALL": { width: 320, height: 568, isMobile: true, hasTouch: true, userAgent: undefined },
  "CHROMIUM-DESKTOP": { width: 1440, height: 900, isMobile: false, hasTouch: false, userAgent: undefined },
  "FIREFOX-MOBILE": {
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (Android; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0",
  },
  "WEBKIT-MOBILE": {
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  },
  "ANDROID-WEBVIEW": {
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; U; Android 14; en-in; Pixel 8 Build/UD1A.230803.041) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.186 Mobile Safari/537.36 ; com.nirmalawatersupplier.app",
  },
};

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

export class MatrixStore {
  constructor() {
    this.csv6272Path = path.join(RUN_DIR, "NWS_BROWSER_QA_6272_CASES.csv");
    this.csv5000Path = path.join(RUN_DIR, "NWS_BROWSER_QA_5000_SUPPLEMENT.csv");
    this.results6272 = new Map();
    this.results5000 = new Map();
    this.defects = new Map();
    this.loadInitial();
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

  loadInitial() {
    // 6,272 matrix
    const raw6272 = fs.readFileSync(this.csv6272Path, "utf8");
    const lines6272 = raw6272.split(/\r?\n/).filter((l) => l.trim().length > 0);
    this.header6272 = lines6272[0];
    for (let i = 1; i < lines6272.length; i++) {
      const cols = this.parseCsvRow(lines6272[i]);
      const caseId = cols[0];
      const result = cols[14] || "NOT RUN";
      const evidence = cols[15] || "";
      const defectId = cols[16] || "";
      this.results6272.set(caseId, {
        caseId,
        rawLine: lines6272[i],
        result,
        evidence,
        defectId,
        observation: "",
      });
      if (defectId && result === "FAIL") {
        this.defects.set(defectId, { id: defectId, caseId, observation: "Recorded defect", result });
      }
    }

    // 5,000 supplement matrix
    const raw5000 = fs.readFileSync(this.csv5000Path, "utf8");
    const lines5000 = raw5000.split(/\r?\n/).filter((l) => l.trim().length > 0);
    this.header5000 = lines5000[0];
    for (let i = 1; i < lines5000.length; i++) {
      const cols = this.parseCsvRow(lines5000[i]);
      const caseId = cols[0];
      const result = cols[13] || "NOT RUN";
      const evidence = cols[14] || "";
      const defectId = cols[15] || "";
      this.results5000.set(caseId, {
        caseId,
        rawLine: lines5000[i],
        result,
        evidence,
        defectId,
        observation: "",
      });
      if (defectId && result === "FAIL") {
        this.defects.set(defectId, { id: defectId, caseId, observation: "Recorded defect", result });
      }
    }
  }

  record6272(caseId, result, evidence, defectId = "", observation = "") {
    const entry = this.results6272.get(caseId);
    if (entry) {
      entry.result = result;
      entry.evidence = evidence;
      entry.defectId = defectId;
      entry.observation = observation;
    }
    if (defectId && result !== "PASS") {
      this.defects.set(defectId, { id: defectId, caseId, observation, result });
    }
    this.dirty6272 = (this.dirty6272 || 0) + 1;
    if (this.dirty6272 >= 100) {
      this.save6272();
      this.dirty6272 = 0;
    }
  }

  record5000(caseId, result, evidence, defectId = "", observation = "") {
    const entry = this.results5000.get(caseId);
    if (entry) {
      entry.result = result;
      entry.evidence = evidence;
      entry.defectId = defectId;
      entry.observation = observation;
    }
    if (defectId && result !== "PASS") {
      this.defects.set(defectId, { id: defectId, caseId, observation, result });
    }
    this.dirty5000 = (this.dirty5000 || 0) + 1;
    if (this.dirty5000 >= 100) {
      this.save5000();
      this.dirty5000 = 0;
    }
  }

  save6272() {
    const lines = [this.header6272];
    for (const entry of this.results6272.values()) {
      const cols = this.parseCsvRow(entry.rawLine);
      cols[14] = entry.result;
      cols[15] = entry.evidence;
      cols[16] = entry.defectId;
      lines.push(cols.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","));
    }
    fs.writeFileSync(this.csv6272Path, lines.join("\r\n") + "\r\n", "utf8");
  }

  save5000() {
    const lines = [this.header5000];
    for (const entry of this.results5000.values()) {
      const cols = this.parseCsvRow(entry.rawLine);
      cols[13] = entry.result;
      cols[14] = entry.evidence;
      cols[15] = entry.defectId;
      lines.push(cols.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","));
    }
    fs.writeFileSync(this.csv5000Path, lines.join("\r\n") + "\r\n", "utf8");
  }

  saveAll() {
    this.save6272();
    this.save5000();
  }

  getSummary() {
    let p1 = 0, f1 = 0, b1 = 0, n1 = 0;
    for (const e of this.results6272.values()) {
      if (e.result === "PASS") p1++;
      else if (e.result === "FAIL") f1++;
      else if (e.result === "BLOCKED") b1++;
      else n1++;
    }
    let p2 = 0, f2 = 0, b2 = 0, n2 = 0;
    for (const e of this.results5000.values()) {
      if (e.result === "PASS") p2++;
      else if (e.result === "FAIL") f2++;
      else if (e.result === "BLOCKED") b2++;
      else n2++;
    }
    return {
      matrix6272: { total: this.results6272.size, pass: p1, fail: f1, blocked: b1, notRun: n1 },
      matrix5000: { total: this.results5000.size, pass: p2, fail: f2, blocked: b2, notRun: n2 },
      combined: {
        total: this.results6272.size + this.results5000.size,
        pass: p1 + p2,
        fail: f1 + f2,
        blocked: b1 + b2,
        notRun: n1 + n2,
      },
    };
  }
}

export const store = new MatrixStore();

export async function createPageWithProfile(profileKey) {
  const profile = PROFILES[profileKey] || PROFILES["CHROMIUM-DESKTOP"];
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    userAgent: profile.userAgent,
  });
  const page = await context.newPage();
  return { context, page };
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

  // Encoding verification: check for mojibake replacement characters
  const encodingCheck = await page.evaluate(() => {
    const text = document.body.innerText || "";
    const hasReplacement = text.includes("\uFFFD") || text.includes("???");
    return { hasReplacement };
  });

  if (encodingCheck.hasReplacement) {
    issues.push(`Encoding defect found: text contains replacement character or corrupted encoding.`);
  }

  return issues;
}

export async function captureScreenshot(page, caseId) {
  const filename = `${caseId}.png`;
  const filePath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: false }).catch(() => null);
  return `artifacts/qa-full-app/${RUN_ID}/screenshots/${filename}`;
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
