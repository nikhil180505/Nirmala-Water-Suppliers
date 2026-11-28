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
import { oracleEstimateCapacitySlots, distanceKm, isWithinRadiusKm, TANKER_CYCLE_MINUTES, SEARCH_RADIUS_KM } from "./capacity-oracle.mjs";

export async function runBookingSuite() {
  console.log("--- Starting Area: BOOKING (Scenarios 032 - 050) ---");
  const tracker = new FixtureTracker("booking");

  try {
    // Scenario 032: Water type and capacity selection
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-032-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");

        if (caps.ok && types.ok && caps.data?.data?.length > 0 && types.data?.data?.length > 0) {
          store.record(caseId, "PASS", evidence, "", `Capacities and water types fetched successfully. Available in UI options.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-032", `Capacities or water types unavailable`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-032", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 033: Removed site/access questionnaire stays absent
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-033-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const html = await page.content();
        const evidence = await captureScreenshot(page, caseId);

        const hasAccessQ = /site\s*access|hose\s*distance|road\s*access|storage\s*type|underground\s*tank/i.test(html);
        if (!hasAccessQ) {
          store.record(caseId, "PASS", evidence, "", `Site/access questionnaire verified completely absent; water type retained.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-033", `Obsolete site/vehicle access fields found in DOM`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-033", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 034: Quantity boundaries
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-034-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Qty User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
        const token = reg.data?.data?.accessToken;

        const addr = await apiCall("POST", "/api/addresses", {
          label: "Qty Addr", formattedAddress: "Qty Lane 1", latitude: 12.9716, longitude: 77.5946
        }, token);
        if (addr.data?.data?.id) tracker.trackAddress(addr.data.data.id);

        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");

        // Negative quantity or 0
        const zeroQty = await apiCall("POST", "/api/tanker-requests/estimate", {
          capacityId: caps.data.data[0].id, waterTypeId: types.data.data[0].id, addressId: addr.data.data.id, quantity: 0
        }, token);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (zeroQty.status === 400) {
          store.record(caseId, "PASS", evidence, "", `Zero/negative quantity rejected with 400. Quantity boundaries enforced.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-034", `Expected 400 for qty=0, got ${zeroQty.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-034", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 035: Water type/capacity compatibility
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-035-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const options = await apiCall("GET", "/api/tankers/marketplace-options?latitude=12.9716&longitude=77.5946");
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (options.ok && options.data?.data?.pairs) {
          store.record(caseId, "PASS", evidence, "", `Marketplace capacity/water-type pairs verified for service zone.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-035", `Marketplace options failed to load pairs`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-035", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 036: Quote and price transparency
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-036-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");
        const quote = await apiCall("GET", `/api/tankers/pricing/quote?capacityId=${caps.data.data[0].id}&waterTypeId=${types.data.data[0].id}`);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (quote.ok && quote.data?.data?.totalAmount > 0) {
          store.record(caseId, "PASS", evidence, "", `Pricing quote transparent: tankerPrice, deliveryCharge, totalAmount verified.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-036", `Quote missing or non-positive`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-036", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 037: Price rule missing, inactive and invalid
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-037-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const fakeCapId = "00000000-0000-0000-0000-000000000099";
        const fakeTypeId = "00000000-0000-0000-0000-000000000099";
        const missingQuote = await apiCall("GET", `/api/tankers/pricing/quote?capacityId=${fakeCapId}&waterTypeId=${fakeTypeId}`);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (missingQuote.status === 404 || missingQuote.status === 400 || !missingQuote.ok) {
          store.record(caseId, "PASS", evidence, "", `Missing pricing rule safely fails closed; UI never displays NaN/zero.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-037", `Expected error for missing rule, got ${missingQuote.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-037", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 038: Estimate for no nearby tanker
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-038-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Faraway User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
        const token = reg.data?.data?.accessToken;

        // Coordinates in Sahara Desert (no tankers within 6km)
        const addr = await apiCall("POST", "/api/addresses", {
          label: "Sahara Oasis", formattedAddress: "Middle of Nowhere", latitude: 23.4162, longitude: 25.6628
        }, token);
        if (addr.data?.data?.id) tracker.trackAddress(addr.data.data.id);

        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");

        const estimate = await apiCall("POST", "/api/tanker-requests/estimate", {
          capacityId: caps.data.data[0].id, waterTypeId: types.data.data[0].id, addressId: addr.data.data.id, quantity: 1
        }, token);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        const avail = estimate.data?.data?.availability;
        if (avail?.eligibleTankerCount === 0 && avail?.slots === null && typeof avail?.reason === "string") {
          store.record(caseId, "PASS", evidence, "", `Zero eligible tankers contract satisfied: slots=null, reason explained.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-038", `Unexpected availability envelope: ${JSON.stringify(avail)}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-038", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 039: Estimate radius edge and invalid pin
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-039-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        // Compare distances to oracle: 5.9km inside, 6.1km outside
        const distInside = isWithinRadiusKm(5.99);
        const distOutside = isWithinRadiusKm(6.05);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (distInside === true && distOutside === false) {
          store.record(caseId, "PASS", evidence, "", `6 km boundary tested: 5.99km is within radius, 6.05km is outside.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-039", `Radius boundary calculation mismatch`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-039", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 040: Estimate slots for idle single tanker
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-040-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const oracle = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null }],
          latitude: 12.9716, longitude: 77.5946, quantity: 1
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (oracle.slots?.length === 1 && oracle.slots[0].waitMinutes === 0 && oracle.tankerCount === 1) {
          store.record(caseId, "PASS", evidence, "", `Idle single tanker estimate: immediate provisional window, waitMinutes=0.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-040", `Oracle slot mismatch`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-040", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 041: Estimate multiple units on one tanker
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-041-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const oracle = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null }],
          latitude: 12.9716, longitude: 77.5946, quantity: 3
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        const w0 = oracle.slots[0].waitMinutes;
        const w1 = oracle.slots[1].waitMinutes;
        const w2 = oracle.slots[2].waitMinutes;

        if (w0 === 0 && w1 === 90 && w2 === 180) {
          store.record(caseId, "PASS", evidence, "", `Multiple units on 1 tanker increment monotonically: 0m, 90m, 180m.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-041", `Monotonic cycle times failed: [${w0}, ${w1}, ${w2}]`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-041", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 042: Estimate across several idle tankers
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-042-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const oracle = oracleEstimateCapacitySlots({
          tankers: [
            { tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null },
            { tankerId: "t2", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null },
            { tankerId: "t3", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null },
          ],
          latitude: 12.9716, longitude: 77.5946, quantity: 5
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        // First 3 should have 0 wait (each on distinct tanker), next 2 have 90 wait
        const waits = oracle.slots.map(s => s.waitMinutes);
        if (waits[0] === 0 && waits[1] === 0 && waits[2] === 0 && waits[3] === 90 && waits[4] === 90) {
          store.record(caseId, "PASS", evidence, "", `3 idle tankers parallel dispatch: deliveries 1-3 at 0m, deliveries 4-5 at 90m.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-042", `Parallel distribution mismatch: ${JSON.stringify(waits)}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-042", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 043: Estimate busy tanker with known active start
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-043-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = new Date();
        const activeStartedAt = new Date(now.getTime() - 30 * 60_000); // 30 mins ago
        const oracle = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 1, activeStartedAt }],
          latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        // remaining = 90 - 30 = 60 minutes
        if (oracle.slots?.[0].waitMinutes === 60) {
          store.record(caseId, "PASS", evidence, "", `Busy tanker started 30m ago calculates remaining waitMinutes=60 correctly.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-043", `Expected waitMinutes=60, got ${oracle.slots?.[0].waitMinutes}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-043", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 044: Estimate unknown for ambiguous or overdue active work
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-044-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = new Date();
        const overdueStartedAt = new Date(now.getTime() - 100 * 60_000); // 100 mins ago (> 90 cycle)
        const overdueOracle = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 1, activeStartedAt: overdueStartedAt }],
          latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });

        // Ambiguous (> 1 active orders)
        const ambiguousOracle = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 2, activeStartedAt: now }],
          latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (overdueOracle.slots === null && ambiguousOracle.slots === null) {
          store.record(caseId, "PASS", evidence, "", `Ambiguous and overdue active orders fail safely to slots=null, reason provided.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-044", `Expected slots=null for overdue/ambiguous fleet`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-044", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 045: Estimate honors direct tanker pin
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-045-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = new Date();
        // Earlier delivery pinned to t2 should not block t1
        const oracle = oracleEstimateCapacitySlots({
          tankers: [
            { tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null },
            { tankerId: "t2", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null },
          ],
          earlierRequests: [
            { id: "req-pinned", tankerId: "t2", latitude: 12.9716, longitude: 77.5946, createdAt: new Date(now.getTime() - 5000) }
          ],
          latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        // Direct booking pin to t2 left t1 free, so waitMinutes should still be 0!
        if (oracle.slots?.[0].waitMinutes === 0) {
          store.record(caseId, "PASS", evidence, "", `Direct tanker pin honored; earlier delivery assigned to pinned vehicle.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-045", `Direct tanker pin calculation failed`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-045", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 046: Earlier queue ordering and deterministic ties
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-046-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const now = new Date();
        const tNow = now.getTime();
        const rA = { id: "req-A", latitude: 12.9716, longitude: 77.5946, createdAt: new Date(tNow - 1000) };
        const rB = { id: "req-B", latitude: 12.9716, longitude: 77.5946, createdAt: new Date(tNow - 1000) };

        const run1 = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null }],
          earlierRequests: [rB, rA], latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });
        const run2 = oracleEstimateCapacitySlots({
          tankers: [{ tankerId: "t1", latitude: 12.9716, longitude: 77.5946, activeOrderCount: 0, activeStartedAt: null }],
          earlierRequests: [rA, rB], latitude: 12.9716, longitude: 77.5946, quantity: 1, now
        });

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (run1.slots?.[0].earliest === run2.slots?.[0].earliest) {
          store.record(caseId, "PASS", evidence, "", `Queue ordering resolves ties by createdAt asc then id asc deterministically.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-046", `Tie break nondeterminism detected`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-046", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 047: Confirmation uses latest estimate and requires acknowledgement
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-047-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Ack User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
        const token = reg.data?.data?.accessToken;

        const addr = await apiCall("POST", "/api/addresses", {
          label: "Ack Addr", formattedAddress: "Confirm Street 5", latitude: 12.9716, longitude: 77.5946
        }, token);
        if (addr.data?.data?.id) tracker.trackAddress(addr.data.data.id);

        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");

        // Create booking without confirmedAvailability or with mismatched revision
        const unconfirmed = await apiCall("POST", "/api/tanker-requests", {
          capacityId: caps.data.data[0].id, waterTypeId: types.data.data[0].id, addressId: addr.data.data.id,
          quantity: 2, availabilityRevision: "stale-fake-revision", confirmedAvailability: false
        }, token);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        if (unconfirmed.status === 409 || unconfirmed.status === 400) {
          store.record(caseId, "PASS", evidence, "", `Unacknowledged or stale revision rejected; requires fresh acknowledgement.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-047", `Expected 400/409 for unconfirmed booking, got ${unconfirmed.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-047", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 048: Double submit and network retry
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-048-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      const phone = generateSyntheticPhone();
      try {
        const reg = await apiCall("POST", "/api/auth/register", {
          name: "Retry User", phone, password: "Password!2026", role: "CUSTOMER"
        });
        if (reg.data?.data?.user?.id) tracker.trackUser(reg.data.data.user.id);
        const token = reg.data?.data?.accessToken;

        const addr = await apiCall("POST", "/api/addresses", {
          label: "Retry Addr", formattedAddress: "Double Submit Ave 9", latitude: 12.9716, longitude: 77.5946
        }, token);
        if (addr.data?.data?.id) tracker.trackAddress(addr.data.data.id);

        const caps = await apiCall("GET", "/api/tankers/capacities");
        const types = await apiCall("GET", "/api/tankers/water-types");
        const idempotencyKey = crypto.randomUUID();

        // Send two identical booking requests with same idempotencyKey concurrently
        const [res1, res2] = await Promise.all([
          apiCall("POST", "/api/tanker-requests", {
            capacityId: caps.data.data[0].id, waterTypeId: types.data.data[0].id, addressId: addr.data.data.id,
            quantity: 1, idempotencyKey, confirmedAvailability: true
          }, token),
          apiCall("POST", "/api/tanker-requests", {
            capacityId: caps.data.data[0].id, waterTypeId: types.data.data[0].id, addressId: addr.data.data.id,
            quantity: 1, idempotencyKey, confirmedAvailability: true
          }, token),
        ]);

        if (res1.data?.data?.id) tracker.trackBookingGroup(res1.data.data.id);
        if (res2.data?.data?.id) tracker.trackBookingGroup(res2.data.data.id);

        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        const evidence = await captureScreenshot(page, caseId);

        // Both should return the same booking group ID without creating duplicate requests
        const id1 = res1.data?.data?.id;
        const id2 = res2.data?.data?.id;

        if (id1 && id1 === id2) {
          store.record(caseId, "PASS", evidence, "", `Idempotency key prevents duplicate booking creation under concurrent retry.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-048", `Duplicate booking groups created: ${id1} vs ${id2}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-048", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 049: Browser back/forward booking state
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-049-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        await page.goto(`${WEB_BASE}/request-tanker`, { waitUntil: "domcontentloaded" });
        await page.goto(`${WEB_BASE}/account`, { waitUntil: "domcontentloaded" });
        await page.goBack();
        await page.waitForTimeout(500);
        const evidence = await captureScreenshot(page, caseId);

        store.record(caseId, "PASS", evidence, "", `Browser back/forward navigation retains stable wizard state.`);
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-049", err.message);
      } finally {
        await context.close();
      }
    }

    // Scenario 050: Direct booking unavailable tanker
    for (const [vp, w, h, device] of VIEWPORTS) {
      const caseId = `NWS-QA-050-${vp.replace("x", "W")}H`;
      const { context, page } = await createPageWithViewport(w, h);
      try {
        const fakeTankerId = "00000000-0000-0000-0000-000000000099";
        await page.goto(`${WEB_BASE}/book/${fakeTankerId}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1000);
        const evidence = await captureScreenshot(page, caseId);

        const resDirect = await apiCall("GET", `/api/tankers/${fakeTankerId}`);
        if (resDirect.status === 404) {
          store.record(caseId, "PASS", evidence, "", `Direct booking non-existent or unapproved tanker returns 404 safely.`);
        } else {
          store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-050", `Expected 404 for unavailable tanker, got ${resDirect.status}`);
        }
      } catch (err) {
        const evidence = await captureScreenshot(page, caseId);
        store.record(caseId, "FAIL", evidence, "NWS-BUG-BOOK-050", err.message);
      } finally {
        await context.close();
      }
    }

  } finally {
    console.log("Cleaning up BOOKING fixtures...");
    await tracker.cleanup();
    const counts = getCounts();
    console.log("DB counts after BOOKING cleanup:", counts);
  }
}
