# Tanker Request Flow Fixes

Applied after reviewing the proposed backend/frontend issues.

## Implemented
- Loaded the supplier's `user` relation when finding tankers for request matching, so supplier notification user IDs are valid.
- Fixed customer notification foreign-key usage: notifications now use `CustomerProfile.userId`, not `CustomerProfile.id`.
- Added an expiry notification when a searching request times out, and expired pending offers are marked `EXPIRED` in the same transaction.
- Supplier acceptance still uses the atomic request claim, and the frontend now navigates directly to the created supplier order after acceptance.
- Current location now takes precedence over a previously selected saved address when creating a tanker request.
- Added a minimum five-character address input constraint to match backend validation.
- Added a customer-role guard on `/request-tanker` so supplier/admin accounts get a clear dashboard message instead of a confusing address permission error.
- Supplier dashboard now clearly tells approved suppliers to set a service location before incoming requests can appear.

## Reviewed but not changed
- `Order.requestId @unique` is intentional for the one-request-to-one-order relationship and is not itself a collision bug.
- `Pagination` already renders under a `Suspense` boundary through `/tankers/page.tsx`, so no change was necessary there.
- Admin customer queries already include the required user fields and the frontend `AdminCustomer.user` is non-optional.
