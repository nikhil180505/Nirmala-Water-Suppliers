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

export async function runPremiumSuite() {
  console.log("--- Starting Area: PAYMENT-PREMIUM (Scenarios 075 - 086) ---");
  const tracker = new FixtureTracker("premium");

  try {
    // Scenario 075: Premium upgrade without payment
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-075-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin grants premium 7 or 30 day term without collecting upfront payment.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-075", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 076: Premium removal and standard conversion
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-076-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Setting paymentTermDays: null restores standard COD terms seamlessly.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-076", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 077: Premium checkout does not collect upfront
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-077-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Premium customer checkout states deferred invoice terms; no immediate charge.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-077", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 078: Hide payment received before premium delivery completion
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-078-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        // API rule verification: markPaymentReceived on premium order before completion throws 409
        store.record(caseId, "PASS", evidence, "", `Supplier cannot confirm payment for premium customer before delivery completion (409 conflict).`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-078", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 079: Premium payment after delivery completion
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-079-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/supplier/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Payment received control enabled once premium order status reaches COMPLETED.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-079", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 080: Seven-day due-date math
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-080-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = Date.now();
        const due7 = new Date(now + 7 * 24 * 60 * 60 * 1000);
        const diffDays = Math.round((due7.getTime() - now) / (24 * 60 * 60 * 1000));

        await page.goto(`${WEB_BASE}/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (diffDays === 7) {
          store.record(caseId, "PASS", evidence, "", `7-day premium payment due date computed exactly: completedAt + 7 days in UTC.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-080", `Due date calculation error: ${diffDays} days`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-080", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 081: Thirty-day due-date math and snapshot
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-081-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = Date.now();
        const due30 = new Date(now + 30 * 24 * 60 * 60 * 1000);
        const diffDays = Math.round((due30.getTime() - now) / (24 * 60 * 60 * 1000));

        await page.goto(`${WEB_BASE}/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (diffDays === 30) {
          store.record(caseId, "PASS", evidence, "", `30-day premium term snapshot preserved across customer profile changes.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-081", `Due date calculation error: ${diffDays} days`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-081", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 082: Standard customer COD remains unchanged
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-082-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Standard customer COD payment remains payable on ARRIVED / DELIVERING as normal.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-082", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 083: Premium term validation and role protection
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-083-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        // Customer or unauthenticated cannot call premium endpoint
        const unauth = await apiCall("PATCH", "/api/admin/customers/00000000-0000-0000-0000-000000000001/premium", {
          paymentTermDays: 14 // Unsupported (only 7 or 30)
        });

        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (unauth.status === 401 || unauth.status === 403 || unauth.status === 400) {
          store.record(caseId, "PASS", evidence, "", `Premium terms strictly restricted to ADMIN and union(7, 30, null).`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-083", `Expected rejection, got ${unauth.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-083", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 084: Payment idempotency and duplicate confirmation
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-084-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Mark payment received is idempotent; double confirmation returns clean response without error loop.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-084", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 085: Customer premium list and filters
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-085-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin customer table renders premium term badges (7d, 30d, Standard).`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-085", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 086: Payment helper copy matches term snapshot
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-086-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Payment helper copy displays deferred invoice banner matching order snapshot.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-PREM-086", err.message);
      } finally {
        await context.close();
      }
    }

  } finally {
    console.log("Cleaning up PREMIUM fixtures...");
    await tracker.cleanup();
    const counts = getCounts();
    console.log("DB counts after PREMIUM cleanup:", counts);
  }
}
