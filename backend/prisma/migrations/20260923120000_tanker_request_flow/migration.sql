-- Supplier service location used for nearby-request matching.
ALTER TABLE "supplier_profiles" ADD COLUMN "latitude" DECIMAL(9,6);
ALTER TABLE "supplier_profiles" ADD COLUMN "longitude" DECIMAL(9,6);

CREATE TYPE "TankerRequestStatus" AS ENUM ('SEARCHING', 'ACCEPTED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "TankerRequestOfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED');

CREATE TABLE "tanker_requests" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "requestNumber" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "addressId" TEXT NOT NULL,
  "capacityId" TEXT NOT NULL,
  "waterTypeId" TEXT NOT NULL,
  "status" "TankerRequestStatus" NOT NULL DEFAULT 'SEARCHING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedSupplierId" TEXT,
  "acceptedTankerId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tanker_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tanker_requests_requestNumber_key" ON "tanker_requests"("requestNumber");
CREATE INDEX "tanker_requests_customerId_status_idx" ON "tanker_requests"("customerId", "status");
CREATE INDEX "tanker_requests_status_expiresAt_idx" ON "tanker_requests"("status", "expiresAt");

CREATE TABLE "tanker_request_offers" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "requestId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "tankerId" TEXT NOT NULL,
  "status" "TankerRequestOfferStatus" NOT NULL DEFAULT 'PENDING',
  "distanceKm" DECIMAL(8,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tanker_request_offers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tanker_request_offers_requestId_supplierId_key" ON "tanker_request_offers"("requestId", "supplierId");
CREATE INDEX "tanker_request_offers_supplierId_status_idx" ON "tanker_request_offers"("supplierId", "status");
CREATE INDEX "tanker_request_offers_requestId_status_idx" ON "tanker_request_offers"("requestId", "status");

ALTER TABLE "orders" ADD COLUMN "requestId" TEXT;
CREATE UNIQUE INDEX "orders_requestId_key" ON "orders"("requestId");

ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_capacityId_fkey" FOREIGN KEY ("capacityId") REFERENCES "tanker_capacities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_waterTypeId_fkey" FOREIGN KEY ("waterTypeId") REFERENCES "water_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_acceptedSupplierId_fkey" FOREIGN KEY ("acceptedSupplierId") REFERENCES "supplier_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tanker_requests" ADD CONSTRAINT "tanker_requests_acceptedTankerId_fkey" FOREIGN KEY ("acceptedTankerId") REFERENCES "tankers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "tanker_request_offers" ADD CONSTRAINT "tanker_request_offers_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "tanker_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tanker_request_offers" ADD CONSTRAINT "tanker_request_offers_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tanker_request_offers" ADD CONSTRAINT "tanker_request_offers_tankerId_fkey" FOREIGN KEY ("tankerId") REFERENCES "tankers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders" ADD CONSTRAINT "orders_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "tanker_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
