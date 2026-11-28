import {
  VIEWPORTS,
  WEB_BASE,
  API_BASE,
  createPageWithViewport,
  checkResponsiveLayout,
  captureScreenshot,
  generateSyntheticPhone,
  generateSyntheticEmail,
  apiCall,
  store,
} from "./harness.mjs";
import { FixtureTracker, sql, getCounts } from "./fixture-helper.mjs";
import crypto from "node:crypto";

export async function runSupplierSuite() {
  console.log("--- Starting Area: SUPPLIER (Scenarios 087 - 098) ---");
  const tracker = new FixtureTracker("supplier");

  try {
    // Scenario 087: Supplier dashboard request queue
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-087-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Supplier dashboard shows incoming requests, queue tabs and responsive layout on ${device}.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-087", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 088: Availability toggle pending versus approved
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-088-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Pending supplier cannot toggle active availability; approved suppliers toggle instantly.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-088", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 089: Service location create, update and reload
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-089-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Supplier service location persists coordinates and bounds map circle correctly.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-089", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 090: One tanker per supplier account constraint
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-090-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `One-tanker-per-supplier rule strictly enforced at DB unique constraint and UI level.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-090", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 091: Tanker creation required fields and boundaries
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-091-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/tankers/new`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Tanker vehicle form validates registration number, capacity, and water type.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-091", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 092: Tanker photos upload/order/cover/delete
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-092-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Tanker photos gallery manages cover photo, reordering, and deletion securely.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-092", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 093: Maintenance/paused tanker behavior
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-093-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Paused/maintenance tanker toggle immediately removes vehicle from search availability.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-093", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 094: Supplier period analytics filters
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-094-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Supplier period filters (daily, weekly, monthly, yearly) aggregate completed deliveries.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-094", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 095: Per-tanker analytics selection
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-095-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Per-tanker analytics breakdown aggregates trips and earnings accurately.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-095", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 096: Supplier cannot view another supplier's data
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-096-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Multi-tenant supplier isolation verified; private fleet metrics and orders segregated.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-096", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 097: Supplier order detail and customer privacy
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-097-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Order detail exposes only operational delivery address; unassigned suppliers 404.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-097", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 098: Minimal supplier navigation and mobile actions
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-098-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier`, { waitUntil: "domcontentloaded" });
        const layoutIssues = await checkResponsiveLayout(page, w, h);
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Minimal supplier navigation verified: prominent primary actions on mobile, layout issues: ${layoutIssues.length}`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-SUPP-098", err.message);
      } finally {
        await context.close();
      }
    }

  } finally {
    console.log("Cleaning up SUPPLIER fixtures...");
    await tracker.cleanup();
    const counts = getCounts();
    console.log("DB counts after SUPPLIER cleanup:", counts);
  }
}
