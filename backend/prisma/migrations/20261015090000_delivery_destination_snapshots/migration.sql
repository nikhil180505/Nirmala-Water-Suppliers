-- Add immutable destination snapshots to requests and orders. All existing
-- rows are backfilled from their currently linked address before the new
-- required snapshot fields are constrained. No customer/business rows are
-- deleted or rewritten beyond copying their current address values.

ALTER TABLE "addresses"
  ADD COLUMN "isSaved" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "locationAccuracyMeters" DECIMAL(10,2),
  ADD COLUMN "locationCapturedAt" TIMESTAMP(3);

ALTER TABLE "orders"
  ADD COLUMN "deliveryAddressSnapshot" TEXT,
  ADD COLUMN "deliveryLandmarkSnapshot" TEXT,
  ADD COLUMN "deliveryLatitudeSnapshot" DECIMAL(9,6),
  ADD COLUMN "deliveryLongitudeSnapshot" DECIMAL(9,6),
  ADD COLUMN "deliveryLocationAccuracyMetersSnapshot" DECIMAL(10,2),
  ADD COLUMN "deliveryLocationCapturedAtSnapshot" TIMESTAMP(3);

UPDATE "orders" AS o
SET "deliveryAddressSnapshot" = a."formattedAddress",
    "deliveryLandmarkSnapshot" = a."landmark",
    "deliveryLatitudeSnapshot" = a."latitude",
    "deliveryLongitudeSnapshot" = a."longitude",
    "deliveryLocationAccuracyMetersSnapshot" = a."locationAccuracyMeters",
    "deliveryLocationCapturedAtSnapshot" = a."locationCapturedAt"
FROM "addresses" AS a
WHERE a."id" = o."addressId";

ALTER TABLE "orders"
  ALTER COLUMN "deliveryAddressSnapshot" SET NOT NULL,
  ALTER COLUMN "deliveryLatitudeSnapshot" SET NOT NULL,
  ALTER COLUMN "deliveryLongitudeSnapshot" SET NOT NULL;

ALTER TABLE "tanker_requests"
  ADD COLUMN "deliveryAddressSnapshot" TEXT,
  ADD COLUMN "deliveryLandmarkSnapshot" TEXT,
  ADD COLUMN "deliveryLatitudeSnapshot" DECIMAL(9,6),
  ADD COLUMN "deliveryLongitudeSnapshot" DECIMAL(9,6),
  ADD COLUMN "deliveryLocationAccuracyMetersSnapshot" DECIMAL(10,2),
  ADD COLUMN "deliveryLocationCapturedAtSnapshot" TIMESTAMP(3);

UPDATE "tanker_requests" AS r
SET "deliveryAddressSnapshot" = a."formattedAddress",
    "deliveryLandmarkSnapshot" = a."landmark",
    "deliveryLatitudeSnapshot" = a."latitude",
    "deliveryLongitudeSnapshot" = a."longitude",
    "deliveryLocationAccuracyMetersSnapshot" = a."locationAccuracyMeters",
    "deliveryLocationCapturedAtSnapshot" = a."locationCapturedAt"
FROM "addresses" AS a
WHERE a."id" = r."addressId";

ALTER TABLE "tanker_requests"
  ALTER COLUMN "deliveryAddressSnapshot" SET NOT NULL,
  ALTER COLUMN "deliveryLatitudeSnapshot" SET NOT NULL,
  ALTER COLUMN "deliveryLongitudeSnapshot" SET NOT NULL;

CREATE INDEX "addresses_customerId_isSaved_idx" ON "addresses"("customerId", "isSaved");
