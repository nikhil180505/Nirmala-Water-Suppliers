const API_BASE = 'http://localhost:4101';

async function testHealth200() {
  const total = 500;
  const concurrency = 200;
  let index = 0;
  const results = [];
  const start = Date.now();

  async function worker(workerId) {
    while (index < total) {
      const i = index++;
      const t0 = Date.now();
      try {
        const res = await fetch(`${API_BASE}/api/health`);
        const text = await res.text();
        const duration = Date.now() - t0;
        results.push({ i, workerId, duration, status: res.status, ok: res.ok, body: text.slice(0, 100), error: null });
      } catch (err) {
        const duration = Date.now() - t0;
        results.push({ i, workerId, duration, status: 0, ok: false, body: '', error: err.message, cause: err.cause?.message || err.cause?.code });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, (_, id) => worker(id)));
  const totalDuration = Date.now() - start;

  const ok = results.filter(r => r.ok).length;
  const failed = results.filter(r => !r.ok);
  const lats = results.map(r => r.duration).sort((a, b) => a - b);

  console.log(`Health @ 200: total=${totalDuration}ms, ok=${ok}, failed=${failed.length}`);
  console.log(`p50=${lats[Math.floor(lats.length * 0.5)]}ms, p95=${lats[Math.floor(lats.length * 0.95)]}ms, max=${lats[lats.length - 1]}ms`);
  if (failed.length > 0) {
    console.log('Sample failure:');
    failed.slice(0, 5).forEach(f => console.log(`  Req #${f.i}: status=${f.status}, dur=${f.duration}ms, err=${f.error}, cause=${f.cause}, body=${f.body}`));
  }
}

testHealth200().catch(console.error);
