// Safe local-only HTTP smoke load. This generates no records and sends no
// traffic to a provider unless API_URL is explicitly pointed elsewhere.
const api = process.env.API_URL ?? "http://localhost:4101";
const vus = Number(process.env.LOAD_VUS ?? 10);
const durationSeconds = Number(process.env.LOAD_DURATION_SECONDS ?? 20);
if (!Number.isInteger(vus) || vus < 1 || vus > 50) throw new Error("LOAD_VUS must be between 1 and 50 for this safe smoke test.");
if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 120) throw new Error("LOAD_DURATION_SECONDS must be between 1 and 120.");

const samples = [];
let errors = 0;
const deadline = Date.now() + durationSeconds * 1000;
async function virtualUser() {
  while (Date.now() < deadline) {
    const started = performance.now();
    try {
      const response = await fetch(`${api}/api/health`, { signal: AbortSignal.timeout(5000) });
      await response.arrayBuffer();
      samples.push(performance.now() - started);
      if (!response.ok) errors++;
    } catch {
      samples.push(performance.now() - started);
      errors++;
    }
  }
}
await Promise.all(Array.from({ length: vus }, virtualUser));
samples.sort((a, b) => a - b);
const percentile = (p) => samples[Math.min(samples.length - 1, Math.ceil(samples.length * p) - 1)] ?? 0;
console.log(JSON.stringify({
  target: api,
  endpoint: "GET /api/health (includes SELECT 1)",
  virtualUsers: vus,
  durationSeconds,
  requests: samples.length,
  requestsPerSecond: Number((samples.length / durationSeconds).toFixed(2)),
  latencyMs: { p50: Number(percentile(0.5).toFixed(2)), p95: Number(percentile(0.95).toFixed(2)), p99: Number(percentile(0.99).toFixed(2)) },
  errors,
  errorRatePercent: Number((errors / Math.max(1, samples.length) * 100).toFixed(3)),
}, null, 2));
if (errors > 0) process.exitCode = 1;
