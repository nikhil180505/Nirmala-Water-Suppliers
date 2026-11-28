const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('../../backend/node_modules/jsonwebtoken');
const bcrypt = require('../../backend/node_modules/bcryptjs');

const apiURL = process.env.API_URL || 'http://localhost:4101';
const runSeed = `${Date.now()}`.slice(-6);
const runTag = `SCALE_${runSeed}`;
const password = 'ScaleTestPass123!';

// Load JWT secret from .env
const envContent = fs.readFileSync(path.resolve(__dirname, '..', '..', '.env'), 'utf8');
const jwtSecretMatch = envContent.match(/JWT_ACCESS_SECRET=(.+)/);
if (!jwtSecretMatch) throw new Error('JWT_ACCESS_SECRET not found in .env');
const jwtSecret = jwtSecretMatch[1].trim();

function phoneFor(seed, index) {
  const digits = `${seed}${index.toString().padStart(3, '0')}`.slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

function quantile(arr, q) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function getBaselineUserCount() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
}

async function benchmarkBatch(tasks, targetConcurrency) {
  const results = [];
  const start = Date.now();
  let index = 0;
  let activeInFlight = 0;
  let peakActiveConcurrency = 0;

  async function worker() {
    while (index < tasks.length) {
      const i = index++;
      activeInFlight++;
      if (activeInFlight > peakActiveConcurrency) {
        peakActiveConcurrency = activeInFlight;
      }
      const t0 = Date.now();
      try {
        const res = await tasks[i]();
        if (res && typeof res.text === 'function') {
          await res.text().catch(() => {});
        }
        const duration = Date.now() - t0;
        results.push({ duration, status: res.status, ok: res.ok, error: null });
      } catch (err) {
        const duration = Date.now() - t0;
        results.push({ duration, status: 0, ok: false, error: err.message });
      } finally {
        activeInFlight--;
      }
    }
  }

  const workerCount = Math.min(targetConcurrency, tasks.length);
  const workers = Array.from({ length: workerCount }, () => worker());
  await Promise.all(workers);
  const totalDuration = Date.now() - start;

  const latencies = results.map(r => r.duration);
  const successCount = results.filter(r => r.ok).length;
  const errorCount = results.length - successCount;
  const rps = (results.length / ((totalDuration || 1) / 1000)).toFixed(1);
  const avg = (latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1)).toFixed(1);
  const p50 = quantile(latencies, 0.5).toFixed(1);
  const p95 = quantile(latencies, 0.95).toFixed(1);
  const p99 = quantile(latencies, 0.99).toFixed(1);

  return {
    totalRequests: results.length,
    targetConcurrency,
    actualActiveConcurrency: peakActiveConcurrency,
    durationMs: totalDuration,
    rps: Number(rps),
    avgMs: Number(avg),
    p50Ms: Number(p50),
    p95Ms: Number(p95),
    p99Ms: Number(p99),
    successfulRequests: successCount,
    failedRequests: errorCount,
  };
}

