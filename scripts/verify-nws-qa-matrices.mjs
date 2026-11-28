import fs from 'node:fs';

function parseCsv(contents) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < contents.length; i += 1) {
    const char = contents[i];
    if (quoted) {
      if (char === '"' && contents[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

const files = [
  ['docs/qa/NWS_BROWSER_QA_6272_CASES.csv', 6272],
  ['docs/qa/NWS_BROWSER_QA_5000_SUPPLEMENT.csv', 5000],
];
const allIds = new Set();
let total = 0;
for (const [path, expectedCount] of files) {
  const rows = parseCsv(fs.readFileSync(path, 'utf8'));
  const headers = rows[0].map((header) => header.trim().toLowerCase().replaceAll('_', ' '));
  const idIndex = headers.findIndex((header) => header === 'case id' || header === 'caseid');
  const statusIndex = headers.findIndex((header) => header === 'status' || header === 'result');
  const data = rows.slice(1).filter((row) => row.some(Boolean));
  if (data.length !== expectedCount) throw new Error(`${path}: expected ${expectedCount}, found ${data.length}`);
  if (idIndex < 0 || statusIndex < 0) throw new Error(`${path}: case ID/status columns not found`);
  const ids = data.map((row) => row[idIndex]);
  if (new Set(ids).size !== ids.length) throw new Error(`${path}: duplicate case IDs`);
  for (const id of ids) {
    if (allIds.has(id)) throw new Error(`Case ID overlaps between matrices: ${id}`);
    allIds.add(id);
  }
  const statuses = new Set(data.map((row) => row[statusIndex]));
  if (statuses.size !== 1 || !statuses.has('NOT RUN')) {
    throw new Error(`${path}: expected every case to be NOT RUN, found ${[...statuses].join(', ')}`);
  }
  total += data.length;
  console.log(`${path}: ${data.length} unique IDs, all NOT RUN`);
}
console.log(`Combined: ${total} distinct planned cases`);
