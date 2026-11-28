CREATE TABLE "order_live_locations" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "latitude" DECIMAL(9,6),
  "longitude" DECIMAL(9,6),
  "updatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_live_locations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "order_live_locations_orderId_key" ON "order_live_locations"("orderId");
ALTER TABLE "order_live_locations" ADD CONSTRAINT "order_live_locations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;