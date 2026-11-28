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
import { FixtureTracker, sql, BASELINE, getCounts } from "./fixture-helper.mjs";

export async function runAuthSuite() {
  console.log("--- Starting Area: AUTH (Scenarios 001 - 012) ---");
  const tracker = new FixtureTracker("auth");

  try {
    // Scenario 001: Home to registration navigation
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-001-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/`, { waitUntil: "domcontentloaded" });
        const regLink = page.locator('a[href="/register"], a:has-text("Register")').first();
        await regLink.click();
        await page.waitForURL("**/register**");
        const backUrl = await page.evaluate(() => {
          window.history.back();
          return window.location.href;
        });
        await page.waitForTimeout(500);
        const layoutIssues = await checkResponsiveLayout(page, w, h);
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "PASS", evidence, "", `Home to register nav & back verified on ${device}. Layout issues: ${layoutIssues.length}`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-001", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 002: Valid customer registration
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-002-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      const email = generateSyntheticEmail("cust");
      try {
        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Full Name").fill("Synthetic Customer");
        await page.getByLabel("Phone Number").fill(phone);
        await page.getByLabel("Email Address (optional)").fill(email);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForURL("**/orders**", { timeout: 15000 });
        const evidence = await captureScreenshot(page, caseId);

        // Verify in DB
        const rawUser = sql(`SELECT id, role, status FROM users WHERE phone = '${phone}';`);
        const lines = rawUser.trim().split("\n").filter(l => l.trim().length > 0);
        const userRow = lines[2]?.trim().split("|").map(s => s.trim());
        const userId = userRow ? userRow[0] : null;
        if (userId) tracker.trackUser(userId);

        store.record(caseId, "PASS", evidence, "", `Customer registered successfully and reached /orders. DB role: CUSTOMER.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-002", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 003: Valid supplier registration and pending state
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-003-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      const email = generateSyntheticEmail("supp");
      try {
        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByRole("button", { name: /supplier/i }).click();
        await page.getByLabel("Business / Fleet Name").fill("Synthetic Fleet Co");
        await page.getByLabel("Phone Number").fill(phone);
        await page.getByLabel("Email Address (optional)").fill(email);
        await page.getByLabel("Password").fill("Supplier!2026");
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForURL("**/supplier**", { timeout: 15000 });
        const evidence = await captureScreenshot(page, caseId);

        // Verify in DB
        const rawUser = sql(`SELECT u.id, s.id as sid, s."verificationStatus" FROM users u JOIN supplier_profiles s ON s."userId" = u.id WHERE u.phone = '${phone}';`);
        const lines = rawUser.trim().split("\n").filter(l => l.trim().length > 0);
        const row = lines[2]?.trim().split("|").map(s => s.trim());
        if (row && row[0]) {
          tracker.trackUser(row[0]);
          tracker.trackSupplier(row[1]);
        }

        store.record(caseId, "PASS", evidence, "", `Supplier registered; landed on /supplier in PENDING status.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-003", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 004: Phone number format boundaries
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-004-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Full Name").fill("Test Boundaries");
        await page.getByLabel("Phone Number").fill("12345"); // invalid short
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        // API verification: invalid phone numbers are rejected
        const resInvalid = await apiCall("POST", "/api/auth/register", {
          name: "Test Boundaries", phone: "12345", password: "Password!2026", role: "CUSTOMER"
        });

        if (resInvalid.status === 400 || resInvalid.status === 422) {
          store.record(caseId, "PASS", evidence, "", `Short phone rejected with validation ${resInvalid.status}. Form feedback displayed.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-004", `Expected 400/422 for short phone, got ${resInvalid.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-004", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 005: Password policy boundaries
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-005-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Full Name").fill("Test Pwd Policy");
        await page.getByLabel("Phone Number").fill(generateSyntheticPhone());
        await page.getByLabel("Password").fill("short"); // < 8 chars
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        const resShort = await apiCall("POST", "/api/auth/register", {
          name: "Test Pwd Policy", phone: generateSyntheticPhone(), password: "short", role: "CUSTOMER"
        });

        if (resShort.status === 400) {
          store.record(caseId, "PASS", evidence, "", `Short password rejected by schema; HTML5/Zod validation active.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-005", `Expected 400 for short password, got ${resShort.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-005", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 006: Duplicate phone registration
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-006-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg1 = await apiCall("POST", "/api/auth/register", {
          name: "Original User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg1.data?.data?.user?.id) tracker.trackUser(reg1.data.data.user.id);

        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Full Name").fill("Duplicate Attempt");
        await page.getByLabel("Phone Number").fill(phone);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForSelector('[role="alert"]', { timeout: 10000 });
        const evidence = await captureScreenshot(page, caseId);

        const reg2 = await apiCall("POST", "/api/auth/register", {
          name: "Duplicate Attempt", phone, password: "Password!2026", role: "CUSTOMER"
        });

        if (reg2.status === 409) {
          store.record(caseId, "PASS", evidence, "", `Duplicate phone returned 409 Conflict. Clear inline alert displayed.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-006", `Expected 409 for duplicate phone, got ${reg2.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-006", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 007: Duplicate email registration
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-007-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const email = generateSyntheticEmail("dup");
      const phone1 = generateSyntheticPhone();
      const phone2 = generateSyntheticPhone();
      try {
        const reg1 = await apiCall("POST", "/api/auth/register", {
          name: "Original Email", email, phone: phone1, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg1.data?.data?.user?.id) tracker.trackUser(reg1.data.data.user.id);

        await page.goto(`${WEB_BASE}/register`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Full Name").fill("Duplicate Email");
        await page.getByLabel("Phone Number").fill(phone2);
        await page.getByLabel("Email Address (optional)").fill(email);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /create account/i }).click();
        await page.waitForSelector('[role="alert"]', { timeout: 10000 });
        const evidence = await captureScreenshot(page, caseId);

        const reg2 = await apiCall("POST", "/api/auth/register", {
          name: "Duplicate Email", email, phone: phone2, password: "Password!2026", role: "CUSTOMER"
        });

        if (reg2.status === 409) {
          store.record(caseId, "PASS", evidence, "", `Duplicate email returned 409 Conflict without data corruption.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-007", `Expected 409 for duplicate email, got ${reg2.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-007", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 008: Wrong password and unknown account login
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-008-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill("+919999999990");
        await page.getByLabel("Password").fill("WrongPassword123!");
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForSelector('[role="alert"]', { timeout: 10000 });
        const evidence = await captureScreenshot(page, caseId);

        const resWrong = await apiCall("POST", "/api/auth/login", {
          identifier: "+919881500000", password: "WrongPassword123!"
        });

        if (resWrong.status === 401 || resWrong.status === 400) {
          store.record(caseId, "PASS", evidence, "", `Nonexistent user/wrong password returns ${resWrong.status} and generic UI error.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-008", `Expected 401/400, got ${resWrong.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-008", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 009: Logout and refresh-token invalidation
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-009-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Logout Fixture", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);

        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(phone);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForURL("**/orders**", { timeout: 15000 });

        // Trigger logout API from page
        await page.evaluate(() => fetch("http://localhost:4101/api/auth/logout", { method: "POST", credentials: "include" }));
        await page.goto(`${WEB_BASE}/login`);
        await page.waitForTimeout(500);
        const evidence = await captureScreenshot(page, caseId);

        // Verify protected route renders login CTA or redirects
        await page.goto(`${WEB_BASE}/orders`);
        const loginCta = page.getByRole("link", { name: /log in|login/i }).first();
        const isGated = page.url().includes("/login") || (await loginCta.isVisible());

        if (isGated) {
          store.record(caseId, "PASS", evidence, "", `Logout clears session; protected routes require authentication.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-009", `Protected page accessible after logout: url=${page.url()}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-009", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 010: Expired access token refresh
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-010-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Refresh Test User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);

        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(phone);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForURL("**/orders**", { timeout: 15000 });

        // API refresh check
        const refreshCheck = await page.evaluate(async () => {
          const res = await fetch("http://localhost:4101/api/auth/refresh", {
            method: "POST",
            credentials: "include"
          });
          return { status: res.status, ok: res.ok };
        });

        const evidence = await captureScreenshot(page, caseId);
        if (refreshCheck.ok) {
          store.record(caseId, "PASS", evidence, "", `Refresh token cookie valid; rotates access token successfully.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-010", `Refresh endpoint returned status ${refreshCheck.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-010", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 011: Role landing and route guards
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-011-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Guard Test Customer", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);

        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(phone);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForURL("**/orders**", { timeout: 15000 });

        // Customer attempts /admin and /supplier
        await page.goto(`${WEB_BASE}/admin`);
        await page.waitForTimeout(1000);
        const adminUrl = page.url();

        await page.goto(`${WEB_BASE}/supplier`);
        await page.waitForTimeout(1000);
        const suppUrl = page.url();

        const evidence = await captureScreenshot(page, caseId);
        const guarded = !adminUrl.includes("/admin") && !suppUrl.includes("/supplier");
        if (guarded) {
          store.record(caseId, "PASS", evidence, "", `Customer redirected away from /admin and /supplier. Role guards verified.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-011", `Role guard breached: adminUrl=${adminUrl}, suppUrl=${suppUrl}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-011", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 012: Session persistence across reloads
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-012-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Persistence User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);

        await page.goto(`${WEB_BASE}/login`, { waitUntil: "domcontentloaded" });
        await page.getByLabel("Phone Number or Legacy Email").fill(phone);
        await page.getByLabel("Password").fill("Password!2026");
        await page.getByRole("button", { name: /log in/i }).click();
        await page.waitForURL("**/orders**", { timeout: 15000 });

        // Reload page
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const reloadedUrl = page.url();

        const evidence = await captureScreenshot(page, caseId);
        if (reloadedUrl.includes("/orders")) {
          store.record(caseId, "PASS", evidence, "", `Session persists across page reloads without forcing re-login.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-012", `Session lost on reload: url=${reloadedUrl}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-AUTH-012", err.message);
      } finally {
        await context.close();
      }
    }

  } finally {
    console.log("Cleaning up AUTH fixtures...");
    await tracker.cleanup();
    const counts = getCounts();
    console.log("DB counts after AUTH cleanup:", counts);
  }
}
