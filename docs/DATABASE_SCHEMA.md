# Database schema

The source of truth is `backend/prisma/schema.prisma`; schema changes are applied through additive Prisma migrations in `backend/prisma/migrations`. Production migrations, including the additive live-location table migration, have been applied without reset.

## Entities

| Table/model | Purpose and notable relations/constraints |
|---|---|
| User | Unique email/optional phone, password hash, role, active/suspended state. |
| CustomerProfile | One-to-one with user; owns addresses, orders, requests, reviews. |
| SupplierProfile | One-to-one with user; approval state, notes, service GPS; tankers/offers/orders. |
| TankerCapacity, WaterType | Admin-managed active lookup values used by tankers and requests. |
| Tanker | Supplier fleet, unique registration, capacity/type, price, approval/availability state; indexed by supplier/capacity/type/status. |
| TankerPhoto | Ordered image references and Cloudinary public ID. |
| Address | Customer-owned formatted address and latitude/longitude; indexed by customer. |
| Order | Customer/supplier/tanker/address, state, unique order number and optional unique request ID, immutable price snapshots, delivery/cancellation timestamps. |
| OrderStatusHistory | Append-like record of from/to state, actor, note, timestamp. |
| TankerRequest | Customer/address/capacity/type, search status, selected payment method, expiry/cancellation and optional winning supplier/tanker. Indexed by customer/status and status/expiry. |
| TankerRequestOffer | Unique request/supplier offer, tanker, status, optional distance; indexed for supplier and request queues. |
| Payment | One-to-one order, method/status/amount, optional transaction ID, paid timestamp and confirming user. |
| Review | One per order; rating/comment and customer/supplier relations. |
| Notification | User-scoped message and read state; indexed by user/read. |
| OrderLiveLocation | One optional active-delivery coordinate per order, opt-in flag and update timestamp; unique order relation and cascade on order deletion. Read is limited to the order's customer and assigned supplier. Terminal status transitions clear/disable the location. |

## Invariants and operational notes

- Foreign keys use cascade/restrict/set-null policies declared in Prisma.
- Order and request states are enums; legal transitions are service-enforced with conditional updates, not database triggers.
- Order money is stored as decimal and copied from tanker pricing at order creation.
- Address ownership and three-address cap are service-level rules.
- The unique offer constraint prevents duplicate offers per supplier/request; unique review per order and payment per order prevent duplicates.
- Active-order tanker availability depends on `ACCEPTED`, `DISPATCHED`, `ARRIVED`, `DELIVERING` plus index `(tankerId,status)`.
- Matching currently uses Haversine filtering over candidate suppliers; there is no PostGIS extension or GiST index.
- Public capacity/water lookup endpoints return only options backed by eligible active inventory, and return empty lists when no eligible inventory exists. Supplier lookup endpoints expose admin-configured active options so suppliers can register new tankers; customer API validation applies the same inventory gate. Legacy lookup rows remain stored for history and supplier onboarding.
- Migrations are additive and should use `prisma migrate deploy`. Do not use `migrate reset` or destructive schema push against non-disposable data.

