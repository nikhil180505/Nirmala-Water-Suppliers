-- Supplier decisions are fleet-wide. Declining or timing out a request
-- advances that supplier's queue without closing the request for others.
CREATE TYPE "TankerRequestSupplierDecisionStatus" AS ENUM ('REJECTED', 'TIMED_OUT');

CREATE TABLE "tanker_request_supplier_decisions" (
  "id" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "status" "TankerRequestSupplierDecisionStatus" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tanker_request_supplier_decisions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tanker_request_supplier_decisions_supplierId_requestId_key"
  ON "tanker_request_supplier_decisions"("supplierId", "requestId");
CREATE INDEX "tanker_request_supplier_decisions_requestId_status_idx"
  ON "tanker_request_supplier_decisions"("requestId", "status");

ALTER TABLE "tanker_request_supplier_decisions"
  ADD CONSTRAINT "tanker_request_supplier_decisions_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "supplier_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tanker_request_supplier_decisions"
  ADD CONSTRAINT "tanker_request_supplier_decisions_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "tanker_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tanker_request_offers" ADD COLUMN "responseExpiresAt" TIMESTAMP(3);
UPDATE "tanker_request_offers"
SET "responseExpiresAt" = CASE
  -- Existing offers were broadcast without supplier-level queue semantics.
  -- Let the new API start their response window only when that offer is shown.
  WHEN "status" = 'PENDING' THEN TIMESTAMP '9999-12-31 23:59:59.999'
  ELSE "createdAt" + INTERVAL '5 minutes'
END
WHERE "responseExpiresAt" IS NULL;
ALTER TABLE "tanker_request_offers" ALTER COLUMN "responseExpiresAt" SET NOT NULL;
-- Keep old API instances safe during the rolling deployment window. New code
-- supplies an explicit TTL; older instances can omit the field temporarily.
ALTER TABLE "tanker_request_offers" ALTER COLUMN "responseExpiresAt"
  SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '5 minutes');
CREATE INDEX "tanker_request_offers_supplierId_status_responseExpiresAt_idx"
  ON "tanker_request_offers"("supplierId", "status", "responseExpiresAt");
CREATE INDEX "tanker_requests_capacityId_waterTypeId_status_createdAt_id_idx"
  ON "tanker_requests"("capacityId", "waterTypeId", "status", "createdAt", "id");
CREATE INDEX "tanker_requests_deliveryLatitudeSnapshot_deliveryLongitudeSnapshot_idx"
  ON "tanker_requests"("deliveryLatitudeSnapshot", "deliveryLongitudeSnapshot");

-- The business rule is one active assignment per supplier. Abort safely if
-- existing data violates it; never rewrite or cancel historical assignments.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "orders"
    WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING')
    GROUP BY "supplierId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one active delivery per supplier while a supplier has multiple active deliveries.';
  END IF;
END $$;

DROP INDEX "orders_one_active_delivery_per_tanker";
CREATE UNIQUE INDEX "orders_one_active_delivery_per_supplier" ON "orders"("supplierId")
WHERE "status" IN ('ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING');
