import fs from "node:fs";
import path from "node:path";

const patterns = [
  "site access",
  "vehicle access",
  "storage type",
  "water storage",
  "hose distance",
  "hose length",
  "road access",
  "water use",
  "water purpose",
  "storageType",
  "hoseLength",
  "roadAccess",
  "siteAccess",
  "vehicleAccess",
];

function searchDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git" || entry.name === "artifacts") continue;
      searchDir(full);
    } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") || entry.name.endsWith(".js") || entry.name.endsWith(".json"))) {
      const content = fs.readFileSync(full, "utf8");
      for (const p of patterns) {
        if (content.toLowerCase().includes(p.toLowerCase())) {
          console.log(`MATCH [${p}] in: ${path.relative(".", full)}`);
        }
      }
    }
  }
}

console.log("Searching web/ and backend/src/ for unwanted fields...");
searchDir("web");
searchDir("backend/src");
console.log("Search complete.");
