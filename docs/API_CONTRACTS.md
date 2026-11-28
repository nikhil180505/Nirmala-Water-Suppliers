# API contracts (observed)

All routes are mounted under `/api`. Most successful responses are `{ success: true, data }`; shared error middleware returns a safe error shape and HTTP status. JSON request validation uses Zod. Protected operations require the authenticated role noted below. Check route/controller/validator files when making changes; this concise contract is not generated OpenAPI.

| Route family | Methods and behavior | Access |
|---|---|---|
| `/health` | `GET` liveness/health response. | Public |
| `/auth` | Register customer/supplier, login, logout, refresh, current session/profile. | Public or authenticated as appropriate |
| `/suppliers` | Browse supplier details, supplier profile/service location and reviews. | Public reads; supplier-owned writes |
| `/tankers` | Browse/filter/paginate eligible tankers, detail, supplier CRUD, photo upload/management. | Public reads; owning supplier writes; admin approval |
| `/tankers/marketplace-options` | Get priced, uncommitted tanker capacities and water types available within the configured service radius of a delivery point. | Public |
| `/addresses` | List/create/update/delete own address, set default. | Customer |
| `/orders` | Direct booking, list/detail, cancel eligible order, supplier status actions, completion GPS, payment method/status. | Customer or assigned supplier; admin operations restricted |
| `/tanker-requests` | Create/list/detail/cancel nearby request; supplier incoming offers; accept/reject offer. | Customer owner or eligible supplier |
| `/admin` | Dashboard stats and user/supplier/tanker/order/lookup administration. | Admin |
| `/reviews` | Create and list reviews; one per completed order. | Customer for owned order; public aggregate/read routes where exposed |
| `/notifications` | List own recent notifications/unread count and mark an owned notification read. | Authenticated owner |
| `/orders/:id/tracking` | Read an active order's opt-in supplier location; supplier can enable/disable and update its foreground location. | Assigned supplier and order customer read; assigned supplier writes |

## Important payloads and states

- `POST /tanker-requests`: `{ addressId, capacityId, waterTypeId, paymentMethod? }`; method enum `COD | ONLINE`, defaults to COD.
- Public `GET /tankers/capacities` and `/tankers/water-types` show global values backed by eligible active tanker inventory. `GET /tankers/marketplace-options?latitude=&longitude=` returns priced, uncommitted inventory options within `SEARCH_RADIUS_KM`; both lists are empty when no eligible tanker is nearby. Supplier lookup calls expose active configured values for registering a new tanker; admin calls can inspect inactive lookup rows.
- `POST /tanker-requests/:id/cancel`: customer may cancel only a searching request; closes offers.
- `POST /tanker-requests/offers/:offerId/accept`: supplier accepts an eligible offer; one transaction returns the resulting order; losing concurrent accepts receive conflict.
- Order states: `PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`, `DISPATCHED`, `ARRIVED`, `DELIVERING`, `COMPLETED`. Legal transitions are enforced server-side.
- Delivery completion submits current supplier coordinates; missing/invalid or >200 m is rejected.
- Payment methods: `COD`, `ONLINE`; states `PENDING`, `COMPLETED`, `FAILED`, `REFUNDED`. Current code only confirms receipt manually; no gateway writes transaction IDs or handles refunds.
- IDs are validated as UUIDs where applicable. Ownership failures use not-found/forbidden responses to avoid object disclosure.

For exact endpoint signatures, inspect `backend/src/routes`, paired controller and validator files. API docs are not yet emitted as OpenAPI; this is an implementation follow-up.

