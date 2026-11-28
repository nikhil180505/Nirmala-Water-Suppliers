const API_BASE = 'http://localhost:4101';

async function benchmark(name, url, total, concurrency) {
  let index = 0;
  let active = 0;
  let peak = 0;
  const results = [];
  const start = Date.now();

  async function worker() {
    while (index < total) {
      const i = index++;
      active++;
      if (active > peak) peak = active;
      const t0 = Date.now();
      try {
        const res = await fetch(url);
        const duration = Date.now() - t0;
        let body = '';
        if (!res.ok) {
          try { body = await res.text(); } catch (e) {}
        }
        results.push({ i, duration, status: res.status, ok: res.ok, body, error: null });
      } catch (err) {
        const duration = Date.now() - t0;
        results.push({ i, duration, status: 0, ok: false, body: '', error: err.message, cause: err.cause?.message || err.cause?.code });
      } finally {
        active--;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalDuration = Date.now() - start;
  const latencies = results.map(r => r.duration).sort((a, b) => a - b);
  const okCount = results.filter(r => r.ok).length;
  const failCount = results.length - okCount;
  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];
  const max = latencies[latencies.length - 1];

  console.log(`[${name}] ${total} reqs @ conc ${concurrency}: total=${totalDuration}ms, ok=${okCount}, fail=${failCount}, p50=${p50}ms, p95=${p95}ms, p99=${p99}ms, max=${max}ms`);
  if (failCount > 0) {
    const statusCounts = {};
    const errorCounts = {};
    for (const r of results.filter(r => !r.ok)) {
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
      const errKey = r.error || (r.body ? r.body.slice(0, 50) : `HTTP ${r.status}`);
      errorCounts[errKey] = (errorCounts[errKey] || 0) + 1;
    }
    console.log(`  Failures by status:`, statusCounts);
    console.log(`  Failures by error:`, errorCounts);
    console.log(`  Sample failed request:`, results.find(r => !r.ok));
  }
  return { okCount, failCount, p95, p99, max };
}

async function run() {
  console.log('Testing Marketplace sequence:');
  await benchmark('Marketplace 10', `${API_BASE}/api/tankers`, 100, 10);
  await benchmark('Marketplace 30', `${API_BASE}/api/tankers`, 100, 30);
  await benchmark('Marketplace 60', `${API_BASE}/api/tankers`, 100, 60);

  console.log('\nTesting Health sequence:');
  await benchmark('Health 50', `${API_BASE}/api/health`, 500, 50);
  await benchmark('Health 100', `${API_BASE}/api/health`, 500, 100);
  await benchmark('Health 200', `${API_BASE}/api/health`, 500, 200);
}

run().catch(console.error);
