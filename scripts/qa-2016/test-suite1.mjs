import { store, closeBrowser } from "./harness.mjs";
import { runAuthSuite } from "./suite-auth.mjs";

async function main() {
  await runAuthSuite();
  await closeBrowser();
  store.save();
  console.log("Suite 1 results:", store.getSummary());
}

main().catch(console.error);
