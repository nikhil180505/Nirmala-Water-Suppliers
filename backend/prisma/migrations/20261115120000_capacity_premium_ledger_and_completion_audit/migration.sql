-- Configurable, serialized capacity planning window.
CREATE TABLE "delivery_capacity_config" (
  "id" TEXT NOT NULL DEFAULT 'global',
  "tankerCapacityLiters" INTEGER NOT NULL DEFAULT 6000,
  "dailyTripsPerTanker" INTEGER NOT NULL DEFAULT 10,
  "planningWindowDays" INTEGER NOT NULL DEFAULT 2,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "delivery_capacity_config_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_capacity_config_tankerCapacityLiters_check" CHECK ("tankerCapacityLiters" > 0),
  CONSTRAINT "delivery_capacity_config_dailyTripsPerTanker_check" CHECK ("dailyTripsPerTanker" > 0),
  CONSTRAINT "delivery_capacity_config_planningWindowDays_check" CHECK ("planningWindowDays" > 0)
);
INSERT INTO "delivery_capacity_config" ("id", "updatedAt") VALUES ('global', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- Completion audit is explicit and tied to the completing user.
ALTER TABLE "orders"
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "completedByUserId" TEXT;
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_completedByUserId_fkey"
    FOREIGN KEY ("completedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX "orders_completedByUserId_idx" ON "orders"("completedByUserId");
UPDATE "orders" SET "completedAt" = "deliveredAt"
WHERE "status" = 'COMPLETED' AND "completedAt" IS NULL AND "deliveredAt" IS NOT NULL;
WITH latest_completion AS (
  SELECT DISTINCT ON (h."orderId") h."orderId", h."changedBy"
  FROM "order_status_history" h
  JOIN "users" u ON u."id" = h."changedBy"
  WHERE h."toStatus" = 'COMPLETED'
  ORDER BY h."orderId", h."createdAt" DESC
)
UPDATE "orders" o SET "completedByUserId" = history."changedBy"
FROM latest_completion history
WHERE o."id" = history."orderId" AND o."completedByUserId" IS NULL;

-- Legacy delivery OTP columns remain inert for safe rollback compatibility. The application no longer reads or writes them.

-- Customer premium account policy.
ALTER TABLE "customer_profiles"
  ADD COLUMN "premiumCreditLimit" DECIMAL(12,2),
  ADD COLUMN "premiumBookingsSuspended" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TYPE "PremiumPaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER');
CREATE TYPE "PremiumInvoiceState" AS ENUM ('DRAFT', 'ISSUED', 'VOID');

CREATE TABLE "premium_invoices" (
  "id" TEXT NOT NULL,
  "invoiceNumber" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "state" "PremiumInvoiceState" NOT NULL DEFAULT 'ISSUED',
  "notes" VARCHAR(1000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "premium_invoices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "premium_invoices_invoiceNumber_key" ON "premium_invoices"("invoiceNumber");
CREATE INDEX "premium_invoices_customerId_issuedAt_idx" ON "premium_invoices"("customerId", "issuedAt");
CREATE INDEX "premium_invoices_customerId_periodStart_periodEnd_idx" ON "premium_invoices"("customerId", "periodStart", "periodEnd");

CREATE TABLE "premium_delivery_charges" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "deliveredAt" TIMESTAMP(3) NOT NULL,
  "tankerCount" INTEGER NOT NULL DEFAULT 1,
  "quantityLiters" INTEGER NOT NULL,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "totalAmount" DECIMAL(12,2) NOT NULL,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "premium_delivery_charges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "premium_delivery_charges_tankerCount_check" CHECK ("tankerCount" > 0),
  CONSTRAINT "premium_delivery_charges_quantityLiters_check" CHECK ("quantityLiters" > 0),
  CONSTRAINT "premium_delivery_charges_unitPrice_check" CHECK ("unitPrice" >= 0),
  CONSTRAINT "premium_delivery_charges_totalAmount_check" CHECK ("totalAmount" >= 0)
);
CREATE UNIQUE INDEX "premium_delivery_charges_orderId_key" ON "premium_delivery_charges"("orderId");
CREATE INDEX "premium_delivery_charges_customerId_deliveredAt_idx" ON "premium_delivery_charges"("customerId", "deliveredAt");
CREATE INDEX "premium_delivery_charges_customerId_dueAt_idx" ON "premium_delivery_charges"("customerId", "dueAt");
CREATE INDEX "premium_delivery_charges_invoiceId_idx" ON "premium_delivery_charges"("invoiceId");

CREATE TABLE "premium_payment_transactions" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "method" "PremiumPaymentMethod" NOT NULL,
  "referenceId" VARCHAR(160),
  "notes" VARCHAR(1000),
  "recordedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "premium_payment_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "premium_payment_transactions_amount_check" CHECK ("amount" > 0)
);
CREATE INDEX "premium_payment_transactions_customerId_paymentDate_idx" ON "premium_payment_transactions"("customerId", "paymentDate");
CREATE INDEX "premium_payment_transactions_recordedByUserId_createdAt_idx" ON "premium_payment_transactions"("recordedByUserId", "createdAt");

CREATE TABLE "premium_payment_allocations" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "premium_payment_allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "premium_payment_allocations_amount_check" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "premium_payment_allocations_paymentId_chargeId_key" ON "premium_payment_allocations"("paymentId", "chargeId");
CREATE INDEX "premium_payment_allocations_chargeId_idx" ON "premium_payment_allocations"("chargeId");
CREATE INDEX "premium_payment_allocations_invoiceId_idx" ON "premium_payment_allocations"("invoiceId");

ALTER TABLE "premium_invoices" ADD CONSTRAINT "premium_invoices_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_delivery_charges" ADD CONSTRAINT "premium_delivery_charges_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_delivery_charges" ADD CONSTRAINT "premium_delivery_charges_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_delivery_charges" ADD CONSTRAINT "premium_delivery_charges_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "premium_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "premium_payment_transactions" ADD CONSTRAINT "premium_payment_transactions_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_payment_transactions" ADD CONSTRAINT "premium_payment_transactions_recordedByUserId_fkey"
  FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_payment_allocations" ADD CONSTRAINT "premium_payment_allocations_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "premium_payment_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_payment_allocations" ADD CONSTRAINT "premium_payment_allocations_chargeId_fkey"
  FOREIGN KEY ("chargeId") REFERENCES "premium_delivery_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "premium_payment_allocations" ADD CONSTRAINT "premium_payment_allocations_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "premium_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve already completed premium deliveries and payments in the new ledger.
INSERT INTO "premium_delivery_charges" (
  "id", "customerId", "orderId", "deliveredAt", "tankerCount", "quantityLiters",
  "unitPrice", "totalAmount", "dueAt", "createdAt"
)
SELECT
  'legacy-charge-' || o."id", o."customerId", o."id", o."deliveredAt", 1, c."liters",
  o."tankerPriceSnapshot", o."totalAmount",
  COALESCE(o."paymentDueAt", o."deliveredAt" + (o."premiumPaymentTermDaysSnapshot" * INTERVAL '1 day')),
  o."deliveredAt"
FROM "orders" o
JOIN "tankers" t ON t."id" = o."tankerId"
JOIN "tanker_capacities" c ON c."id" = t."capacityId"
WHERE o."status" = 'COMPLETED'
  AND o."premiumPaymentTermDaysSnapshot" IS NOT NULL
  AND o."deliveredAt" IS NOT NULL
ON CONFLICT ("orderId") DO NOTHING;

INSERT INTO "premium_payment_transactions" (
  "id", "customerId", "amount", "paymentDate", "method", "referenceId", "notes", "recordedByUserId", "createdAt"
)
SELECT
  'legacy-payment-' || p."id", o."customerId", LEAST(p."amount", o."totalAmount"),
  COALESCE(p."paidAt", o."deliveredAt"),
  CASE WHEN p."method" = 'ONLINE' THEN 'BANK_TRANSFER'::"PremiumPaymentMethod" ELSE 'CASH'::"PremiumPaymentMethod" END,
  p."transactionId", 'Imported from the existing order payment record.', p."confirmedBy", COALESCE(p."paidAt", p."createdAt")
FROM "payments" p
JOIN "orders" o ON o."id" = p."orderId"
JOIN "premium_delivery_charges" charge ON charge."orderId" = o."id"
WHERE p."status" = 'COMPLETED' AND p."amount" > 0
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "premium_payment_allocations" ("id", "paymentId", "chargeId", "invoiceId", "amount")
SELECT
  'legacy-allocation-' || p."id", 'legacy-payment-' || p."id", charge."id", NULL,
  LEAST(p."amount", o."totalAmount")
FROM "payments" p
JOIN "orders" o ON o."id" = p."orderId"
JOIN "premium_delivery_charges" charge ON charge."orderId" = o."id"
WHERE p."status" = 'COMPLETED' AND p."amount" > 0
ON CONFLICT ("paymentId", "chargeId") DO NOTHING;
