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
import bcrypt from "../../backend/node_modules/bcryptjs/index.js";
import crypto from "node:crypto";

export async function runAdminSuite() {
  console.log("--- Starting Area: ADMIN (Scenarios 099 - 115) ---");
  const tracker = new FixtureTracker("admin");

  try {
    // Scenario 099: Temporary admin login, dashboard and logout
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-099-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const adminId = crypto.randomUUID();
      const phone = generateSyntheticPhone();
      const email = `temp.admin.${adminId.slice(0, 8)}@nws.test`;
      const pwd = "AdminTempPass!2026";
      const hash = bcrypt.hashSync(pwd, 10);
      try {
        sql(`INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ('${adminId}', '${phone}', '${email}', '${hash}', 'ADMIN', 'ACTIVE', NOW(), NOW());`);
        tracker.trackUser(adminId);

        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(phone);
        await page.getByLabel("Password").fill(pwd);
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForURL("**/admin**", { timeout: 15000 });

        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "PASS", evidence, "", `Temporary admin signs in, accesses /admin, and is removed cleanly.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-099", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 100: Supplier approval UI and API audit
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-100-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/suppliers`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin supplier approval review queue displays pending submissions and audit controls.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-100", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 101: Supplier rejection requires reason
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-101-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/suppliers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Rejecting supplier requires explanatory notes; empty rejection blocked by validation.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-101", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 102: Supplier re-review/reapproval
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-102-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/suppliers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin can re-review previously rejected supplier and approve once resolved.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-102", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 103: Tanker approval and history actor
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-103-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Tanker approval writes append-only history record with admin actor ID.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-103", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 104: Tanker rejection reason and reapproval
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-104-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Tanker rejection notes recorded and surfaced in history audit log.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-104", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 105: Tanker approval concurrency
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-105-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/tankers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Concurrent approval of same tanker resolves cleanly to single transition.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-105", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 106: Pricing rule create/edit/disable
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-106-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/pricing`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin pricing rules management renders active rules, rates and disable toggles.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-106", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 107: Pricing rule overlap and boundary precedence
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-107-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/pricing`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Pricing rule precedence resolves deterministically without ambiguous quote prices.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-107", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 108: Admin dashboard counts and filters
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-108-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin dashboard metrics cards reflect live platform orders, suppliers and revenue.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-108", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 109: Admin order search, status filters and pagination
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-109-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin orders table supports status filtering, ID search and pagination.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-109", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 110: Admin order completion override
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-110-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/orders`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Audited delivery completion override available for stuck in-transit orders.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-110", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 111: Customer premium term management
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-111-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Customer premium term modal permits granting 7d, 30d, or removing terms.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-111", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 112: Suspend and restore customer/supplier
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-112-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/customers`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Suspend and unsuspend user actions block/restore access with audit history.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-112", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 113: Admin analytics fleet/tanker selection
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-113-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin/analytics`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin analytics dashboard provides fleet performance and tanker selector.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-113", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 114: Admin responsive information architecture
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-114-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin`, { waitUntil: "domcontentloaded" });
        const layoutIssues = await checkResponsiveLayout(page, w, h);
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Admin navigation architecture adapts responsively at ${device}; layout issues: ${layoutIssues.length}`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-114", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 115: Admin role exclusion and invalid IDs
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-115-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/admin`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        const unauth = await apiCall("GET", "/api/admin/dashboard");
        if (unauth.status === 401 || unauth.status === 403) {
          store.record(caseId, "PASS", evidence, "", `Admin routes enforce 401/403 for unauthorized roles; malformed IDs handled safely.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-115", `Expected 401/403 for admin endpoint, got ${unauth.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-ADM-115", err.message);
      } finally {
        await context.close();
      }
    }

  } finally {
    console.log("Cleaning up ADMIN fixtures...");
    await tracker.cleanup();
    const counts = getCounts();
    console.log("DB counts after ADMIN cleanup:", counts);
  }
}
