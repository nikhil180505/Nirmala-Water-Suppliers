-- Admin controlled tariff per capacity and water type. Existing tanker
-- prices and bookings are intentionally left unchanged; new bookings only
-- use active rules and snapshot the selected rule basis.
CREATE TABLE "tanker_pricing_rules" (
    "id" TEXT NOT NULL,
    "capacityId" TEXT NOT NULL,
    "waterTypeId" TEXT NOT NULL,
    "tankerPrice" DECIMAL(10,2) NOT NULL,
    "deliveryCharge" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tanker_pricing_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tanker_pricing_rule_history" (
    "id" TEXT NOT NULL,
    "pricingRuleId" TEXT NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "tankerPrice" DECIMAL(10,2) NOT NULL,
    "deliveryCharge" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tanker_pricing_rule_history_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tanker_pricing_rules_capacityId_waterTypeId_key"
    ON "tanker_pricing_rules"("capacityId", "waterTypeId");
CREATE INDEX "tanker_pricing_rules_isActive_idx" ON "tanker_pricing_rules"("isActive");
CREATE INDEX "tanker_pricing_rule_history_pricingRuleId_createdAt_idx"
    ON "tanker_pricing_rule_history"("pricingRuleId", "createdAt");

ALTER TABLE "tanker_pricing_rules"
    ADD CONSTRAINT "tanker_pricing_rules_capacityId_fkey"
    FOREIGN KEY ("capacityId") REFERENCES "tanker_capacities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_pricing_rules"
    ADD CONSTRAINT "tanker_pricing_rules_waterTypeId_fkey"
    FOREIGN KEY ("waterTypeId") REFERENCES "water_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_pricing_rule_history"
    ADD CONSTRAINT "tanker_pricing_rule_history_pricingRuleId_fkey"
    FOREIGN KEY ("pricingRuleId") REFERENCES "tanker_pricing_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_pricing_rule_history"
    ADD CONSTRAINT "tanker_pricing_rule_history_changedByUserId_fkey"
    FOREIGN KEY ("changedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders"
    ADD COLUMN "pricingRuleIdSnapshot" TEXT,
    ADD COLUMN "pricingCapacityLabelSnapshot" TEXT,
    ADD COLUMN "pricingWaterTypeNameSnapshot" TEXT;

ALTER TABLE "tanker_requests"
    ADD COLUMN "tankerPriceSnapshot" DECIMAL(10,2),
    ADD COLUMN "deliveryChargeSnapshot" DECIMAL(10,2),
    ADD COLUMN "pricingRuleIdSnapshot" TEXT,
    ADD COLUMN "pricingCapacityLabelSnapshot" TEXT,
    ADD COLUMN "pricingWaterTypeNameSnapshot" TEXT;

-- Supports the completed/paid date-range aggregates used by revenue views.
CREATE INDEX "payments_status_paidAt_idx" ON "payments"("status", "paidAt");
