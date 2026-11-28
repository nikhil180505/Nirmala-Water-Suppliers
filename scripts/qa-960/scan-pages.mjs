import fs from "node:fs";
import path from "node:path";

function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(p);
    } else if (entry.name === "page.tsx") {
      const content = fs.readFileSync(p, "utf8");
      const isClient = content.includes('"use client"') || content.includes("'use client'");
      console.log(`${path.relative("web/app", p).padEnd(45)}: ${isClient ? "CLIENT" : "SERVER"}`);
    }
  }
}

scan("web/app");
