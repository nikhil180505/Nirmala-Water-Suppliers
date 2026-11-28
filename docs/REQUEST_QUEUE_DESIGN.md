# Durable request queue design

## State transitions

`SEARCHING` is the durable queued state: its existing database `createdAt` and unique `id` define FIFO order. A request remains `SEARCHING` until a supplier accepts it or the customer cancels it; it no longer expires because a page was closed, a function stopped, or the service was closed overnight. Its existing offer rows are invitations to eligible suppliers, not assignments. The request changes to `ACCEPTED` only in the same transaction that creates its order and payment. Existing order states continue through `ACCEPTED` → `DISPATCHED` → `ARRIVED` → `DELIVERING` → `COMPLETED`, with existing cancellation/rejection rules.

Customer cancellation is allowed only while the request is `SEARCHING`; a successful cancellation closes pending offers. It releases its FIFO position immediately. Once accepted, the customer must use the existing order cancellation lifecycle.

## Eligibility and concurrency

Eligibility is evaluated from persisted supplier approval/account/availability, each individual tanker approval/activity, active capacity and water type, valid supplier service coordinates, the configured Haversine radius (6 km by default), and absence of an incompatible active order. Supplier availability does not stand in for tanker availability. Existing direct booking remains intact.

Offer acceptance and offer creation are compare-and-set transactions. A PostgreSQL transaction advisory lock serializes queue decisions across serverless instances; dispatch revalidates request, supplier, tanker, occupancy, coordinates, compatibility, and radius under that lock before creating offers or notifications. A row lock on the selected tanker additionally prevents two active orders for that tanker. FIFO comparison uses `(createdAt, id)` and filters earlier requests by actual shared compatibility and the same configured radius; an incompatible earlier request does not block a resource. Before assignment, acceptance rechecks current supplier/tanker/account eligibility, current order occupancy, and whether an earlier `SEARCHING` request can use this same tanker. If so, the later request cannot take it. The request status claim, order, payment, closed offers, and idempotent in-app notification commit together. Supplier, tanker, service-location, and account availability changes use the same advisory lock, so a deactivation cannot race an assignment. Direct bookings and customer cancellations share the assignment lock. Supplier polling advances a persisted cursor through 200-request batches, so the scan survives restarts and does not repeatedly stop at the oldest page. Queue reads remain customer-owned and return only that customer's position and estimate.

## ETA and hours

The initial cycle estimate is 90 minutes. Once the database has at least five valid completed `ACCEPTED`-to-`COMPLETED` observations for the relevant capacity/water type, a rolling median can replace the fallback. Direct bookings use their accepted status-history timestamp when available; legacy request orders can fall back to order creation time. No filling/travel components are asserted without reliable measurements. ETA is a range and can be unavailable when the compatible pool or schedule is unknown. Database-backed notification snapshots suppress ETA notices unless the estimate moves by at least 30 minutes or the availability reason changes. Default service hours are 06:00–22:00 Asia/Kolkata, configurable with `SERVICE_TIME_ZONE`, `SERVICE_OPEN_HOUR`, and `SERVICE_CLOSE_HOUR`; these defaults must be reviewed against actual operations before production rollout.

## Current constraints

The matching radius defaults to 6 km and can be changed using the validated backend `SEARCH_RADIUS_KM` environment variable (accepted range greater than 0 through 100 km). The initial service window is a documented default and must be confirmed by the operator. The current schema has no measurements for filling/travel, so only observed order lifecycle duration and configured hours inform estimates. No external notification provider is enabled; in-app notifications remain the dependable baseline. Browser push would require a Firebase project, HTTPS service worker, browser consent, and server credentials; none exists in this repository, so it remains optional future work.

## Independent review notes

The `agy` review identified tie timestamp ordering and limited older-request scans as FIFO risks, and called out late supplier activation as requiring offer backfill. The implementation uses the unique ID tie-break, scans all older requests for acceptance, and request-driven offer backfill runs when customers read their queue or an active supplier polls incoming requests. Keep these paths covered in database-backed concurrency tests before production rollout.
