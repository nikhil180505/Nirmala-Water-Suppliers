import fs from "node:fs";
import path from "node:path";

const csvPath = "artifacts/qa-960/followup-20261102-1550/NWS_BROWSER_QA_48_RERUN.csv";
const screenshotDir = "artifacts/qa-960/followup-20261102-1550/screenshots";

const content = fs.readFileSync(csvPath, "utf8");
const lines = content.trim().split(/\r?\n/);
const header = lines[0].split(",").map((s) => s.replace(/^"|"$/g, "").trim());
console.log("Header columns:", header);

function parseCsvLine(l) {
  const cols = [];
  let inQuotes = false;
  let curr = "";
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (ch === '"') {
      if (inQuotes && l[i + 1] === '"') {
        curr += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(curr.trim());
      curr = "";
    } else {
      curr += ch;
    }
  }
  cols.push(curr.trim());
  return cols;
}

const rows = lines.slice(1).map(parseCsvLine);
console.log("Total rows in CSV:", rows.length);

const results = { PASS: 0, FAIL: 0, BLOCKED: 0, NOT_RUN: 0 };
let missingScreenshots = 0;
let matchingScreenshots = 0;

for (const r of rows) {
  const caseId = r[0];
  const scen = r[1];
  const vp = r[6];
  const res = r[8];
  const evidence = r[9];
  results[res] = (results[res] || 0) + 1;

  const expectedFile = path.join(screenshotDir, `${caseId}.png`);
  if (fs.existsSync(expectedFile)) {
    matchingScreenshots++;
  } else {
    console.log("MISSING SCREENSHOT for case:", caseId, expectedFile);
    missingScreenshots++;
  }
}

console.log("Result counts:", results);
console.log("Matching screenshots for CSV rows:", matchingScreenshots);
console.log("Missing screenshots:", missingScreenshots);

const allScreenshots = fs.readdirSync(screenshotDir);
console.log("Total files in screenshot directory:", allScreenshots.length);
console.log("Extra transition files (e.g. -authenticated, -before-delete):", allScreenshots.length - matchingScreenshots);
