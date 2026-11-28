// End-to-end API test for the tanker request -> delivery -> payment flow.
//
// Runs against a RUNNING backend over HTTP and exercises the real database.
// It CREATES test data (uniquely named customers, suppliers, tankers,
// requests, orders) and never deletes anything. Run it against a disposable
// or test database, not one whose contents you need to keep pristine.
//
// Usage (PowerShell):
//   $env:API_URL="http://localhost:4000"; $env:ADMIN_EMAIL="admin@example.com"; $env:ADMIN_PASSWORD="..."
//   node scripts/e2e-api-test.mjs
//
// Requires Node 18+ (global fetch). Coordinates below are test data only.

const API = process.env.API_URL ?? "http://localhost:4000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD (create one with npm run create-admin).");
  process.exit(2);
}

const RUN = process.env.E2E_RUN_ID ?? Date.now().toString(36);
// Each run uses its own random base point so suppliers created by earlier
// runs (or real data) far away from it can't receive this run's requests.
const BASE = { lat: -40 + Math.random() * 20, lng: -170 + Math.random() * 20 }; // open ocean
const at = (dLat, dLng = 0) => ({ lat: Number((BASE.lat + dLat).toFixed(6)), lng: Number((BASE.lng + dLng).toFixed(6)) });
const CUSTOMER_POINT = at(0);
const NEAR_POINT = at(0.000368); // ~41 m from customer
const NEAR_POINT_2 = at(0.036); // ~4 km
const OUTSIDE_6KM_POINT = at(0.0605); // ~6.7 km (outside new service radius)
const FAR_POINT = at(0.225); // ~25 km (also outside 6 km)
const ONE_KM_AWAY = at(0.009);

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed++;
    results.push(`PASS  ${name}`);
  } else {
    failed++;
    results.push(`FAIL  ${name}${detail ? `  -- ${detail}` : ""}`);
  }
}

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text: raw ? text : undefined, data: json?.data };
}