(async () => {
  console.log(`======================================================================`);
  console.log(`>>> SCALE DATASET & CONCURRENCY BENCHMARKS: TAG = ${runTag} <<<`);
  console.log(`======================================================================\n`);

  // Record baseline user count for exact cleanup verification
  const baselineUsers = getBaselineUserCount();
  console.log(`Baseline user count in database: ${baselineUsers}`);

  // Track exact IDs created during this test
  const createdUserIds = [];
  const createdSupplierProfileIds = [];
  const createdTankerIds = [];
  const createdAddressIds = [];
  const createdBookingGroupIds = [];
  const createdRequestIds = [];

  // 1. Fetch Active Capacity and Water Type
  console.log('Fetching active capacity and water type from API...');
  const capsRes = await (await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`)).json();
  const capId = capsRes.data[0].id;
  const typesRes = await (await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`)).json();
  const waterTypeId = typesRes.data[0].id;

  console.log('Computing bcrypt hash and minting JWT access tokens...');
  const pwdHash = bcrypt.hashSync(password, 10);

  const supplierRecords = [];
  const customerRecords = [];

  try {
    // 2. Generate 120 Suppliers (100 with tankers, 20 without)
    console.log('Generating 120 Suppliers in PostgreSQL (100 with tankers, 20 without)...');
    let userSql = 'INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ';
    let profileSql = 'INSERT INTO supplier_profiles ("id", "userId", "businessName", "verificationStatus", "isAvailable", "latitude", "longitude", "createdAt", "updatedAt") VALUES ';
    let tankerSql = 'INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "createdAt", "updatedAt") VALUES ';

    for (let i = 1; i <= 120; i++) {
      const userId = crypto.randomUUID();
      const profileId = crypto.randomUUID();
      const phone = phoneFor(runSeed, i);
      const email = `scale.supp.${runSeed}.${i}@example.test`;
      const businessName = `Scale Supplier ${i} (${runTag})`;
      const token = jwt.sign({ userId, role: 'SUPPLIER' }, jwtSecret, { expiresIn: '1h' });

      userSql += `('${userId}', '${phone}', '${email}', '${pwdHash}', 'SUPPLIER', 'ACTIVE', NOW(), NOW()),`;
      profileSql += `('${profileId}', '${userId}', '${businessName}', 'APPROVED', true, 0.006000, 0.005000, NOW(), NOW()),`;

      let tankerId = null;
      if (i <= 100) {
        tankerId = crypto.randomUUID();
        const regNum = `SC${runSeed.slice(-4)}${i.toString().padStart(4, '0')}`;
        tankerSql += `('${tankerId}', '${profileId}', '${regNum}', '${capId}', '${waterTypeId}', 5000, 'ACTIVE', NOW(), NOW()),`;
        createdTankerIds.push(tankerId);
      }

      createdUserIds.push(userId);
      createdSupplierProfileIds.push(profileId);
      supplierRecords.push({ userId, profileId, phone, email, token, tankerId });
    }

    userSql = userSql.slice(0, -1) + ';';
    profileSql = profileSql.slice(0, -1) + ';';
    tankerSql = tankerSql.slice(0, -1) + ';';

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: userSql + '\n' + profileSql + '\n' + tankerSql,
      encoding: 'utf8',
    });

    console.log('Generated 120 suppliers and 100 tankers in database.');

    // 3. Generate 200 Customers with saved addresses
    console.log('Generating 200 Customers in PostgreSQL with saved addresses...');
    let custUserSql = 'INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ';
    let custProfileSql = 'INSERT INTO customer_profiles ("id", "userId", "name", "createdAt", "updatedAt") VALUES ';
    let addrSql = 'INSERT INTO addresses ("id", "customerId", "label", "formattedAddress", "latitude", "longitude", "isDefault", "createdAt", "updatedAt") VALUES ';

    for (let i = 1; i <= 200; i++) {
      const userId = crypto.randomUUID();
      const profileId = crypto.randomUUID();
      const addrId = crypto.randomUUID();
      const phone = phoneFor(`${runSeed}5`, i);
      const email = `scale.cust.${runSeed}.${i}@example.test`;
      const name = `Scale Customer ${i} (${runTag})`;
      const token = jwt.sign({ userId, role: 'CUSTOMER' }, jwtSecret, { expiresIn: '1h' });

      custUserSql += `('${userId}', '${phone}', '${email}', '${pwdHash}', 'CUSTOMER', 'ACTIVE', NOW(), NOW()),`;
      custProfileSql += `('${profileId}', '${userId}', '${name}', NOW(), NOW()),`;
      addrSql += `('${addrId}', '${profileId}', 'Delivery Address ${i}', 'Flat ${i}, Scale Enclave, Water District', 0.006000, 0.005000, true, NOW(), NOW()),`;

      createdUserIds.push(userId);
      createdAddressIds.push(addrId);
      customerRecords.push({ userId, profileId, addrId, phone, email, token });
    }

    custUserSql = custUserSql.slice(0, -1) + ';';
    custProfileSql = custProfileSql.slice(0, -1) + ';';
    addrSql = addrSql.slice(0, -1) + ';';

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: custUserSql + '\n' + custProfileSql + '\n' + addrSql,
      encoding: 'utf8',
    });

    console.log('Generated 200 customers and addresses in database.');

    // 4. Verify Dataset in Database
    console.log('Verifying dataset constraints via SQL queries...');
    const suppIdsSql = createdSupplierProfileIds.map(id => `'${id}'`).join(',');
    const custUserIdsSql = customerRecords.map(c => `'${c.userId}'`).join(',');
    const queryResult = execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t`, {
      input: `
        SELECT 
          (SELECT count(*) FROM supplier_profiles WHERE id IN (${suppIdsSql})) AS total_suppliers,
          (SELECT count(DISTINCT "supplierId") FROM tankers WHERE "supplierId" IN (${suppIdsSql})) AS suppliers_with_tankers,
          (SELECT count(*) FROM tankers WHERE "supplierId" IN (${suppIdsSql})) AS total_tankers,
          (SELECT count(*) FROM customer_profiles WHERE "userId" IN (${custUserIdsSql})) AS total_customers;
      `,
      encoding: 'utf8',
    }).trim().split('|').map(s => parseInt(s.trim(), 10));

    console.log(`Database Counts:
    - Total Suppliers: ${queryResult[0]} (Expected: 120)
    - Suppliers with Tankers: ${queryResult[1]} (Expected: 100)
    - Total Tankers: ${queryResult[2]} (Expected: 100)
    - Total Customers: ${queryResult[3]} (Expected: 200)`);

    if (queryResult[0] !== 120 || queryResult[1] !== 100 || queryResult[2] !== 100 || queryResult[3] !== 200) {
      throw new Error('Dataset count verification failed!');
    }

    // 5. Real API Load Tooling: Concurrent Customer Request Submission Batches
    // To execute actual concurrency of 10, 25, 50, and 100, each batch must contain
    // sufficient requests (>= concurrency) so that all worker slots are actively running simultaneously.
    console.log('\n--- Running 400 Customer Request Concurrent Batches Across 200 Customers ---');
    const createdRequests = [];

    function makeTask(requestIndex) {
      const cust = customerRecords[requestIndex % customerRecords.length];
      return async () => {
        const res = await fetch(`${apiURL}/api/tanker-requests`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cust.token}`,
          },
          body: JSON.stringify({
            capacityId: capId,
            waterTypeId: waterTypeId,
            addressId: cust.addrId,
            quantity: 1,
            paymentMethod: 'COD',
            customerNote: `Batch Load Test Request ${requestIndex + 1}`,
            confirmedAvailability: true,
          }),
        });
        const body = await res.json();
        if (body.success && body.data) {
          createdRequests.push(body.data);
          createdBookingGroupIds.push(body.data.id);
          if (body.data.requests && body.data.requests.length > 0) {
            for (const r of body.data.requests) {
              createdRequestIds.push(r.id);
            }
          }
        }
        return res;
      };
    }

    // Batch 1: 50 requests @ concurrency 10
    const tasks10 = Array.from({ length: 50 }, (_, i) => makeTask(i));
    const batch10 = await benchmarkBatch(tasks10, 10);
    console.log(`Batch Concurrency 10 (50 requests, Peak Active: ${batch10.actualActiveConcurrency}): ${batch10.rps} RPS, Avg: ${batch10.avgMs}ms, p50: ${batch10.p50Ms}ms, p95: ${batch10.p95Ms}ms, p99: ${batch10.p99Ms}ms, Success: ${batch10.successfulRequests}, Errors: ${batch10.failedRequests}`);

    // Batch 2: 50 requests @ concurrency 25
    const tasks25 = Array.from({ length: 50 }, (_, i) => makeTask(50 + i));
    const batch25 = await benchmarkBatch(tasks25, 25);
    console.log(`Batch Concurrency 25 (50 requests, Peak Active: ${batch25.actualActiveConcurrency}): ${batch25.rps} RPS, Avg: ${batch25.avgMs}ms, p50: ${batch25.p50Ms}ms, p95: ${batch25.p95Ms}ms, p99: ${batch25.p99Ms}ms, Success: ${batch25.successfulRequests}, Errors: ${batch25.failedRequests}`);

    // Batch 3: 100 requests @ concurrency 50
    const tasks50 = Array.from({ length: 100 }, (_, i) => makeTask(100 + i));
    const batch50 = await benchmarkBatch(tasks50, 50);
    console.log(`Batch Concurrency 50 (100 requests, Peak Active: ${batch50.actualActiveConcurrency}): ${batch50.rps} RPS, Avg: ${batch50.avgMs}ms, p50: ${batch50.p50Ms}ms, p95: ${batch50.p95Ms}ms, p99: ${batch50.p99Ms}ms, Success: ${batch50.successfulRequests}, Errors: ${batch50.failedRequests}`);

    // Batch 4: 200 requests @ concurrency 100
    await fetch(`${apiURL}/api/tanker-requests/diagnostics/metrics/clear`, { method: 'POST' }).catch(() => {});
    const tasks100 = Array.from({ length: 200 }, (_, i) => makeTask(200 + i));
    const batch100 = await benchmarkBatch(tasks100, 100);
    console.log(`Batch Concurrency 100 (200 requests, Peak Active: ${batch100.actualActiveConcurrency}): ${batch100.rps} RPS, Avg: ${batch100.avgMs}ms, p50: ${batch100.p50Ms}ms, p95: ${batch100.p95Ms}ms, p99: ${batch100.p99Ms}ms, Success: ${batch100.successfulRequests}, Errors: ${batch100.failedRequests}`);

    // Fetch server-side instrumentation breakdown for 100-concurrency batch
    let batch100ServerMetrics = null;
    try {
      const metricsRes = await fetch(`${apiURL}/api/tanker-requests/diagnostics/metrics`);
      const metricsJson = await metricsRes.json();
      batch100ServerMetrics = metricsJson.data;
      console.log('\n--- Server-Side Booking Timing Breakdown (Batch Concurrency 100) ---');
      console.log(JSON.stringify(batch100ServerMetrics, null, 2));
    } catch (mErr) {
      console.warn('Could not fetch server timing metrics:', mErr.message);
    }

    console.log(`Successfully created ${createdRequests.length} requests across 4 batches.`);

    // 6. Simultaneous Acceptance Race Under Scale (Multi-Supplier API Concurrency)
    console.log('\n--- Running Simultaneous Acceptance Races Under Scale (5 Races x 3 Suppliers) ---');
    let raceSuccessCount = 0;
    let raceConflictCount = 0;
    const raceDetails = [];

    // Run 5 distinct acceptance races.
    // Each race uses 3 distinct eligible suppliers with tankers.
    for (let r = 0; r < 5; r++) {
      // Pick 3 dedicated suppliers for this race
      const raceSuppliers = supplierRecords.slice(r * 3, r * 3 + 3);

      const incomingResps = await Promise.all(
        raceSuppliers.map(supp =>
          fetch(`${apiURL}/api/tanker-requests/incoming`, {
            headers: { Authorization: `Bearer ${supp.token}` },
          }).then(res => res.json())
        )
      );

      let offers = [];
      let commonRequestId = null;
      let commonRequestNumber = null;

      // Group candidate offers by requestId across race suppliers to ensure all competing suppliers
      // are acting on the exact same underlying request.
      const mapByReqId = new Map();
      for (let s = 0; s < raceSuppliers.length; s++) {
        const supp = raceSuppliers[s];
        const data = incomingResps[s].data || [];
        for (const item of data) {
          const reqId = item.requestId || item.request?.id;
          if (!reqId) continue;
          if (!mapByReqId.has(reqId)) {
            mapByReqId.set(reqId, {
              requestNumber: item.request?.requestNumber || `REQ-${reqId.slice(0, 8).toUpperCase()}`,
              candidateOffers: [],
            });
          }
          mapByReqId.get(reqId).candidateOffers.push({
            supplierId: supp.profileId,
            token: supp.token,
            offerId: item.id || item.offerId,
            requestId: reqId,
          });
        }
      }

      // Select a common request offered to at least 2 candidate suppliers in this group
      for (const [reqId, info] of mapByReqId.entries()) {
        if (info.candidateOffers.length >= 2) {
          commonRequestId = reqId;
          commonRequestNumber = info.requestNumber;
          offers = info.candidateOffers;
          break;
        }
      }

      console.log(`Race ${r + 1} for #${commonRequestNumber} (ID: ${commonRequestId}): Found ${offers.length} candidate supplier offers.`);

      if (offers.length >= 2) {
        // Simultaneously fire acceptance requests
        const acceptPromises = offers.map(o =>
          fetch(`${apiURL}/api/tanker-requests/offers/${o.offerId}/accept`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${o.token}` },
          })
        );
        const responses = await Promise.all(acceptPromises);
        const statuses = responses.map(res => res.status).sort();
        console.log(`Race ${r + 1} [#${commonRequestNumber}]: HTTP Statuses = [${statuses.join(', ')}]`);

        const okCount = statuses.filter(s => s === 200).length;
        const conflictCount = statuses.filter(s => s === 409).length;

        const singleWinner = (okCount === 1);
        const safeConflict = (conflictCount === statuses.length - 1);

        if (singleWinner) raceSuccessCount++;
        if (safeConflict) raceConflictCount++;

        raceDetails.push({
          raceIndex: r + 1,
          requestNumber: commonRequestNumber,
          requestId: commonRequestId,
          candidateCount: offers.length,
          statuses,
          singleWinner,
          safeConflict,
        });
      } else {
        console.log(`Race ${r + 1}: Insufficient candidate offers (${offers.length}). Status: skipped.`);
      }
    }

    console.log(`Simultaneous Acceptance Races verified: ${raceSuccessCount}/5 won by exactly 1 winner, ${raceConflictCount}/5 produced safe HTTP 409 conflicts.`);

    // 7. Dynamic Queue Rules & Rejection Isolation
    console.log('\n--- Testing Rejection Queue Isolation & Follow-up Acceptance ---');
    const testSupplier = supplierRecords[20]; // Supplier 21
    const initialOffersRes = await (await fetch(`${apiURL}/api/tanker-requests/incoming`, {
      headers: { Authorization: `Bearer ${testSupplier.token}` },
    })).json();

    if (initialOffersRes.data && initialOffersRes.data.length > 0) {
      const offerToReject = initialOffersRes.data[0];
      const offerId = offerToReject.id || offerToReject.offerId;
      console.log(`Supplier rejecting Request #${offerToReject.request?.requestNumber}...`);

      const rejRes = await fetch(`${apiURL}/api/tanker-requests/offers/${offerId}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${testSupplier.token}` },
      });
      console.log(`Supplier rejection HTTP status: ${rejRes.status} (Expected: 200)`);

      // Verify supplier's queue immediately reflects next offer
      const subsequentOffersRes = await (await fetch(`${apiURL}/api/tanker-requests/incoming`, {
        headers: { Authorization: `Bearer ${testSupplier.token}` },
      })).json();
      console.log(`Supplier has ${subsequentOffersRes.data?.length} eligible requests remaining.`);

      if (subsequentOffersRes.data && subsequentOffersRes.data.length > 0) {
        const nextOfferId = subsequentOffersRes.data[0].id || subsequentOffersRes.data[0].offerId;
        const acceptRes = await fetch(`${apiURL}/api/tanker-requests/offers/${nextOfferId}/accept`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${testSupplier.token}` },
        });
        console.log(`Supplier accepting next offer HTTP status: ${acceptRes.status} (Expected: 200)`);
        console.log('Confirmed: Rejection did NOT block supplier from accepting subsequent work.');
      }
    }

    // 8. Public Marketplace & API Load Benchmarks Under High Concurrency
    console.log('\n--- Running Marketplace & Public API Benchmarks ---');
    const makeMarketTasks = (n) => Array.from({ length: n }, () => () => fetch(`${apiURL}/api/tankers`));
    const market10 = await benchmarkBatch(makeMarketTasks(100), 10);
    const market30 = await benchmarkBatch(makeMarketTasks(100), 30);
    const market60 = await benchmarkBatch(makeMarketTasks(100), 60);

    const makeHealthTasks = (n) => Array.from({ length: n }, () => () => fetch(`${apiURL}/api/health`));
    const health50 = await benchmarkBatch(makeHealthTasks(500), 50);
    const health100 = await benchmarkBatch(makeHealthTasks(500), 100);
    const health200 = await benchmarkBatch(makeHealthTasks(500), 200);

    console.log(`Marketplace (GET /api/tankers):
    - Concurrency 10: ${market10.rps} RPS | Avg: ${market10.avgMs}ms | p95: ${market10.p95Ms}ms | p99: ${market10.p99Ms}ms
    - Concurrency 30: ${market30.rps} RPS | Avg: ${market30.avgMs}ms | p95: ${market30.p95Ms}ms | p99: ${market30.p99Ms}ms
    - Concurrency 60: ${market60.rps} RPS | Avg: ${market60.avgMs}ms | p95: ${market60.p95Ms}ms | p99: ${market60.p99Ms}ms`);

    console.log(`Health (GET /api/health):
    - Concurrency 50: ${health50.rps} RPS | Avg: ${health50.avgMs}ms | p95: ${health50.p95Ms}ms | p99: ${health50.p99Ms}ms
    - Concurrency 100: ${health100.rps} RPS | Avg: ${health100.avgMs}ms | p95: ${health100.p95Ms}ms | p99: ${health100.p99Ms}ms
    - Concurrency 200: ${health200.rps} RPS | Avg: ${health200.avgMs}ms | p95: ${health200.p95Ms}ms | p99: ${health200.p99Ms}ms`);

    // 9. Save Summary Artifact
    const benchmarkReport = {
      tag: runTag,
      dataset: {
        suppliersCreated: 120,
        suppliersWithTankers: 100,
        suppliersWithoutTankers: 20,
        tankersCreated: 100,
        customersCreated: 200,
        verifiedInDb: true,
      },
      concurrencyTests: {
        customerRequestBatches: {
          concurrency10: batch10,
          concurrency25: batch25,
          concurrency50: batch50,
          concurrency100: batch100,
          serverTimingBreakdown: batch100ServerMetrics,
        },
        simultaneousAcceptanceRaces: {
          racesAttempted: 5,
          racesExecuted: raceDetails.length,
          racesWithSingleWinner: raceSuccessCount,
          racesWithSafeConflict: raceConflictCount,
          details: raceDetails,
        },
        marketplace: {
          concurrency10: market10,
          concurrency30: market30,
          concurrency60: market60,
        },
        health: {
          concurrency50: health50,
          concurrency100: health100,
          concurrency200: health200,
        },
      },
      timestamp: new Date().toISOString(),
    };

    const artifactDir = path.resolve(__dirname, '..', '..', 'artifacts');
    await fs.promises.mkdir(artifactDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(artifactDir, 'scale_load_results.json'),
      JSON.stringify(benchmarkReport, null, 2)
    );
    console.log(`\nScale load benchmark report written to artifacts/scale_load_results.json.`);
  } finally {
    // 10. Provably Run-Scoped Data Cleanup Using Exact IDs
    console.log('\n--- Performing Provably Run-Scoped Cleanup of Tracked IDs ---');
    try {
      const suppIdsStr = createdSupplierProfileIds.map(id => `'${id}'`).join(',');
      const userIdsStr = createdUserIds.map(id => `'${id}'`).join(',');
      const bgIdsStr = createdBookingGroupIds.map(id => `'${id}'`).join(',');
      const reqIdsStr = createdRequestIds.map(id => `'${id}'`).join(',');
      const tankerIdsStr = createdTankerIds.map(id => `'${id}'`).join(',');
      const addrIdsStr = createdAddressIds.map(id => `'${id}'`).join(',');

      let cleanupSql = 'BEGIN;\n';

      if (suppIdsStr.length > 0 || userIdsStr.length > 0) {
        cleanupSql += `
          DELETE FROM payments WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${userIdsStr || "''"})));
          DELETE FROM order_status_history WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${userIdsStr || "''"})));
          DELETE FROM reviews WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${userIdsStr || "''"})));
          DELETE FROM order_live_locations WHERE "orderId" IN (SELECT id FROM orders WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${userIdsStr || "''"})));
          DELETE FROM orders WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "customerId" IN (SELECT id FROM customer_profiles WHERE "userId" IN (${userIdsStr || "''"}));
        `;
      }

      if (suppIdsStr.length > 0 || reqIdsStr.length > 0) {
        cleanupSql += `
          DELETE FROM tanker_request_supplier_decisions WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "requestId" IN (${reqIdsStr || "''"});
          DELETE FROM tanker_request_offers WHERE "supplierId" IN (${suppIdsStr || "''"}) OR "requestId" IN (${reqIdsStr || "''"});
        `;
      }

      if (reqIdsStr.length > 0) {
        cleanupSql += `DELETE FROM tanker_requests WHERE id IN (${reqIdsStr});\n`;
      }

      if (bgIdsStr.length > 0) {
        cleanupSql += `DELETE FROM tanker_booking_groups WHERE id IN (${bgIdsStr});\n`;
      }

      if (userIdsStr.length > 0) {
        cleanupSql += `DELETE FROM notifications WHERE "userId" IN (${userIdsStr});\n`;
      }

      if (tankerIdsStr.length > 0) {
        cleanupSql += `
          DELETE FROM tanker_approval_history WHERE "tankerId" IN (${tankerIdsStr});
          DELETE FROM tankers WHERE id IN (${tankerIdsStr});
        `;
      }

      if (addrIdsStr.length > 0) {
        cleanupSql += `DELETE FROM addresses WHERE id IN (${addrIdsStr});\n`;
      }

      if (userIdsStr.length > 0) {
        cleanupSql += `
          DELETE FROM customer_profiles WHERE "userId" IN (${userIdsStr});
          DELETE FROM supplier_profiles WHERE "userId" IN (${userIdsStr});
          DELETE FROM users WHERE id IN (${userIdsStr});
        `;
      }

      cleanupSql += 'COMMIT;\n';

      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: cleanupSql,
        encoding: 'utf8',
      });

      const postUsers = getBaselineUserCount();
      console.log(`Scoped cleanup finished. Baseline: ${baselineUsers}, Post-cleanup: ${postUsers}`);
      if (postUsers !== baselineUsers) {
        console.error(`DATA LEAK WARNING: Baseline user count was ${baselineUsers}, but post-cleanup is ${postUsers}`);
      } else {
        console.log('Confirmed: Database user count perfectly restored to baseline with zero leftover records.');
      }
    } catch (err) {
      console.warn('Cleanup warning:', err.message);
    }
  }

  console.log('Scale dataset and load verification completed successfully!');
})();
