import fs from "node:fs";

async function inspectVercel() {
  console.log("Fetching live Vercel /request-tanker...");
  const res = await fetch("https://web-five-amber-51.vercel.app/request-tanker");
  console.log("Status:", res.status);
  const html = await res.text();
  console.log("HTML length:", html.length);

  // Search in HTML
  const checks = [
    "storage",
    "hose",
    "road",
    "access",
    "purpose",
    "vehicle",
    "site",
    "ground tank",
    "overhead",
    "sump",
    "sintex",
    "feet",
    "meter",
  ];

  console.log("\n--- Checking raw HTML ---");
  for (const c of checks) {
    if (html.toLowerCase().includes(c)) {
      console.log(`Found "${c}" in live /request-tanker HTML`);
      // find line / snippet
      const idx = html.toLowerCase().indexOf(c);
      const snippet = html.slice(Math.max(0, idx - 40), Math.min(html.length, idx + 80));
      console.log(`   Snippet: ...${snippet.replace(/\s+/g, ' ')}...`);
    }
  }

  // Find all script tags in the HTML
  const scriptRegex = /src="(\/_next\/static\/[^"]+)"/g;
  let match;
  const scriptUrls = [];
  while ((match = scriptRegex.exec(html)) !== null) {
    scriptUrls.push("https://web-five-amber-51.vercel.app" + match[1]);
  }
  console.log(`\nFound ${scriptUrls.length} Next.js static JS chunks.`);

  for (const url of scriptUrls) {
    try {
      const sRes = await fetch(url);
      const js = await sRes.text();
      for (const c of checks) {
        if (js.toLowerCase().includes(c)) {
          const idx = js.toLowerCase().indexOf(c);
          const snippet = js.slice(Math.max(0, idx - 40), Math.min(js.length, idx + 80));
          console.log(`Found "${c}" in chunk ${url.split('/').pop()}: ...${snippet.replace(/\s+/g, ' ')}...`);
        }
      }
    } catch (e) {
      console.log(`Failed fetching ${url}:`, e.message);
    }
  }
}

inspectVercel().catch(console.error);
