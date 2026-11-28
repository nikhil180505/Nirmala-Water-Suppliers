const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('../../backend/node_modules/jsonwebtoken');
const bcrypt = require('../../backend/node_modules/bcryptjs');

const apiURL = process.env.API_URL || 'http://localhost:4101';
const runSeed = `${Date.now()}`.slice(-6);
const runTag = `DIAG_${runSeed}`;
const password = 'ScaleTestPass123!';

const envContent = fs.readFileSync(path.resolve(__dirname, '..', '..', '.env'), 'utf8');
const jwtSecretMatch = envContent.match(/JWT_ACCESS_SECRET=(.+)/);
if (!jwtSecretMatch) throw new Error('JWT_ACCESS_SECRET not found in .env');
const jwtSecret = jwtSecretMatch[1].trim();

function getBaselineUserCount() {
  const output = execSync(
    `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`,
    { encoding: 'utf8' }
  ).trim();
  return parseInt(output, 10);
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

function phoneFor(seed, index) {
  const digits = `${seed}${index.toString().padStart(3, '0')}`.slice(-9).padStart(9, '0');
  return `+919${digits}`;
}

(async () => {
  console.log(`======================================================================`);
  console.log(`>>> DIAGNOSTIC 100-CONCURRENT BOOKING INVESTIGATION: TAG = ${runTag} <<<`);
  console.log(`======================================================================\n`);

  const baselineUsers = getBaselineUserCount();
  console.log(`Baseline user count: ${baselineUsers}`);

  const createdUserIds = [];
  const createdAddressIds = [];
  const createdBookingGroupIds = [];
  const createdRequestIds = [];

  try {
    // 1. Fetch active capacity and water type
    const capsRes = await (await fetch(`${apiURL}/api/tankers/capacities?supplierOptions=true`)).json();
    const capId = capsRes.data[0].id;
    const typesRes = await (await fetch(`${apiURL}/api/tankers/water-types?supplierOptions=true`)).json();
    const waterTypeId = typesRes.data[0].id;

    const pwdHash = bcrypt.hashSync(password, 10);
    const customerRecords = [];

    // 2. Generate 100 customers with saved addresses
    console.log('Generating 100 Customers with addresses...');
    let custUserSql = 'INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ';
    let custProfileSql = 'INSERT INTO customer_profiles ("id", "userId", "name", "createdAt", "updatedAt") VALUES ';
    let addrSql = 'INSERT INTO addresses ("id", "customerId", "label", "formattedAddress", "latitude", "longitude", "isDefault", "createdAt", "updatedAt") VALUES ';

    for (let i = 1; i <= 100; i++) {
      const userId = crypto.randomUUID();
      const profileId = crypto.randomUUID();
      const addrId = crypto.randomUUID();
      const phone = phoneFor(runSeed, i);
      const email = `diag.cust.${runSeed}.${i}@example.test`;
      const name = `Diag Customer ${i}`;
      const token = jwt.sign({ userId, role: 'CUSTOMER' }, jwtSecret, { expiresIn: '1h' });

      custUserSql += `('${userId}', '${phone}', '${email}', '${pwdHash}', 'CUSTOMER', 'ACTIVE', NOW(), NOW()),`;
      custProfileSql += `('${profileId}', '${userId}', '${name}', NOW(), NOW()),`;
      addrSql += `('${addrId}', '${profileId}', 'Diag Address ${i}', 'Street ${i}, Diag Colony', 19.076000, 72.877700, true, NOW(), NOW()),`;

      createdUserIds.push(userId);
      createdAddressIds.push(addrId);
      customerRecords.push({ userId, profileId, addrId, token });
    }

    custUserSql = custUserSql.slice(0, -1) + ';';
    custProfileSql = custProfileSql.slice(0, -1) + ';';
    addrSql = addrSql.slice(0, -1) + ';';

    execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
      input: custUserSql + '\n' + custProfileSql + '\n' + addrSql,
      encoding: 'utf8',
    });
    console.log('100 Customers generated successfully.');

    // 3. Clear server timing metrics
    await fetch(`${apiURL}/api/tanker-requests/diagnostics/metrics/clear`, { method: 'POST' });

    // 4. Fire 100 concurrent requests simultaneously
    console.log('\nFiring 100 simultaneous booking requests (1 request per customer)...');
    const startOverall = Date.now();
    const durations = [];

    const promises = customerRecords.map((cust, idx) => {
      const t0 = Date.now();
      return fetch(`${apiURL}/api/tanker-requests`, {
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
          customerNote: `Diagnostic Request ${idx + 1}`,
          confirmedAvailability: true,
        }),
      }).then(async (res) => {
        const dur = Date.now() - t0;
        durations.push(dur);
        const body = await res.json();
        if (body.success && body.data) {
          createdBookingGroupIds.push(body.data.id);
          if (body.data.requests) {
            for (const r of body.data.requests) createdRequestIds.push(r.id);
          }
        }
        return { status: res.status, ok: res.ok, duration: dur };
      }).catch((err) => {
        const dur = Date.now() - t0;
        durations.push(dur);
        return { status: 0, ok: false, duration: dur, error: err.message };
      });
    });

    // Check Postgres active connections during execution
    setTimeout(() => {
      try {
        const pgStats = execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "
          SELECT 
            count(*) AS total_backends,
            count(*) FILTER (WHERE state = 'active') AS active_queries,
            count(*) FILTER (WHERE wait_event_type = 'Lock') AS lock_waits,
            count(*) FILTER (WHERE wait_event_type = 'IO') AS io_waits,
            count(*) FILTER (WHERE wait_event_type = 'Client') AS client_waits
          FROM pg_stat_activity WHERE pid <> pg_backend_pid();
        "`, { encoding: 'utf8' }).trim();
        console.log(`\n[Postgres Mid-Flight Activity]: ${pgStats}`);
      } catch {}
    }, 1000);

    const responses = await Promise.all(promises);
    const totalDuration = Date.now() - startOverall;

    const successCount = responses.filter(r => r.ok).length;
    const errorCount = responses.length - successCount;
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    const p50 = quantile(durations, 0.5);
    const p95 = quantile(durations, 0.95);
    const p99 = quantile(durations, 0.99);

    console.log(`\n--- Client-Measured Latency (100 Concurrent Requests) ---`);
    console.log(`Total Duration: ${totalDuration}ms`);
    console.log(`Throughput: ${(100 / (totalDuration / 1000)).toFixed(1)} RPS`);
    console.log(`Average: ${avg.toFixed(1)}ms`);
    console.log(`p50: ${p50.toFixed(1)}ms`);
    console.log(`p95: ${p95.toFixed(1)}ms`);
    console.log(`p99: ${p99.toFixed(1)}ms`);
    console.log(`Success: ${successCount}/100, Errors: ${errorCount}`);

    // 5. Fetch server-side instrumentation breakdown
    const metricsRes = await fetch(`${apiURL}/api/tanker-requests/diagnostics/metrics`);
    const metricsJson = await metricsRes.json();
    console.log(`\n--- Server-Side Instrumentation Breakdown (${metricsJson.data?.sampleCount} samples) ---`);
    console.log(JSON.stringify(metricsJson.data, null, 2));

  } finally {
    // 6. Scoped cleanup
    console.log('\n--- Cleaning up diagnostic records ---');
    try {
      const userIdsStr = createdUserIds.map(id => `'${id}'`).join(',');
      const bgIdsStr = createdBookingGroupIds.map(id => `'${id}'`).join(',');
      const reqIdsStr = createdRequestIds.map(id => `'${id}'`).join(',');
      const addrIdsStr = createdAddressIds.map(id => `'${id}'`).join(',');

      let cleanupSql = 'BEGIN;\n';
      if (reqIdsStr) {
        cleanupSql += `DELETE FROM tanker_requests WHERE id IN (${reqIdsStr});\n`;
      }
      if (bgIdsStr) {
        cleanupSql += `DELETE FROM tanker_booking_groups WHERE id IN (${bgIdsStr});\n`;
      }
      if (userIdsStr) {
        cleanupSql += `DELETE FROM notifications WHERE "userId" IN (${userIdsStr});\n`;
      }
      if (addrIdsStr) {
        cleanupSql += `DELETE FROM addresses WHERE id IN (${addrIdsStr});\n`;
      }
      if (userIdsStr) {
        cleanupSql += `
          DELETE FROM customer_profiles WHERE "userId" IN (${userIdsStr});
          DELETE FROM users WHERE id IN (${userIdsStr});
        `;
      }
      cleanupSql += 'COMMIT;\n';

      execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
        input: cleanupSql,
        encoding: 'utf8',
      });

      const postUsers = getBaselineUserCount();
      console.log(`Cleanup complete. Baseline: ${baselineUsers}, Post-cleanup: ${postUsers}`);
    } catch (err) {
      console.error('Cleanup error:', err.message);
    }
  }
})();
