ALTER TABLE "customer_profiles"
  ADD COLUMN "premiumPaymentTermDays" INTEGER;

ALTER TABLE "tanker_requests"
  ADD COLUMN "premiumPaymentTermDaysSnapshot" INTEGER;

ALTER TABLE "orders"
  ADD COLUMN "premiumPaymentTermDaysSnapshot" INTEGER,
  ADD COLUMN "paymentDueAt" TIMESTAMP(3);
