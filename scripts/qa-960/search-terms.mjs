import fs from "node:fs";
import path from "node:path";

function search(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) {
      if (f.name === "node_modules" || f.name === ".next" || f.name === ".git" || f.name === "artifacts") continue;
      search(full);
    } else if (f.name.endsWith(".ts") || f.name.endsWith(".tsx") || f.name.endsWith(".prisma")) {
      const c = fs.readFileSync(full, "utf8");
      if (c.includes("paymentTerms") || c.includes("isPremium") || c.includes("DEFERRED") || c.includes("deferred")) {
        console.log(full);
      }
    }
  }
}

console.log("Searching backend:");
search("backend");
console.log("Searching web:");
search("web");
