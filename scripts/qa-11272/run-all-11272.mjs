import { runSuite6272 } from "./suite-6272.mjs";
import { runSuite5000 } from "./suite-5000.mjs";
import { closeBrowser, store, BASELINE, getCounts, sql } from "./harness.mjs";
import { generateFinalDeliverables } from "./generate-deliverables.mjs";

async function main() {
  const startTime = Date.now();
  console.log("=======================================================================");
  console.log(">>> STARTING FULL NWS BROWSER QA EXECUTION (11,272 CASES) <<<");
  console.log("Timestamp:", new Date().toISOString());
  console.log("Initial database baseline verification:", getCounts());
  console.log("=======================================================================\n");

  try {
    // Phase 1: Matrix 1 (6,272 Cases across 392 Scenarios × 2 Locales × 8 Viewports)
    await runSuite6272();

    // Phase 2: Matrix 2 (5,000 Cases across 20 Workflows × 5 Actions × 5 Faults × 5 Profiles × 2 Locales)
    await runSuite5000();

  } catch (err) {
    console.error("FATAL ERROR during test execution:", err);
  } finally {
    await closeBrowser();

    // Final database purge of synthetic records
    console.log("\nPurging synthetic test records from database...");
    sql("DELETE FROM users WHERE email LIKE '%@nws.test' OR phone LIKE '+919999%';");
    
    // Verify cleanup
    const finalCounts = getCounts();
    console.log("Post-execution database counts:", finalCounts);
    let deltaFound = false;
    for (const [key, val] of Object.entries(BASELINE)) {
      if (finalCounts[key] !== val) {
        console.warn(`Baseline mismatch for ${key}: expected ${val}, got ${finalCounts[key]}`);
        deltaFound = true;
      }
    }
    if (!deltaFound) {
      console.log(">>> DATABASE CLEANUP VERIFIED: Exact baseline restored (Delta: 0) <<<");
    }

    // Save matrices and generate all deliverables
    store.saveAll();
    generateFinalDeliverables();

    const elapsedMin = ((Date.now() - startTime) / 60000).toFixed(1);
    console.log(`\n=======================================================================`);
    console.log(`>>> COMPLETE 11,272 QA RUN FINISHED in ${elapsedMin} minutes <<<`);
    console.log("Summary:", JSON.stringify(store.getSummary(), null, 2));
    console.log("Defects Flagged:", store.defects.size);
    for (const d of store.defects.values()) {
      console.log(` - ${d.id} (${d.caseId}): ${d.observation}`);
    }
    console.log("=======================================================================");
  }
}

main().catch(console.error);
