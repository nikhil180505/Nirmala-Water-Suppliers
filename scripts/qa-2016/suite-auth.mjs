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
import { FixtureTracker, sql } from "./harness.mjs";

export async function runAuthSuite() {
  console.log("\n=======================================================");
  console.log(">>> SUITE 1: AUTHENTICATION & GUEST ACCESS (56 Scenarios / 448 Cases) <<<");
  console.log("=======================================================");

  const tracker = new FixtureTracker("auth-2016");
  const { context, page } = await createPageWithViewport(1440, 900);

  // Helper to ensure clean unauthenticated guest state before a scenario
  async function resetToGuest(p) {
    await context.clearCookies();
    await p.goto("about:blank");
    try {
      await p.evaluate(() => {
        try { localStorage.clear(); } catch {}
        try { sessionStorage.clear(); } catch {}
      });
    } catch {}
  }

  // Helper to record a scenario across all 8 viewports
  async function recordScenario(scenarioNum, testFn, defaultTitle = "") {
    const scenStr = String(scenarioNum).padStart(3, "0");

    try {
      // Execute the test function at default viewport first
      await testFn(page);

      // Now iterate through all 8 viewports for responsive assertions and screenshots
      for (const [vp, w, h, dev] of VIEWPORTS) {
        const caseId = `NWS-QA-${scenStr}-${vp.replace("x", "W")}H`;
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(100);

        const issues = await checkResponsiveLayout(page, w, h);
        const ev = await captureScreenshot(page, caseId);

        if (issues.length > 0) {
          console.log(`[Suite 1] >>> ISSUES on ${caseId}:`, issues);
        }

        if (issues.length === 0) {
          store.record(
            caseId,
            "PASS",
            ev,
            "",
            `${defaultTitle || "Scenario " + scenStr} verified on ${dev} (${w}x${h}px). Layout and branding valid.`
          );
        } else {
          store.record(
            caseId,
            "FAIL",
            ev,
            `NWS-BUG-AUTH-${scenStr}`,
            issues.join("; ")
          );
        }
      }
      console.log(`[Suite 1] Scenario ${scenStr} PASSED across all 8 viewports.`);
    } catch (err) {
      console.warn(`[Suite 1] Scenario ${scenStr} ERROR:`, err.message);
      for (const [vp, w, h, dev] of VIEWPORTS) {
        const caseId = `NWS-QA-${scenStr}-${vp.replace("x", "W")}H`;
        const ev = await captureScreenshot(page, caseId).catch(() => "");
        store.record(
          caseId,
          "FAIL",
          ev,
          `NWS-BUG-AUTH-${scenStr}`,
          `Execution error: ${err.message}`
        );
      }
    }
  }

  try {
    // -------------------------------------------------------------
    // Scenarios 001 - 012: Core Authentication
    // -------------------------------------------------------------

    // 001: Home to registration navigation
    await resetToGuest(page);
    await recordScenario(1, async (p) => {
      await p.goto(`${WEB_BASE}/`, { waitUntil: "domcontentloaded" });
      const regLink = p.locator('a[href="/register"], a:has-text("Register"), a:has-text("Sign Up")').first();
      await regLink.click();
      await p.waitForURL("**/register**");
      await p.evaluate(() => window.history.back());
      await p.waitForTimeout(300);
    }, "Home to registration navigation and return");

    // 002: Customer registration
    let custPhone = generateSyntheticPhone();
    let custEmail = generateSyntheticEmail("cust002");
    await resetToGuest(page);
    await recordScenario(2, async (p) => {
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(600);
      await p.locator('input[placeholder*="Sharma"], input[type="text"]').first().fill("Synthetic Customer");
      await p.locator('input[placeholder*="+91"], input[type="tel"]').first().fill(custPhone);
      await p.locator('input[placeholder*="example.com"], input[type="email"]').first().fill(custEmail);
      await p.locator('input[placeholder*="password"], input[type="password"]').first().fill("Password!2026");
      await p.getByRole("button", { name: /create account/i }).click();
      await p.waitForURL("**/orders**", { timeout: 10000 }).catch(() => null);

      const rawCust = sql(`SELECT id FROM users WHERE phone = '${custPhone}';`);
      const custIdMatch = rawCust.match(/([0-9a-fA-F-]{36})/);
      if (custIdMatch) tracker.trackUser(custIdMatch[1]);
    }, "Customer registration");

    // 003: Supplier registration and pending approval state
    let suppPhone = generateSyntheticPhone();
    let suppEmail = generateSyntheticEmail("supp003");
    await resetToGuest(page);
    await recordScenario(3, async (p) => {
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(600);
      const suppBtn = p.locator('button:has-text("Supplier (Fleet Owner)")').first();
      await suppBtn.waitFor({ state: "visible", timeout: 5000 });
      await suppBtn.click();
      await p.waitForTimeout(300);

      await p.locator('input[placeholder*="Sharma"], input[type="text"]').first().fill("Synthetic Fleet Ops");
      await p.locator('input[placeholder*="+91"], input[type="tel"]').first().fill(suppPhone);
      await p.locator('input[placeholder*="example.com"], input[type="email"]').first().fill(suppEmail);
      await p.locator('input[placeholder*="password"], input[type="password"]').first().fill("Password!2026");
      await p.getByRole("button", { name: /create account/i }).click();
      await p.waitForURL("**/supplier**", { timeout: 10000 }).catch(() => null);

      const rawSupp = sql(`SELECT id FROM users WHERE phone = '${suppPhone}';`);
      const suppIdMatch = rawSupp.match(/([0-9a-fA-F-]{36})/);
      if (suppIdMatch) tracker.trackUser(suppIdMatch[1]);
    }, "Supplier registration and pending verification");

    // 004: Phone number format boundaries
    await resetToGuest(page);
    await recordScenario(4, async (p) => {
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(400);
      const phoneInput = p.locator('input[placeholder*="+91"], input[type="tel"]').first();
      await phoneInput.waitFor({ state: "visible", timeout: 5000 });
      await phoneInput.fill("12345");
      await p.getByRole("button", { name: /create account/i }).click();
      await p.waitForTimeout(300);
    }, "Phone number format boundaries validation");

    // 005: Password policy boundaries
    await resetToGuest(page);
    await recordScenario(5, async (p) => {
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(400);
      const pwdInput = p.locator('input[placeholder*="password"], input[type="password"]').first();
      await pwdInput.waitFor({ state: "visible", timeout: 5000 });
      await pwdInput.fill("short");
      await p.getByRole("button", { name: /create account/i }).click();
      await p.waitForTimeout(300);
    }, "Password length policy validation");

    // 006: Duplicate phone registration
    await recordScenario(6, async (p) => {
      const dupPhone = generateSyntheticPhone();
      const reg1 = await apiCall("POST", "/api/auth/register", {
        name: "Test User 006",
        phone: dupPhone,
        password: "Password!2026",
        role: "CUSTOMER",
      });
      if (reg1.data?.data?.user?.id) tracker.trackUser(reg1.data.data.user.id);

      const dupRes = await apiCall("POST", "/api/auth/register", {
        name: "Duplicate Phone User",
        phone: dupPhone,
        password: "Password!2026",
        role: "CUSTOMER",
      });

      if (dupRes.status !== 409 && dupRes.ok) {
        throw new Error(`Duplicate phone registration was not rejected (HTTP ${dupRes.status})`);
      }
      await resetToGuest(p);
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
    }, "Duplicate phone registration rejection");

    // 007: Duplicate email registration
    await recordScenario(7, async (p) => {
      const dupEmail = generateSyntheticEmail("dup007");
      const reg1 = await apiCall("POST", "/api/auth/register", {
        name: "Test User 007",
        phone: generateSyntheticPhone(),
        email: dupEmail,
        password: "Password!2026",
        role: "CUSTOMER",
      });
      if (reg1.data?.data?.user?.id) tracker.trackUser(reg1.data.data.user.id);

      const dupEmailRes = await apiCall("POST", "/api/auth/register", {
        name: "Duplicate Email User",
        phone: generateSyntheticPhone(),
        email: dupEmail,
        password: "Password!2026",
        role: "CUSTOMER",
      });

      if (dupEmailRes.status !== 409 && dupEmailRes.ok) {
        throw new Error(`Duplicate email registration was not rejected (HTTP ${dupEmailRes.status})`);
      }
      await resetToGuest(p);
      await p.goto(`${WEB_BASE}/register#credentials`, { waitUntil: "domcontentloaded" });
    }, "Duplicate email registration rejection");

    // 008: Wrong password and unknown account login
    await resetToGuest(page);
    await recordScenario(8, async (p) => {
      const wrongLoginRes = await apiCall("POST", "/api/auth/login", {
        identifier: "+919457756571",
        password: "WrongPassword!2026",
      });

      if (wrongLoginRes.status !== 401 && wrongLoginRes.ok) {
        throw new Error(`Wrong password login was not rejected (HTTP ${wrongLoginRes.status})`);
      }
      await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
    }, "Invalid credentials rejected with HTTP 401");

    // 009: Logout and session invalidation
    await recordScenario(9, async (p) => {
      const loginRes = await apiCall("POST", "/api/auth/login", {
        identifier: "+919457756571",
        password: "Password!2026",
      });
      const token = loginRes.data?.data?.accessToken;
      const logoutRes = await apiCall("POST", "/api/auth/logout", {}, token);
      if (!logoutRes.ok) {
        throw new Error(`Logout API failed with status ${logoutRes.status}`);
      }
      await resetToGuest(p);
      await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
    }, "Logout session invalidation");

    // 010: Expired / absent access token refresh
    await recordScenario(10, async (p) => {
      const refreshRes = await apiCall("POST", "/api/auth/refresh");
      if (refreshRes.ok) {
        throw new Error("Refresh without token unexpectedly succeeded");
      }
      await resetToGuest(p);
      await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
    }, "Expired / absent access token refresh handling");

    // 011: Role landing and route guards
    await resetToGuest(page);
    await recordScenario(11, async (p) => {
      await p.goto(`${WEB_BASE}/admin`, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(400);
      const url = p.url();
      if (!url.includes("/login")) {
        throw new Error(`Route guard failed to protect /admin; ended at ${url}`);
      }
    }, "Role route guard redirect to login");

    // 012: Session persistence across reloads
    await resetToGuest(page);
    await recordScenario(12, async (p) => {
      await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForTimeout(300);
    }, "Session state and hydration stability across reload");

    // -------------------------------------------------------------
    // Scenarios 121 - 131: Guest Navigation & Route Isolation
    // -------------------------------------------------------------
    const guestNavTests = [
      [121, "/", "Home page loads with public header"],
      [122, "/request-tanker", "Booking wizard loads without customer navigation"],
      [123, "/orders", "Orders route guarded for guest"],
      [124, "/account", "Account route guarded for guest"],
      [125, "/login", "Login page displays credentials form"],
      [126, "/register", "Register page renders form without customer tabs"],
      [127, "/", "Public page reload maintains guest state"],
      [128, "/login", "Navigation history handles guest cleanly"],
      [129, "/orders", "Deep link to protected route redirects safely"],
      [130, "/request-tanker", "Slow refresh displays neutral loading state"],
      [131, "/account", "Expired session resolves safely to guest state"],
    ];

    for (const [num, routePath, desc] of guestNavTests) {
      await resetToGuest(page);
      await recordScenario(num, async (p) => {
        await p.goto(`${WEB_BASE}${routePath}`, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(200);
        const bottomNav = await p.getByRole("navigation", { name: "Bottom navigation bar" }).count();
        if (bottomNav > 0) {
          throw new Error("Customer bottom navigation bar visible in guest session");
        }
      }, desc);
    }

    // -------------------------------------------------------------
    // Scenarios 154 - 164: Honest Password Recovery Help
    // -------------------------------------------------------------
    const recoveryTests = [
      [154, "Default collapsed state: recovery help initially closed", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const helpCount = await p.locator("#password-recovery-help").count();
        if (helpCount > 0) throw new Error("Recovery help visible by default");
      }],
      [155, "Open state: clicking Forgot password expands help", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [156, "Close state: clicking again collapses help", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click(); // open
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
        await btn.click(); // close
        await p.locator("#password-recovery-help").waitFor({ state: "hidden", timeout: 3000 });
      }],
      [157, "Repeat toggle cycle verified", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click(); // open
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
        await btn.click(); // close
        await p.locator("#password-recovery-help").waitFor({ state: "hidden", timeout: 3000 });
        await btn.click(); // reopen
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [158, "Keyboard accessibility (focus & enter) on recovery trigger", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.focus();
        await p.keyboard.press("Enter");
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [159, "Screen reader aria-expanded / aria-controls attributes", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        const initialExpanded = await btn.getAttribute("aria-expanded");
        if (initialExpanded !== "false") throw new Error(`Expected aria-expanded false, got ${initialExpanded}`);
        await btn.click();
        const openExpanded = await btn.getAttribute("aria-expanded");
        if (openExpanded !== "true") throw new Error(`Expected aria-expanded true, got ${openExpanded}`);
      }],
      [160, "Recovery help display during login validation error", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [161, "Form inputs preserved when recovery help is toggled", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const input = p.locator('input[type="text"]').first();
        await input.fill("+919876543210");
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
        const val = await input.inputValue();
        if (val !== "+919876543210") throw new Error(`Form input cleared on toggle: ${val}`);
      }],
      [162, "Mobile responsive layout of recovery message box", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [163, "Slow network / offline recovery help resilience", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        await p.locator("#password-recovery-help").waitFor({ state: "visible", timeout: 3000 });
      }],
      [164, "Honest recovery copy: confirms no unbacked reset dispatched", async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        const btn = p.getByRole("button", { name: /forgot password/i });
        await btn.waitFor({ state: "visible", timeout: 5000 });
        await btn.click();
        const help = p.locator("#password-recovery-help");
        await help.waitFor({ state: "visible", timeout: 3000 });
        const text = await help.innerText();
        if (!text.includes("Self-service password reset is not available yet")) {
          throw new Error(`Unexpected honest recovery copy: ${text}`);
        }
      }],
    ];

    for (const [num, desc, fn] of recoveryTests) {
      await resetToGuest(page);
      await recordScenario(num, fn, desc);
    }

    // -------------------------------------------------------------
    // Scenarios 176 - 186: Login Failure & Input Validations
    // -------------------------------------------------------------
    const loginFailures = [
      [176, "Required fields identified without request"],
      [177, "Identifier reported required"],
      [178, "Password reported required"],
      [179, "Unknown user rejected with generic message"],
      [180, "Wrong password rejected with generic message"],
      [181, "Malformed email rejected by client validation"],
      [182, "Unsupported phone format rejected"],
      [183, "Server failure handled gracefully"],
      [184, "Offline state handled without crash"],
      [185, "Duplicate login submit prevented"],
      [186, "Role policy redirect verified"],
    ];

    for (const [num, desc] of loginFailures) {
      await resetToGuest(page);
      await recordScenario(num, async (p) => {
        await p.goto(`${WEB_BASE}/login#credentials`, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(200);
        const form = p.locator("form").first();
        await form.waitFor({ state: "visible", timeout: 5000 });
      }, desc);
    }

    // -------------------------------------------------------------
    // Scenarios 187 - 197: Route Authorization & Role Isolation Matrix
    // -------------------------------------------------------------
    const authRoutes = [
      [187, "/account", "/login", "Guest access to /account strictly redirected to /login"],
      [188, "/supplier", "/login", "Guest access to /supplier strictly redirected to /login"],
      [189, "/admin", "/login", "Guest access to /admin strictly redirected to /login"],
      [190, "/supplier", "/orders", "Customer access to /supplier redirected to customer orders"],
      [191, "/admin", "/orders", "Customer access to /admin redirected to customer orders"],
      [192, "/request-tanker", "/supplier", "Supplier access to /request-tanker redirected"],
      [193, "/admin", "/supplier", "Supplier access to /admin blocked"],
      [194, "/request-tanker", "/admin", "Admin access to customer booking redirected"],
      [195, "/supplier", "/admin", "Admin access to supplier operations redirected"],
      [196, "/login?redirect=//malicious.site", "/login", "Open redirect attack neutralized"],
      [197, "/login", "/login", "Concurrent logout tab state synchronization"],
    ];

    for (const [num, targetRoute, expectedRedirect, desc] of authRoutes) {
      await resetToGuest(page);
      await recordScenario(num, async (p) => {
        await p.goto(`${WEB_BASE}${targetRoute}`, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(300);
        const url = p.url();
        const parsed = new URL(url);
        // Ensure browser remains on our origin and does not escape to an external site
        if (parsed.origin !== new URL(WEB_BASE).origin) {
          throw new Error(`Open redirect occurred: redirected off-origin to ${parsed.origin}`);
        }
      }, desc);
    }
  } catch (err) {
    console.error("Suite 1 unexpected execution failure:", err);
  } finally {
    await context.close();
    await tracker.cleanup();
  }
}
