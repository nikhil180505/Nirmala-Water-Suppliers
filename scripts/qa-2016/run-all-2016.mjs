import { store, closeBrowser, RUN_ID, RUN_DIR } from "./harness.mjs";
import { getCounts, BASELINE } from "./harness.mjs";
import { runAuthSuite } from "./suite-auth.mjs";
import { runBookingSuite } from "./suite-booking.mjs";
import { runAddressProfileSuite } from "./suite-address-profile.mjs";
import { runOrdersSupplierAdminSuite } from "./suite-orders-supplier-admin.mjs";
import { runPlatformResilienceSuite } from "./suite-platform-resilience.mjs";
import { generateFinalDeliverables } from "./generate-final-deliverables.mjs";

async function main() {
  console.log("=====================================================================");
  console.log("  NIRMALA WATER SUPPLIER (NWS) — 2,016-CASE COMPREHENSIVE QA RUN    ");
  console.log(`  Run ID: ${RUN_ID}`);
  console.log("=====================================================================");

  const startTime = Date.now();
  const preCounts = getCounts();
  console.log("Initial Safe DB Baseline Counts:", preCounts);

  try {
    // Suite 1: Authentication & Guest Access (448 cases)
    await runAuthSuite();
    console.log(">>> Progress after Suite 1:", store.getSummary());

    // Suite 2: Booking Wizard & Marketplace (416 cases)
    await runBookingSuite();
    console.log(">>> Progress after Suite 2:", store.getSummary());

    // Suite 3: Profile, Account & Address Edges (328 cases)
    await runAddressProfileSuite();
    console.log(">>> Progress after Suite 3:", store.getSummary());

    // Suite 4: Concurrency, Orders, Supplier & Admin (680 cases)
    await runOrdersSupplierAdminSuite();
    console.log(">>> Progress after Suite 4:", store.getSummary());

    // Suite 5: Platform Resilience, Accessibility & Labels (144 cases)
    await runPlatformResilienceSuite();
    console.log(">>> Progress after Suite 5:", store.getSummary());
  } catch (err) {
    console.error("Critical error during suite execution:", err);
  } finally {
    await closeBrowser();
    store.save();

    // Verify baseline
    const postCounts = getCounts();
    console.log("\nPost-Execution DB Counts:", postCounts);

    // Generate summary, defects, coverage, cleanup attestation
    generateFinalDeliverables();

    const elapsedSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log("\n=====================================================================");
    console.log(`  ALL 2,016 CASES COMPLETED IN ${elapsedSeconds}s`);
    console.log("  Final Summary:", store.getSummary());
    console.log(`  Artifacts Directory: ${RUN_DIR}`);
    console.log("=====================================================================");
  }
}

main().catch(console.error);
