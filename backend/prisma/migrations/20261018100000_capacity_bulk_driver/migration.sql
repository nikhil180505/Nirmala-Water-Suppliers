-- Refuse the migration before any DDL if legacy assignments already violate
-- the one-driver/one-active-delivery rule. Resolve those deliveries explicitly
-- before deploying; this migration never rewrites order history.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "orders"
    WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING')
    GROUP BY "supplierId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot create orders_one_active_delivery_per_driver while a supplier has multiple active deliveries.';
  END IF;
END $$;

CREATE TABLE "tanker_booking_groups" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "addressId" TEXT NOT NULL,
  "capacityId" TEXT NOT NULL,
  "waterTypeId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "totalAmount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tanker_booking_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tanker_booking_groups_quantity_check" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "tanker_booking_groups_idempotencyKey_key" ON "tanker_booking_groups"("idempotencyKey");
CREATE INDEX "tanker_booking_groups_customerId_createdAt_idx" ON "tanker_booking_groups"("customerId", "createdAt");
ALTER TABLE "tanker_booking_groups" ADD CONSTRAINT "tanker_booking_groups_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tanker_booking_groups" ADD CONSTRAINT "tanker_booking_groups_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_booking_groups" ADD CONSTRAINT "tanker_booking_groups_capacityId_fkey" FOREIGN KEY ("capacityId") REFERENCES "tanker_capacities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_booking_groups" ADD CONSTRAINT "tanker_booking_groups_waterTypeId_fkey" FOREIGN KEY ("waterTypeId") REFERENCES "water_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD COLUMN "bookingGroupId" TEXT;
ALTER TABLE "tanker_requests" ADD COLUMN "groupSequence" INTEGER;
CREATE INDEX "tanker_requests_bookingGroupId_groupSequence_idx" ON "tanker_requests"("bookingGroupId", "groupSequence");
CREATE UNIQUE INDEX "tanker_requests_bookingGroupId_groupSequence_key" ON "tanker_requests"("bookingGroupId", "groupSequence") WHERE "bookingGroupId" IS NOT NULL;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_bookingGroupId_fkey" FOREIGN KEY ("bookingGroupId") REFERENCES "tanker_booking_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A supplier account is the driver identity. This index is the final database
-- guard across every acceptance path, including concurrent different tankers.
CREATE UNIQUE INDEX "orders_one_active_delivery_per_driver" ON "orders"("supplierId")
WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING');
