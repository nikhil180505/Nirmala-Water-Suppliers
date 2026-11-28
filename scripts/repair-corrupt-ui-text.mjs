import fs from "node:fs";
import path from "node:path";

const root = path.resolve("web");
const replacements = new Map([
  ["â€¦", "…"], ["â†’", "→"], ["â†", "←"], ["â†—", "↗"],
  ["âœ“", "✓"], ["âœ•", "×"], ["âœ”", "✔"], ["âœ—", "×"],
  ["Ã—", "×"], ["Ã—", "×"], ["Â·", "·"], ["Â©", "©"],
  ["â‚¹", "₹"], ["âˆ’", "−"], ["â€“", "–"], ["â€”", "—"],
  ["â€˜", "‘"], ["â€™", "’"], ["â€œ", "“"], ["â€", "”"],
  ["â˜…", "★"], ["âš¡", "⚡"],
]);

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && ["node_modules", ".next", ".git", "android", "ios"].includes(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(file);
    else if (/\.(tsx?|jsx?|css)$/.test(entry.name)) {
      const before = fs.readFileSync(file, "utf8");
      let after = before;
      for (const [broken, fixed] of replacements) after = after.split(broken).join(fixed);
      // Hindi source strings were saved after decoding UTF-8 as Latin-1.
      after = after.replace(/(?:à[\u0080-\u00ff]){2,}/g, (broken) => {
        const bytes = Uint8Array.from([...broken].map((char) => char.charCodeAt(0)));
        try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
        catch { return broken; }
      });
      if (after !== before) fs.writeFileSync(file, after, "utf8");
    }
  }
}

visit(root);
console.log("Repaired common mojibake in web source files.");
