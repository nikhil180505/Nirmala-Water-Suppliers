-- Additive only: no existing columns, rows or tables are changed or removed.

-- Customer's chosen payment method at request time (existing rows default to COD/cash).
ALTER TABLE "tanker_requests" ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'COD';
ALTER TABLE "tanker_requests" ADD COLUMN "cancelledAt" TIMESTAMP(3);

-- Audit: who confirmed a payment as received.
ALTER TABLE "payments" ADD COLUMN "confirmedBy" TEXT;

-- Speeds up the "is this tanker already on an active delivery?" check used by
-- request matching and offer acceptance.
CREATE INDEX IF NOT EXISTS "orders_tankerId_status_idx" ON "orders"("tankerId", "status");
