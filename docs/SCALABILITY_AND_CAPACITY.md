# Scalability and capacity

## Current design limits

Web and API processes can run statelessly and scale horizontally, with PostgreSQL as shared state. Database indexes cover common ownership/status lookups and tanker busy-order checks. Nearby matching loads eligible candidate data and computes Haversine distances in application code; it is not a PostGIS query. Queue assignment uses PostgreSQL transaction advisory locks and conditional writes; reads and offer backfill are request-driven. Rate limiting is in-process, so limits are not globally coordinated across multiple API instances.

## 10,000 concurrent-user target

This target is unverified. No NWS benchmark has run. A concurrent-user count requires workload, infrastructure, database sizing, and measured latency/error results; framework selection alone is not evidence.

Before claiming the target:

1. Add a dedicated shared rate-limit store, distributed job queue/singleton sweeper, and metrics/error monitoring.
2. Use a managed PostgreSQL plan with PgBouncer or equivalent connection pooling; size max connections against API replicas and reserve headroom.
3. Add PostGIS geography/GiST if profiling confirms candidate matching is a bottleneck; paginate public lists and cap query ranges.
4. Add load scenarios for browse, login, polling, request creation, and accept races using synthetic accounts and isolated DB.
5. Measure p50/p95/p99 latency, throughput, error rate, DB CPU/connection saturation, memory, and cost at step load and spike load.
6. Set explicit timeouts/retry budgets and graceful degradation for optional image/map providers.

## Safe load test performed

`backend/scripts/load-smoke.mjs` was run against the isolated local NWS Docker stack on 2026-10-13. It issued `GET /api/health` (one database `SELECT 1` per request), with 10 simulated virtual clients for 20 seconds: 5,592 requests, 279.6 requests/s, p50 30.20 ms, p95 75.61 ms, p99 114.30 ms, 0 errors. This is a lightweight local health-query smoke test, not a booking-workflow benchmark and not evidence of 10,000 real or concurrent users. Infrastructure was a local Windows machine running Docker Desktop with the isolated NWS API and PostgreSQL containers; machine CPU/RAM sizing was not captured.

For the next test, run only against local standalone Compose or a dedicated staging stack seeded with synthetic records. Ramp realistic browse/login/poll/request/accept workloads from 10→100→500→1,000 virtual users, stop if latency or error rate rises sharply, and record DB CPU/connections, memory, throughput, percentiles, duration, and host sizing. Never send a load test to production or a third-party service. A virtual user is a simulated client, not a real user.

