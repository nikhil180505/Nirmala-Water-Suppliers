import fs from "node:fs";

const content = fs.readFileSync("artifacts/qa-960/run-20261102-1305/NWS_BROWSER_QA_960_CASES.csv", "utf8");
const lines = content.trim().split(/\r?\n/);
const header = lines[0].split(",").map(s => s.replace(/^\"|\"$/g, "").trim());
console.log("Columns:", header);

function parseCsvLine(l) {
  const row = [];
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
    } else if (ch === ',' && !inQuotes) {
      row.push(curr.trim());
      curr = "";
    } else {
      curr += ch;
    }
  }
  row.push(curr.trim());
  return row;
}

const rows = lines.slice(1).map(parseCsvLine);
console.log("Total parsed rows:", rows.length);

const colIdx = {};
header.forEach((h, i) => colIdx[h] = i);
console.log("Column Indices:", colIdx);

const fails = rows.filter(r => r[colIdx.result] === "FAIL");
console.log("Total FAIL rows:", fails.length);

const failsByScenario = {};
const failsByViewport = {};
for (const r of fails) {
  const caseId = r[colIdx.case_id];
  const vp = r[colIdx.viewport_px] || r[colIdx.viewport];
  const defectId = r[colIdx.defect_id];
  const obs = r[colIdx.observation] || "";
  const scen = r[colIdx.master_scenario];
  failsByScenario[scen] = (failsByScenario[scen] || 0) + 1;
  failsByViewport[vp] = (failsByViewport[vp] || 0) + 1;
}

console.log("\nFails by Scenario:", failsByScenario);
console.log("\nFails by Viewport:", failsByViewport);

const totalByViewport = {};
for (const r of rows) {
  const vp = r[colIdx.viewport_px] || r[colIdx.viewport];
  const res = r[colIdx.result];
  if (!totalByViewport[vp]) totalByViewport[vp] = { PASS: 0, FAIL: 0, BLOCKED: 0, NOT_RUN: 0 };
  totalByViewport[vp][res] = (totalByViewport[vp][res] || 0) + 1;
}

console.log("\nCounts by Viewport Table:");
console.table(totalByViewport);

console.log("\nDetails of all FAIL cases:");
for (const r of fails) {
  const caseId = r[colIdx.case_id];
  const vp = r[colIdx.viewport_px] || r[colIdx.viewport];
  const defectId = r[colIdx.defect_id];
  const obs = r[colIdx.observation] || "";
  console.log(`- Case: ${caseId} | VP: ${vp} | Defect: "${defectId}" | Observation: ${obs.slice(0, 90)}`);
}
