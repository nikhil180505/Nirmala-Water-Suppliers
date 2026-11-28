import fs from "node:fs";
import path from "node:path";

const verifyDir = "artifacts/qa-960/verify-20261102-1641";
const csvPath = path.join(verifyDir, "NWS_BROWSER_QA_48_VERIFY.csv");
const screenshotsDir = path.join(verifyDir, "screenshots");

const csvContent = fs.readFileSync(csvPath, "utf8");
const lines = csvContent.trim().split(/\r?\n/);
const header = lines[0];
const rows = lines.slice(1);
console.log("Total rows in verify-20261102-1641 CSV:", rows.length);

const results = {};
let missing = 0;
let matched = 0;
for (const r of rows) {
  const parts = r.split(",");
  const caseId = parts[0].replaceAll('"', "");
  const result = parts[8].replaceAll('"', "");
  results[result] = (results[result] || 0) + 1;
  const sPath = path.join(screenshotsDir, caseId + ".png");
  if (fs.existsSync(sPath)) {
    matched++;
  } else {
    console.log("Missing screenshot:", caseId);
    missing++;
  }
}

console.log("Verification Results breakdown:", results);
console.log("Matched screenshots for CSV rows:", matched, "Missing screenshots:", missing);
const files = fs.readdirSync(screenshotsDir);
console.log("Total files in screenshot directory:", files.length);

const nonPrimary = files.filter(f => f.includes("-authenticated") || f.includes("-before-delete"));
console.log("Transition screenshots (-authenticated, -before-delete):", nonPrimary.length);

const logPath = path.join(verifyDir, "execution.log");
console.log("execution.log exists:", fs.existsSync(logPath), "size:", fs.statSync(logPath).size);

const summaryPath = path.join(verifyDir, "summary.md");
console.log("summary.md exists:", fs.existsSync(summaryPath));

const cleanupPath = path.join(verifyDir, "cleanup-attestation.md");
console.log("cleanup-attestation.md exists:", fs.existsSync(cleanupPath));
