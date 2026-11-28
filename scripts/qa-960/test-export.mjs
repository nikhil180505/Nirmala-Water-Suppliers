import fs from "node:fs";
import { execSync } from "node:child_process";

const origConfig = fs.readFileSync("web/next.config.mjs", "utf8");

// Try static export
const exportConfig = origConfig.replace('output: "standalone"', 'output: "export"');
fs.writeFileSync("web/next.config.mjs", exportConfig, "utf8");

try {
  console.log("Running next build with output: export...");
  const out = execSync("npm run build", { cwd: "web", encoding: "utf8" });
  console.log("Export succeeded!");
  console.log(out.slice(-500));
} catch (err) {
  console.log("Export failed with error:");
  console.log(err.stdout || err.message);
  if (err.stderr) console.error(err.stderr);
} finally {
  fs.writeFileSync("web/next.config.mjs", origConfig, "utf8");
  console.log("Restored original next.config.mjs");
}
