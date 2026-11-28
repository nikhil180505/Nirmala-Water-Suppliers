# Feature inventory from the reference

Source inspected: `water-tanker-platform-fixed-consolidated`, read-only. Its README, change/test report, Prisma schema, API route tree, service/repository code, frontend routes/components, and Playwright specs were reviewed. The old project describes the product as JalConnect; this workspace is the NWS product copy.

## Roles and capabilities

| Role | Existing implemented workflows |
|---|---|
| Customer | Register/login/logout/session refresh, customer profile, up to three owned addresses, browse/filter tankers, make a direct booking, submit a nearby request with payment method, view/cancel eligible requests, track orders and permitted navigation, cancel eligible orders, see payment state, submit one review per order. |
| Supplier | Register/profile/service coordinates, admin-pending approval, create/manage tankers and photos, receive eligible nearby offers, accept/reject offers, process assigned orders through the guarded lifecycle, complete within 200 m GPS tolerance, confirm received payment, inspect assigned order history. |
| Admin | Role-protected dashboard/statistics, inspect users/suppliers/tankers/orders, approve/reject suppliers and tankers, manage capacity/water type lookups and account/order operations exposed by admin routes. |

## NWS additions and verified scope (2026-10-14)

- Homepage tanker size, water type, and selected map coordinates are retained through the request navigation and authentication redirect using session storage; coordinates are no longer placed in the URL. The request form restores those choices after refresh and uses the edited values in its API payload.
- Leaflet/OpenStreetMap selection is available on customer location forms, supplier service location settings, and customer active-order tracking. Attribution is visible. No address geocoding or text search is implemented.
- Supplier location sharing for active deliveries is explicit opt-in, foreground browser GPS, and throttled. The assigned customer and supplier can view last-updated time; ended orders clear tracking data.
- In-app user notifications are available for order, supplier approval, and payment events. Cloudinary image handling remains configured through server-only credentials; uploading requires owner configuration in Vercel.

## Business rules observed

- Tanker requests use a configurable 6 km default Haversine matching radius. Eligibility requires an explicitly available approved supplier, active compatible tanker, valid service coordinates, active capacity/water type, and an uncommitted tanker.
- Requests stay durably queued until accepted or customer-cancelled. FIFO acceptance is checked transactionally across the database; in-app notifications are deduplicated. Supplier and tanker availability are separate controls.
- Customer estimates use a 90-minute initial cycle and a capacity/water-specific delivery median after five observations. Daily hours default to 06:00–22:00 Asia/Kolkata; no filling or traffic estimates are available.
- First valid supplier acceptance wins. Acceptance locks the tanker row and conditionally claims a still-searching, unexpired request in a transaction. Other accepts conflict.
- Delivery: `ACCEPTED → DISPATCHED → ARRIVED → DELIVERING → COMPLETED`. Only allowed edges are accepted; compare-and-set writes and status history protect concurrent changes.
- Customer cancellation is limited to pending/accepted order states. Navigation appears only for active delivery states and uses supplier service coordinates as origin.
- Completion requires coordinates within 200 m of the delivery address. Arrival itself has no GPS requirement.
- Payment is separate from fulfillment. Delivery completion never marks payment paid. The assigned supplier may confirm a pending payment only from allowed in-progress/completed states. Method becomes locked after payment. ONLINE is manually confirmed; no gateway is integrated.
- Customer-facing request views do not disclose phone/email for every offered supplier. Customer-owned address/order checks prevent cross-customer reads/writes.
- Saved address limit is three.
- Price and delivery values are snapshotted onto orders.

## API surface

Mounted under `/api`: `/health`, `/auth`, `/suppliers`, `/tankers`, `/addresses`, `/orders`, `/admin`, `/reviews`, `/tanker-requests`. See [API_CONTRACTS.md](API_CONTRACTS.md) for observed route contracts. API responses generally use `{ success, data }`; errors are handled by shared middleware.

## Data model

The reference Prisma schema contains users, role profiles, capacities, water types, tankers/photos, addresses, orders and status history, tanker requests/offers, payments, reviews, and notifications. PostgreSQL migrations are under `backend/prisma/migrations`. Details: [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## Useful patterns carried forward

- Controller/service/repository separation and Zod request validation.
- Prisma conditional writes, row locking, and explicit transaction boundaries for state races.
- Centralized business constants and coordinate validation.
- Polling with sequential timers that stop on terminal/auth states.
- Role-aware session restoration and accessible responsive components.
- Standalone Compose project with a separate named PostgreSQL volume.

## Gaps/ambiguities retained explicitly

- No online payment processor, geocoder/place search, supplier cancellation flow for an accepted order, or external notification delivery is configured. Live GPS is foreground-only, opt-in, and limited to active deliveries; see `KNOWN_ISSUES.md`.
- Direct booking and nearby request fulfillment coexist; their supplier acceptance/assignment semantics differ.
- Price, delivery charge, and possible refunds are not governed by a documented fee/tax policy.
- Reference claims extensive verification but its prior machine/evidence is not NWS verification. All checks must be rerun in this workspace.

