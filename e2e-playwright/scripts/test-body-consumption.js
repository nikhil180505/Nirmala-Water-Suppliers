const API_BASE = 'http://localhost:4101';

async function testFetch(consumeBody) {
  console.log(`\n--- Testing ${consumeBody ? 'WITH body consumption' : 'WITHOUT body consumption'} ---`);
  
  // Sequence: 100 reqs @ 10, then immediately 100 reqs @ 30
  for (const concurrency of [10, 30]) {
    const total = 100;
    let index = 0;
    const results = [];
    const tStart = Date.now();

    async function worker() {
      while (index < total) {
        const i = index++;
        const t0 = Date.now();
        try {
          const res = await fetch(`${API_BASE}/api/tankers`);
          if (consumeBody) {
            await res.arrayBuffer(); // drain socket completely
          }
          const dur = Date.now() - t0;
          results.push({ dur, status: res.status, ok: res.ok, err: null });
        } catch (err) {
          const dur = Date.now() - t0;
          results.push({ dur, status: 0, ok: false, err: err.message, code: err.cause?.code });
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    const totalDur = Date.now() - tStart;
    const ok = results.filter(r => r.ok).length;
    const failed = results.filter(r => !r.ok);
    const lats = results.map(r => r.dur).sort((a, b) => a - b);
    const p95 = lats[Math.floor(lats.length * 0.95)];
    const p99 = lats[Math.floor(lats.length * 0.99)];

    console.log(`Conc ${concurrency}: total=${totalDur}ms, ok=${ok}, failed=${failed.length}, p95=${p95}ms, p99=${p99}ms`);
    if (failed.length > 0) {
      console.log(`  Failures sample:`, failed.slice(0, 3));
    }
  }
}

async function run() {
  await testFetch(false); // Reproduce without consumption
  await new Promise(r => setTimeout(r, 2000));
  await testFetch(true);  // Compare with consumption
}

run().catch(console.error);