async function register(role, name) {
  const email = `${role.toLowerCase()}-${name}-${RUN}@e2e.test`;
  const r = await call("POST", "/api/auth/register", {
    body: { email, password: "Passw0rd!e2e", role, name: `${name} ${RUN}`, phone: `9${Math.floor(Math.random() * 1e9)}` },
  });
  if (r.status !== 201) throw new Error(`register ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  return { email, token: r.data.accessToken, userId: r.data.user.id };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // ---------- A. health + auth ----------
  const health = await call("GET", "/api/health");
  check("Health endpoint responds 200", health.status === 200, String(health.status));

  const adminLogin = await call("POST", "/api/auth/login", { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  check("Admin login works", adminLogin.status === 200, String(adminLogin.status));
  const admin = adminLogin.data?.accessToken;

  const c1 = await register("CUSTOMER", "c1");
  const c2 = await register("CUSTOMER", "c2");
  check("Customer registration works", Boolean(c1.token && c2.token));

  const login = await call("POST", "/api/auth/login", { body: { email: c1.email, password: "Passw0rd!e2e" } });
  check("Customer login works", login.status === 200);

  check("Unauthenticated request is rejected (401)", (await call("GET", "/api/tanker-requests/mine")).status === 401);
  check("Refresh without cookie returns 401 (no loop)", (await call("POST", "/api/auth/refresh")).status === 401);

  // ---------- lookups ----------
  const configuredCaps = (await call("GET", "/api/tankers/capacities", { token: admin })).data;
  const configuredTypes = (await call("GET", "/api/tankers/water-types", { token: admin })).data;
  const CAP = configuredCaps.find((option) => option.liters === 6000)?.id;
  const WT = configuredTypes.find((option) => option.name === "Drinking/Potable")?.id;
  if (!CAP || !WT) throw new Error("Baseline tanker configuration is unavailable.");
  const extraCapacity = await call("POST", "/api/tankers/capacities", { token: admin, body: { label: `E2E ${RUN} L`, liters: 8200, displayOrder: 90 } });
  const unsupportedCapacity = await call("POST", "/api/tankers/capacities", { token: admin, body: { label: `Unused ${RUN}`, liters: 7300, displayOrder: 91 } });
  const extraWaterType = await call("POST", "/api/tankers/water-types", { token: admin, body: { name: `E2E Water ${RUN}`, displayOrder: 90 } });
  check("Admin can configure synthetic additional options", extraCapacity.status === 201 && unsupportedCapacity.status === 201 && extraWaterType.status === 201);
  const CAP_OTHER = extraCapacity.data.id;
  const WT_OTHER = extraWaterType.data.id;
  const optionsBeforeTanker = await call("GET", "/api/tankers/capacities");
  check("Configured lookup alone does not expose a new capacity", !optionsBeforeTanker.data.some((option) => option.id === CAP_OTHER));

  // Prices are configured by an admin per capacity/water pair; they are no
  // longer part of a supplier's tanker-creation payload.
  for (const [capacityId, waterTypeId] of [[CAP, WT], [CAP_OTHER, WT], [CAP, WT_OTHER]]) {
    const listedRules = await call("GET", "/api/tankers/pricing", { token: admin });
    const existingRule = listedRules.data.find((rule) => rule.capacityId === capacityId && rule.waterTypeId === waterTypeId);
    const rule = existingRule
      ? await call("PUT", `/api/tankers/pricing/${existingRule.id}`, {
          token: admin,
          body: { tankerPrice: 1200, deliveryCharge: 0 },
        })
      : await call("POST", "/api/tankers/pricing", {
          token: admin,
          body: { capacityId, waterTypeId, tankerPrice: 1200, deliveryCharge: 0 },
        });
    if (![200, 201].includes(rule.status)) throw new Error(`pricing rule setup failed: ${rule.status} ${JSON.stringify(rule.json)}`);
  }

  // ---------- suppliers ----------
  async function makeSupplier(name, { point = NEAR_POINT, cap = CAP, wt = WT, approve = true } = {}) {
    const s = await register("SUPPLIER", name);
    const me = await call("GET", "/api/suppliers/me", { token: s.token });
    s.profileId = me.data.id;
    check(`New supplier ${name} starts inactive`, me.data.isAvailable === false);
    if (approve) {
      const a = await call("POST", `/api/suppliers/${s.profileId}/approve`, { token: admin });
      if (a.status !== 200) throw new Error(`approve ${name}: ${a.status}`);
    }
    if (point) {
      const u = await call("PUT", "/api/suppliers/me", {
        token: s.token,
        body: { businessName: `${name} ${RUN}`, latitude: point.lat, longitude: point.lng },
      });
      if (u.status !== 200) throw new Error(`location ${name}: ${u.status}`);
    }
    if (approve) {
      const t = await call("POST", "/api/tankers", {
        token: s.token,
        body: { registrationNumber: `E2E-${name}-${RUN}`.slice(0, 30), capacityId: cap, waterTypeId: wt },
      });
      if (t.status !== 201) throw new Error(`tanker ${name}: ${t.status} ${JSON.stringify(t.json)}`);
      s.tankerId = t.data.id;
      const ta = await call("POST", `/api/tankers/${s.tankerId}/approve`, { token: admin });
      if (ta.status !== 200) throw new Error(`tanker approve ${name}: ${ta.status}`);
      const available = await call("PATCH", "/api/suppliers/me/availability", { token: s.token, body: { isAvailable: true } });
      if (available.status !== 200) throw new Error(`activate supplier ${name}: ${available.status}`);
    }
    return s;
  }

  const sOk1 = await makeSupplier("ok1");
  const sOk2 = await makeSupplier("ok2", { point: NEAR_POINT_2 });
  const sWrongCap = await makeSupplier("wrongcap", { cap: CAP_OTHER });
  check("Approved eligible inventory exposes its new capacity", (await call("GET", "/api/tankers/capacities")).data.some((x) => x.id === CAP_OTHER));
  const sWrongWater = await makeSupplier("wrongwt", { wt: WT_OTHER });
  check("Approved eligible inventory exposes its new water type", (await call("GET", "/api/tankers/water-types")).data.some((x) => x.id === WT_OTHER));
  const sOutside6Km = await makeSupplier("outside6km", { point: OUTSIDE_6KM_POINT });
  const sFar = await makeSupplier("far", { point: FAR_POINT });
  const sNoCoords = await makeSupplier("nocoords", { point: null });
  const sInactiveTanker = await makeSupplier("inactive");
  await call("PATCH", `/api/tankers/${sInactiveTanker.tankerId}/availability`, {
    token: sInactiveTanker.token,
    body: { isActive: false },
  });
  const sRejected = await makeSupplier("rejected");
  await call("POST", `/api/suppliers/${sRejected.profileId}/reject`, { token: admin, body: { notes: "e2e rejection" } });
  const sSuspended = await makeSupplier("suspended");
  await call("PATCH", `/api/admin/users/${sSuspended.userId}/suspend`, { token: admin });
  const sPending = await makeSupplier("pending", { approve: false });

  check(
    "Wrong role is rejected (supplier on customer route -> 403)",
    (await call("GET", "/api/tanker-requests/mine", { token: sOk1.token })).status === 403
  );
  check(
    "Admin can list suppliers",
    (await call("GET", "/api/suppliers?status=PENDING", { token: admin })).data?.some((s) => s.id === sPending.profileId)
  );

  // ---------- customer addresses ----------
  const addr1 = await call("POST", "/api/addresses", {
    token: c1.token,
    body: { label: "Home", formattedAddress: "E2E test address 1", latitude: CUSTOMER_POINT.lat, longitude: CUSTOMER_POINT.lng },
  });
  const addr2 = await call("POST", "/api/addresses", {
    token: c2.token,
    body: { label: "Home", formattedAddress: "E2E test address 2", latitude: CUSTOMER_POINT.lat, longitude: CUSTOMER_POINT.lng },
  });
  const A1 = addr1.data.id;
  const A2 = addr2.data.id;
  check(
    "Invalid address coordinates are rejected (400)",
    (
      await call("POST", "/api/addresses", {
        token: c1.token,
        body: { label: "Bad", formattedAddress: "Bad coordinates", latitude: 120, longitude: 75 },
      })
    ).status === 400
  );

  // Two requests race for the same supplier/tanker. The row lock must let
  // exactly one take capacity, even though the requests are independent.
  const [capacityRace1, capacityRace2] = await Promise.all([
    call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A1 } }),
    call("POST", "/api/tanker-requests", { token: c2.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A2 } }),
  ]);
  const capacityRaceIds = [capacityRace1.data.id, capacityRace2.data.id];
  const capacityRaceOffers = (await call("GET", "/api/tanker-requests/incoming", { token: sOk1.token })).data
    .filter((offer) => capacityRaceIds.includes(offer.request.id));
  const capacityRaceAttempts = await Promise.all(capacityRaceOffers.map((offer) =>
    call("POST", `/api/tanker-requests/offers/${offer.id}/accept`, { token: sOk1.token })
  ));
  check(
    "Concurrent requests cannot overbook one supplier/tanker (one 200, one 409)",
    capacityRaceAttempts.filter((attempt) => attempt.status === 200).length === 1 &&
      capacityRaceAttempts.filter((attempt) => attempt.status === 409).length === 1 &&
      capacityRaceOffers.length === 2,
    capacityRaceAttempts.map((attempt) => attempt.status).join(",")
  );
  const capacityRaceWinnerIndex = capacityRaceAttempts.findIndex((attempt) => attempt.status === 200);
  const capacityRaceOrderId = capacityRaceAttempts[capacityRaceWinnerIndex]?.data?.id;
  const capacityRaceWinnerRequest = capacityRaceOffers[capacityRaceWinnerIndex]?.request.id;
  const capacityRaceCustomers = new Map([[capacityRace1.data.id, c1], [capacityRace2.data.id, c2]]);
  const capacityRaceCustomer = capacityRaceCustomers.get(capacityRaceWinnerRequest);
  const capacityRaceCancelled = await call("POST", `/api/orders/${capacityRaceOrderId}/cancel`, {
    token: capacityRaceCustomer?.token,
    body: { reason: "capacity race fixture cleanup" },
  });
  check("Canceling the winning race fixture releases the tanker", capacityRaceCancelled.status === 200, String(capacityRaceCancelled.status));
  const capacityRaceQueuedRequest = capacityRaceIds.find((id) => id !== capacityRaceWinnerRequest);
  const capacityRaceQueuedCustomer = capacityRaceCustomers.get(capacityRaceQueuedRequest);
  const capacityRaceCleanup = await call("POST", `/api/tanker-requests/${capacityRaceQueuedRequest}/cancel`, {
    token: capacityRaceQueuedCustomer?.token,
  });
  check("The losing race fixture remains cancellable in queue", capacityRaceCleanup.status === 200, String(capacityRaceCleanup.status));
  check(
    "Forged request for an unsupported capacity is rejected (400)",
    (await call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: unsupportedCapacity.data.id, waterTypeId: WT, addressId: A1 } })).status === 400
  );

  // ---------- C. request creation + matching ----------
  check(
    "Request with another customer's address is rejected (404)",
    (await call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A2 } }))
      .status === 404
  );
  check(
    "Request with non-UUID ids is rejected (400)",
    (await call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: "x", waterTypeId: WT, addressId: A1 } }))
      .status === 400
  );

  const req1 = await call("POST", "/api/tanker-requests", {
    token: c1.token,
    body: { capacityId: CAP, waterTypeId: WT, addressId: A1, paymentMethod: "ONLINE" },
  });
  check("Customer can create a request", req1.status === 201 && req1.data.status === "SEARCHING", String(req1.status));
  const R1 = req1.data.id;
  check("Request stores chosen payment method", req1.data.paymentMethod === "ONLINE");

  const dup = await call("POST", "/api/tanker-requests", {
    token: c1.token,
    body: { capacityId: CAP, waterTypeId: WT, addressId: A1, paymentMethod: "ONLINE" },
  });
  check("Duplicate submit returns the same request (no duplicate)", dup.data?.id === R1);

  async function incomingFor(s) {
    const r = await call("GET", "/api/tanker-requests/incoming", { token: s.token });
    return (r.data ?? []).filter((o) => o.request.id === R1);
  }
  const off1 = await incomingFor(sOk1);
  const off2 = await incomingFor(sOk2);
  check("Eligible nearby supplier #1 receives the offer", off1.length === 1);
  check("Eligible supplier #2 (~4 km) receives the offer", off2.length === 1);
  check("Wrong capacity supplier gets no offer", (await incomingFor(sWrongCap)).length === 0);
  check("Wrong water type supplier gets no offer", (await incomingFor(sWrongWater)).length === 0);
  check("Supplier at about 6.7 km gets no offer", (await incomingFor(sOutside6Km)).length === 0);
  check("Supplier at about 25 km gets no offer", (await incomingFor(sFar)).length === 0);
  check("Supplier without coordinates gets no offer", (await incomingFor(sNoCoords)).length === 0);
  check("Inactive tanker gets no offer", (await incomingFor(sInactiveTanker)).length === 0);
  check("Rejected (unapproved) supplier gets no offer", (await incomingFor(sRejected)).length === 0);
  check("Pending (unapproved) supplier gets no offer", (await incomingFor(sPending)).length === 0);
  const suspendedIncoming = await call("GET", "/api/tanker-requests/incoming", { token: sSuspended.token });
  check(
    "Suspended supplier gets no offer",
    !(suspendedIncoming.data ?? []).some((o) => o.request.id === R1),
    String(suspendedIncoming.status)
  );
  check("Exactly one offer per eligible supplier", req1.data.offers.length === 2, String(req1.data.offers.length));

  const custView = await call("GET", `/api/tanker-requests/${R1}`, { token: c1.token, raw: true });
  const queuedRequest = await call("GET", `/api/tanker-requests/${R1}`, { token: c1.token });
  check("Searching request exposes a current queue position", Number.isInteger(queuedRequest.data.queuePosition));
  check(
    "Customer request view does not leak offered suppliers' emails",
    !custView.text.includes(sOk1.email) && !custView.text.includes(sOk2.email)
  );
  check(
    "Another customer cannot read the request (404)",
    (await call("GET", `/api/tanker-requests/${R1}`, { token: c2.token })).status === 404
  );

  // ---------- D. acceptance ----------
  check(
    "Supplier cannot accept another supplier's offer (404)",
    (await call("POST", `/api/tanker-requests/offers/${off1[0].id}/accept`, { token: sOk2.token })).status === 404
  );
  check(
    "Request id is not accepted as an offer id (404)",
    (await call("POST", `/api/tanker-requests/offers/${R1}/accept`, { token: sOk1.token })).status === 404
  );

  const [a1, a2] = await Promise.all([
    call("POST", `/api/tanker-requests/offers/${off1[0].id}/accept`, { token: sOk1.token }),
    call("POST", `/api/tanker-requests/offers/${off2[0].id}/accept`, { token: sOk2.token }),
  ]);
  const statuses = [a1.status, a2.status].sort();
  check("Concurrent accept: exactly one winner (200 + 409)", statuses[0] === 200 && statuses[1] === 409, statuses.join(","));
  const winner = a1.status === 200 ? sOk1 : sOk2;
  const loser = winner === sOk1 ? sOk2 : sOk1;
  const winnerOrder = (a1.status === 200 ? a1 : a2).data;
  const ORDER = winnerOrder.id;

  const afterAccept = await call("GET", `/api/tanker-requests/${R1}`, { token: c1.token });
  check("Customer sees ACCEPTED with linked order", afterAccept.data.status === "ACCEPTED" && afterAccept.data.order?.id === ORDER);
  check("Accepting a request clears its pending queue estimate", afterAccept.data.queuePosition === null && afterAccept.data.estimatedQueueWaitMinutes === null);
  check("Customer sees accepting supplier", afterAccept.data.acceptedSupplier?.id === winner.profileId);
  check("Loser no longer sees the offer", (await incomingFor(loser)).length === 0);
  const winnerAgain = await call("POST", `/api/tanker-requests/offers/${(winner === sOk1 ? off1 : off2)[0].id}/accept`, {
    token: winner.token,
  });
  check("Repeated accept does not create a second order (409)", winnerAgain.status === 409);

  // ---------- busy tanker + all-rejected ----------
  const req2 = await call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A1 } });
  const R2 = req2.data.id;
  const winnerInc2 = (await call("GET", "/api/tanker-requests/incoming", { token: winner.token })).data.filter((o) => o.request.id === R2);
  const loserInc2 = (await call("GET", "/api/tanker-requests/incoming", { token: loser.token })).data.filter((o) => o.request.id === R2);
  check("Tanker on an active delivery is not offered new requests", winnerInc2.length === 0);
  check("Free supplier still gets the new request", loserInc2.length === 1);
  const rej = await call("POST", `/api/tanker-requests/offers/${loserInc2[0].id}/reject`, { token: loser.token });
  check("Supplier can reject an offer", rej.status === 200);
  check(
    "Rejecting twice is refused (409)",
    (await call("POST", `/api/tanker-requests/offers/${loserInc2[0].id}/reject`, { token: loser.token })).status === 409
  );
  const r2After = await call("GET", `/api/tanker-requests/${R2}`, { token: c1.token });
  check("All current suppliers rejected -> request remains queued", r2After.data.status === "SEARCHING", r2After.data.status);
  const cancelR2 = await call("POST", `/api/tanker-requests/${R2}/cancel`, { token: c1.token });
  check("Customer can cancel the still-queued rejected request", cancelR2.status === 200 && cancelR2.data.status === "CANCELLED");

  // ---------- E. lifecycle ----------
  const W = winner.token;
  const o = (path, body) => call("POST", `/api/orders/${ORDER}/${path}`, { token: W, body });
  check("Cannot complete from ACCEPTED (409)", (await o("complete", { latitude: CUSTOMER_POINT.lat, longitude: CUSTOMER_POINT.lng })).status === 409);
  check("Cannot mark arrived before trip start (409)", (await o("arrived")).status === 409);
  check("Cannot confirm payment before arrival (409)", (await o("payment/received")).status === 409);
  check(
    "Other supplier cannot act on the order (404)",
    (await call("POST", `/api/orders/${ORDER}/dispatch`, { token: loser.token })).status === 404
  );
  const [d1, d2] = await Promise.all([o("dispatch"), o("dispatch")]);
  check(
    "Double-click Start Trip: one succeeds, one 409",
    [d1.status, d2.status].sort().join(",") === "200,409",
    `${d1.status},${d2.status}`
  );
  const custOrder = await call("GET", `/api/orders/${ORDER}`, { token: c1.token });
  check("Order payment uses request's method, PENDING", custOrder.data.payment?.method === "ONLINE" && custOrder.data.payment?.status === "PENDING");
  check(
    "Navigation data present: supplier origin + customer destination",
    custOrder.data.tanker.supplier.latitude != null && custOrder.data.address.latitude != null
  );
  check(
    "Customer cannot cancel once dispatched (409)",
    (await call("POST", `/api/orders/${ORDER}/cancel`, { token: c1.token })).status === 409
  );
  check("Mark Arrived works without GPS", (await o("arrived")).status === 200);
  check("Start Delivery works", (await o("start-delivery")).status === 200);
  check("Complete without coordinates fails (400)", (await o("complete", {})).status === 400);
  const far = await o("complete", { latitude: ONE_KM_AWAY.lat, longitude: ONE_KM_AWAY.lng });
  check("Complete ~1 km away fails (409)", far.status === 409, String(far.status));
  const done = await o("complete", { latitude: NEAR_POINT.lat, longitude: NEAR_POINT.lng });
  check("Complete within 200 m succeeds", done.status === 200 && done.data.status === "COMPLETED", String(done.status));
  check("Completing does NOT mark payment paid", done.data.payment.status === "PENDING");

  // ---------- G. payments ----------
  check(
    "Customer cannot call supplier payment route (403)",
    (await call("POST", `/api/orders/${ORDER}/payment/received`, { token: c1.token })).status === 403
  );
  check(
    "Other supplier cannot mark payment (404)",
    (await call("POST", `/api/orders/${ORDER}/payment/received`, { token: loser.token })).status === 404
  );
  const toCash = await call("POST", `/api/orders/${ORDER}/payment-method`, { token: c1.token, body: { method: "COD" } });
  check("Customer can switch to Cash while pending", toCash.status === 200 && toCash.data.payment.method === "COD");
  check(
    "Other customer cannot change payment method (404)",
    (await call("POST", `/api/orders/${ORDER}/payment-method`, { token: c2.token, body: { method: "ONLINE" } })).status === 404
  );
  const paid = await o("payment/received");
  check("Assigned supplier marks payment received", paid.status === 200 && paid.data.payment.status === "COMPLETED");
  check("Payment records paidAt", Boolean(paid.data.payment.paidAt));
  check("Marking paid twice is idempotent", (await o("payment/received")).status === 200);
  check(
    "Payment method cannot change after payment (409)",
    (await call("POST", `/api/orders/${ORDER}/payment-method`, { token: c1.token, body: { method: "ONLINE" } })).status === 409
  );
  const custPaid = await call("GET", `/api/orders/${ORDER}`, { token: c1.token });
  check("Customer sees payment as paid", custPaid.data.payment.status === "COMPLETED");

  // ---------- reviews ----------
  const rv1 = await call("POST", "/api/reviews", { token: c1.token, body: { orderId: ORDER, rating: 5, comment: "e2e" } });
  const rv2 = await call("POST", "/api/reviews", { token: c1.token, body: { orderId: ORDER, rating: 4 } });
  check("Customer can review completed order", rv1.status === 201, String(rv1.status));
  check("Duplicate review is refused cleanly (409)", rv2.status === 409, String(rv2.status));

  // ---------- admin completion override + availability restored ----------
  const disableLoser = await call("PATCH", "/api/suppliers/me/availability", { token: loser.token, body: { isAvailable: false } });
  check("Disable the second fixture tanker for an isolated capacity check", disableLoser.status === 200);
  const req3 = await call("POST", "/api/tanker-requests", { token: c1.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A1 } });
  const R3 = req3.data.id;
  const winnerInc3 = (await call("GET", "/api/tanker-requests/incoming", { token: winner.token })).data.filter((x) => x.request.id === R3);
  check("Tanker is available again after completion", winnerInc3.length === 1);
  const accepted3 = await call("POST", `/api/tanker-requests/offers/${winnerInc3[0].id}/accept`, { token: winner.token });
  const ORDER3 = accepted3.data.id;
  check("Available driver accepts the next request", accepted3.status === 200 && Boolean(ORDER3));
  await call("POST", `/api/orders/${ORDER3}/dispatch`, { token: winner.token });
  await call("POST", `/api/orders/${ORDER3}/arrived`, { token: winner.token });
  await call("POST", `/api/orders/${ORDER3}/start-delivery`, { token: winner.token });

  const queuedDuringDelivery = await call("POST", "/api/tanker-requests", {
    token: c2.token,
    body: { capacityId: CAP, waterTypeId: WT, addressId: A2 },
  });
  const queuedDuring = await call("GET", `/api/tanker-requests/${queuedDuringDelivery.data.id}`, { token: c2.token });
  check("A request waits while the only eligible driver is delivering", queuedDuring.data.availabilityReason?.includes("committed"));
  check("Driver completion outside 200 m remains rejected", (await call("POST", `/api/orders/${ORDER3}/complete`, {
    token: winner.token,
    body: { latitude: ONE_KM_AWAY.lat, longitude: ONE_KM_AWAY.lng },
  })).status === 409);
  check("Supplier cannot use the admin completion override", (await call("POST", `/api/admin/orders/${ORDER3}/complete`, {
    token: winner.token,
    body: { confirmedDelivery: true },
  })).status === 403);
  check("Customer cannot use the admin completion override", (await call("POST", `/api/admin/orders/${ORDER3}/complete`, {
    token: c1.token,
    body: { confirmedDelivery: true },
  })).status === 403);
  const manuallyCompleted = await call("POST", `/api/admin/orders/${ORDER3}/complete`, {
    token: admin,
    body: { confirmedDelivery: true, reason: "E2E confirmed delivery" },
  });
  check("Admin completes an eligible delivery outside the geofence", manuallyCompleted.status === 200 && manuallyCompleted.data.status === "COMPLETED");
  const customerManualView = await call("GET", `/api/orders/${ORDER3}`, { token: c1.token });
  check("Customer sees the admin-completed order", customerManualView.status === 200 && customerManualView.data.status === "COMPLETED");
  const queuedAfterDelivery = await call("GET", `/api/tanker-requests/${queuedDuringDelivery.data.id}`, { token: c2.token });
  check("Queue availability updates after admin completion", queuedAfterDelivery.data.queuePosition === 1 && queuedAfterDelivery.data.availabilityReason === null);
  const availableAfterOverride = (await call("GET", "/api/tanker-requests/incoming", { token: winner.token })).data
    .some((offer) => offer.request.id === queuedDuringDelivery.data.id);
  check("Admin completion releases driver capacity for waiting work", availableAfterOverride);
  const cancelQueued = await call("POST", `/api/tanker-requests/${queuedDuringDelivery.data.id}/cancel`, { token: c2.token });
  check("Cancel waiting fixture after capacity release", cancelQueued.status === 200);

  const req4 = await call("POST", "/api/tanker-requests", { token: c2.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A2 } });
  const R4 = req4.data.id;
  const inc4 = (await call("GET", "/api/tanker-requests/incoming", { token: winner.token })).data.filter((x) => x.request.id === R4);
  const acc4 = await call("POST", `/api/tanker-requests/offers/${inc4[0].id}/accept`, { token: winner.token });
  const ORDER4 = acc4.data.id;
  check(
    "Customer cannot cancel the accepted request itself (409)",
    (await call("POST", `/api/tanker-requests/${R4}/cancel`, { token: c2.token })).status === 409
  );
  const cancel4 = await call("POST", `/api/orders/${ORDER4}/cancel`, { token: c2.token, body: { reason: "e2e cancel" } });
  check("Customer can cancel an ACCEPTED order", cancel4.status === 200 && cancel4.data.status === "CANCELLED");
  check(
    "Supplier cannot start trip on a cancelled order (409)",
    (await call("POST", `/api/orders/${ORDER4}/dispatch`, { token: winner.token })).status === 409
  );
  const req5 = await call("POST", "/api/tanker-requests", { token: c2.token, body: { capacityId: CAP, waterTypeId: WT, addressId: A2 } });
  const inc5 = (await call("GET", "/api/tanker-requests/incoming", { token: winner.token })).data.filter((x) => x.request.id === req5.data.id);
  check("Tanker is available again after cancellation", inc5.length === 1);

  // ---------- history ----------
  const mine = await call("GET", "/api/tanker-requests/mine", { token: c1.token });
  const st = Object.fromEntries((mine.data ?? []).map((r) => [r.id, r.status]));
  check(
    "Customer history keeps accepted and cancelled requests",
    st[R1] === "ACCEPTED" && st[R2] === "CANCELLED" && st[R3] === "ACCEPTED",
    JSON.stringify(st)
  );

  // ---------- durable queue + customer cancellation ----------
  const r5 = await call("GET", `/api/tanker-requests/${req5.data.id}`, { token: c2.token });
  check("Unaccepted request remains queued without a polling timeout", r5.data.status === "SEARCHING");
  const cancelR5 = await call("POST", `/api/tanker-requests/${req5.data.id}/cancel`, { token: c2.token });
  check("Customer can cancel the durable queued request", cancelR5.status === 200 && cancelR5.data.status === "CANCELLED");

  // ---------- rate limiting ----------
  const victim = `ratelimit-${RUN}@e2e.test`;
  let last = 0;
  for (let i = 0; i < 11; i++) {
    last = (await call("POST", "/api/auth/login", { body: { email: victim, password: "wrong-password" } })).status;
  }
  check("Login brute force on one account is throttled (429)", last === 429, String(last));
  check(
    "Other accounts can still log in from the same IP",
    (await call("POST", "/api/auth/login", { body: { email: c2.email, password: "Passw0rd!e2e" } })).status === 200
  );

  const dash = await call("GET", "/api/admin/dashboard", { token: admin });
  check("Admin dashboard loads", dash.status === 200);
  check("Non-admin cannot load admin dashboard (403)", (await call("GET", "/api/admin/dashboard", { token: c1.token })).status === 403);

  return { ORDER, R1, R2, R3, R4, R5: req5.data.id };
}

main()
  .then((ids) => {
    console.log(results.join("\n"));
    console.log(`\n${passed} passed, ${failed} failed`);
    console.log("IDS", JSON.stringify(ids));
    process.exit(failed === 0 ? 0 : 1);
  })
  .catch((err) => {
    console.log(results.join("\n"));
    console.error("E2E run aborted:", err);
    process.exit(1);
  });
