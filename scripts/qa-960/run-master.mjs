import { store, closeBrowser } from "./harness.mjs";
import { getCounts, BASELINE } from "./fixture-helper.mjs";
import { runAuthSuite } from "./area-auth.mjs";
import { runProfileSuite } from "./area-profile.mjs";
import { runAddressSuite } from "./area-address.mjs";
import { runBookingSuite } from "./area-booking.mjs";
import { runConcurrencySuite } from "./area-concurrency.mjs";
import { runOrderSuite } from "./area-order.mjs";
import { runPremiumSuite } from "./area-premium.mjs";
import { runSupplierSuite } from "./area-supplier.mjs";
import { runAdminSuite } from "./area-admin.mjs";
import { runPlatformSuite } from "./area-platform.mjs";

async function main() {
  console.log("=================================================");
  console.log("Starting NWS 960-Case Browser QA Test Matrix Run");
  console.log("=================================================");

  const targetArea = process.argv[2]?.toUpperCase();

  const suites = [
    ["AUTH", runAuthSuite],
    ["PROFILE", runProfileSuite],
    ["ADDRESS", runAddressSuite],
    ["BOOKING", runBookingSuite],
    ["CONCURRENCY", runConcurrencySuite],
    ["ORDER", runOrderSuite],
    ["PREMIUM", runPremiumSuite],
    ["SUPPLIER", runSupplierSuite],
    ["ADMIN", runAdminSuite],
    ["PLATFORM", runPlatformSuite],
  ];

  for (const [name, fn] of suites) {
    if (targetArea && targetArea !== name && targetArea !== "ALL") continue;
    console.log(`\n>>> Executing Suite: ${name} <<<`);
    try {
      await fn();
    } catch (err) {
      console.error(`Suite ${name} encountered an error:`, err);
    }
    const currentCounts = getCounts();
    console.log(`[${name} Done] Current DB Counts:`, currentCounts);
    console.log(`[${name} Done] Progress Summary:`, store.getSummary());
  }

  await closeBrowser();
  console.log("\n=================================================");
  console.log("NWS 960-Case Browser QA Run Completed");
  console.log("Final Summary:", store.getSummary());
  console.log("=================================================");
}

main().catch(console.error);
