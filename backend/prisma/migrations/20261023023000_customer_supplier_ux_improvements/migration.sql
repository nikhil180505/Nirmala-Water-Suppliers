-- AlterTable: addresses
ALTER TABLE "addresses" ADD COLUMN IF NOT EXISTS "preferredCapacityId" TEXT;
ALTER TABLE "addresses" ADD COLUMN IF NOT EXISTS "preferredWaterTypeId" TEXT;

-- Foreign keys on addresses
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'addresses_preferredCapacityId_fkey') THEN
    ALTER TABLE "addresses" ADD CONSTRAINT "addresses_preferredCapacityId_fkey" FOREIGN KEY ("preferredCapacityId") REFERENCES "tanker_capacities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'addresses_preferredWaterTypeId_fkey') THEN
    ALTER TABLE "addresses" ADD CONSTRAINT "addresses_preferredWaterTypeId_fkey" FOREIGN KEY ("preferredWaterTypeId") REFERENCES "water_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AlterTable: tanker_requests
ALTER TABLE "tanker_requests" ADD COLUMN IF NOT EXISTS "storageType" TEXT;
ALTER TABLE "tanker_requests" ADD COLUMN IF NOT EXISTS "hoseDistanceMeters" INTEGER;
ALTER TABLE "tanker_requests" ADD COLUMN IF NOT EXISTS "roadAccessType" TEXT;

-- AlterTable: orders
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryStorageTypeSnapshot" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryHoseDistanceMetersSnapshot" INTEGER;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryRoadAccessTypeSnapshot" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryOtp" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryOtpExpiresAt" TIMESTAMP(3);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryOtpAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryOtpMaxAttempts" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryOtpVerifiedAt" TIMESTAMP(3);

-- AlterTable: delivery_schedules
ALTER TABLE "delivery_schedules" ADD COLUMN IF NOT EXISTS "storageType" TEXT;
ALTER TABLE "delivery_schedules" ADD COLUMN IF NOT EXISTS "hoseDistanceMeters" INTEGER;
ALTER TABLE "delivery_schedules" ADD COLUMN IF NOT EXISTS "roadAccessType" TEXT;
