const http = require('http');

const API_BASE = 'http://localhost:4101';

async function testEndpoint(name, url, totalRequests, concurrency) {
  console.log(`\n=== Testing ${name} (${url}) | Total: ${totalRequests}, Concurrency: ${concurrency} ===`);
  const results = [];
  let index = 0;
  let activeInFlight = 0;
  let peakActive = 0;

  const start = Date.now();

  async function worker() {
    while (index < totalRequests) {
      const i = index++;
      activeInFlight++;
      if (activeInFlight > peakActive) peakActive = activeInFlight;
      const t0 = Date.now();
      try {
        const res = await fetch(url);
        const duration = Date.now() - t0;
        let body = '';
        if (!res.ok) {
          try { body = await res.text(); } catch (e) { body = 'Could not read body'; }
        }
        results.push({ i, duration, status: res.status, ok: res.ok, body, error: null });
      } catch (err) {
        const duration = Date.now() - t0;
        results.push({ i, duration, status: 0, ok: false, body: '', error: err.message, cause: err.cause?.message || err.cause?.code });
      } finally {
        activeInFlight--;
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);
  const totalDuration = Date.now() - start;

  const latencies = results.map(r => r.duration).sort((a, b) => a - b);
  const successful = results.filter(r => r.ok).length;
  const failed = results.filter(r => !r.ok);

  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];

  console.log(`Results for ${name}:`);
  console.log(`Total duration: ${totalDuration}ms`);
  console.log(`Peak active concurrency: ${peakActive}`);
  console.log(`Successful: ${successful}/${totalRequests}`);
  console.log(`Failed: ${failed.length}/${totalRequests}`);
  console.log(`p50: ${p50}ms | p95: ${p95}ms | p99: ${p99}ms | max: ${latencies[latencies.length - 1]}ms`);

  if (failed.length > 0) {
    console.log(`Sample failures (up to 5):`);
    failed.slice(0, 5).forEach((f, idx) => {
      console.log(`  [${idx}] Req #${f.i}: status=${f.status}, duration=${f.duration}ms, error=${f.error}, cause=${f.cause}, body=${f.body.slice(0, 150)}`);
    });
  }

  return { totalRequests, concurrency, durationMs: totalDuration, p50, p95, p99, successful, failed: failed.length, failureSamples: failed.slice(0, 10) };
}

async function main() {
  console.log('--- Checking backend logs before reproduction ---');
  // First test marketplace @ 30
  const marketResult = await testEndpoint('Marketplace', `${API_BASE}/api/tankers`, 100, 30);

  // Second test health @ 200
  const healthResult = await testEndpoint('Health Probes', `${API_BASE}/api/health`, 500, 200);

  console.log('\n--- Summary ---');
  console.log(JSON.stringify({ marketResult, healthResult }, null, 2));
}

main().catch(console.error);
