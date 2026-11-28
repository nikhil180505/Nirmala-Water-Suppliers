-- Replace the supplier-wide guard from the parent booking migration with
-- independent capacity guards for each tanker owned by a supplier.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "orders"
    WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING')
    GROUP BY "tankerId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot create orders_one_active_delivery_per_tanker while a tanker has multiple active deliveries.';
  END IF;
END $$;

DROP INDEX "orders_one_active_delivery_per_driver";
CREATE UNIQUE INDEX "orders_one_active_delivery_per_tanker" ON "orders"("tankerId")
WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING');

DROP INDEX "tanker_request_offers_requestId_supplierId_key";
CREATE UNIQUE INDEX "tanker_request_offers_requestId_tankerId_key" ON "tanker_request_offers"("requestId", "tankerId");
