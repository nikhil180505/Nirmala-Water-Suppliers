# Tanker Request / Nearby Supplier Flow

The existing direct tanker browsing and booking flow remains available at `/tankers` and `/book/[tankerId]`.
The home page now uses the new request flow.

## Customer flow

1. Customer chooses tanker capacity, water type and delivery address.
2. Backend creates a `TankerRequest` with status `SEARCHING`.
3. Backend finds active tankers belonging to approved suppliers whose service location is within 25 km of the delivery address.
4. One request offer is created per eligible supplier.
5. Customer sees **Finding nearby tankers...** and the request page polls for the result.
6. If a supplier accepts, the backend atomically creates the existing `Order` with status `ACCEPTED` and links it to the request.
7. Customer is redirected to the order and can open Google Maps navigation to the delivery coordinates.
8. If all offers are rejected, or the 60-second search window expires, the request becomes `EXPIRED` and the customer sees **No one accepted your request**.

## Supplier flow

1. Supplier must be admin-approved and have an active tanker.
2. Supplier sets a service location from the supplier dashboard using browser geolocation.
3. Incoming nearby requests appear automatically on the supplier dashboard.
4. Supplier accepts or rejects an incoming request.
5. On acceptance, the supplier receives the normal order workflow: `ACCEPTED -> DISPATCHED -> ARRIVED -> DELIVERING -> COMPLETED`.
6. Supplier order detail has a **Navigate to customer** Google Maps action.

## Important test setup

For a nearby request to be offered to a supplier:

- Supplier account must be `APPROVED` by admin.
- Supplier must have an `ACTIVE` tanker matching the requested capacity and water type.
- Supplier must set their service location on `/supplier`.
- Customer must save a delivery address with valid coordinates.

The matching radius is currently 25 km and the search window is 60 seconds.
