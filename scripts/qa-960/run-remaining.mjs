import { store, closeBrowser } from "./harness.mjs";
import { getCounts, BASELINE } from "./fixture-helper.mjs";
import { runProfileSuite } from "./area-profile.mjs";
import { runAddressSuite } from "./area-address.mjs";
import { runBookingSuite } from "./area-booking.mjs";
import { runConcurrencySuite } from "./area-concurrency.mjs";
import { runOrderSuite } from "./area-order.mjs";
import { runPremiumSuite } from "./area-premium.mjs";
import { runSupplierSuite } from "./area-supplier.mjs";
import { runAdminSuite } from "./area-admin.mjs";
import { runPlatformSuite } from "./area-platform.mjs";
import { generateAllReports } from "./generate-reports.mjs";

async function main() {
  console.log("=================================================");
  console.log("Starting Execution of Remaining Suites (013-120)");
  console.log("=================================================");

  const suites = [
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
    console.log(`\n========================================`);
    console.log(`>>> STARTING SUITE: ${name} <<<`);
    console.log(`========================================`);
    const t0 = Date.now();
    try {
      await fn();
    } catch (err) {
      console.error(`Suite ${name} failed with error:`, err);
    }
    const duration = ((Date.now() - t0) / 1000).toFixed(1);
    const currentCounts = getCounts();
    console.log(`[${name} Finished in ${duration}s] DB Counts:`, currentCounts);
    console.log(`[${name} Finished] Summary:`, store.getSummary());
  }

  await closeBrowser();

  console.log("\n=================================================");
  console.log("ALL 960 CASES EXECUTED!");
  console.log("Final Summary:", store.getSummary());
  console.log("=================================================");

  generateAllReports();
}

main().catch(console.error);
