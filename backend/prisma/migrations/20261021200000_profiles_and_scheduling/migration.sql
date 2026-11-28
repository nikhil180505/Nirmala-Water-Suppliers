-- Add avatar fields to users
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatarPublicId" TEXT;

-- Create ScheduleFrequency enum
DO $$ BEGIN
  CREATE TYPE "ScheduleFrequency" AS ENUM ('ONE_TIME', 'DAILY', 'EVERY_TWO_DAYS', 'WEEKLY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create ScheduleStatus enum
DO $$ BEGIN
  CREATE TYPE "ScheduleStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CANCELLED', 'COMPLETED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create delivery_schedules table
CREATE TABLE IF NOT EXISTS "delivery_schedules" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "addressId" TEXT NOT NULL,
  "capacityId" TEXT NOT NULL,
  "waterTypeId" TEXT NOT NULL,
  "frequency" "ScheduleFrequency" NOT NULL,
  "status" "ScheduleStatus" NOT NULL DEFAULT 'ACTIVE',
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3),
  "deliveryTime" TEXT NOT NULL DEFAULT '09:00',
  "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "lastRunAt" TIMESTAMP(3),
  "customerNote" VARCHAR(1000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "delivery_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_schedules_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "delivery_schedules_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "delivery_schedules_capacityId_fkey" FOREIGN KEY ("capacityId") REFERENCES "tanker_capacities"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "delivery_schedules_waterTypeId_fkey" FOREIGN KEY ("waterTypeId") REFERENCES "water_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "delivery_schedules_status_nextRunAt_idx" ON "delivery_schedules"("status", "nextRunAt");
CREATE INDEX IF NOT EXISTS "delivery_schedules_customerId_idx" ON "delivery_schedules"("customerId");

-- Create scheduled_occurrences table
CREATE TABLE IF NOT EXISTS "scheduled_occurrences" (
  "id" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "requestId" TEXT,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "scheduled_occurrences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "scheduled_occurrences_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "delivery_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "scheduled_occurrences_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "tanker_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "scheduled_occurrences_requestId_key" ON "scheduled_occurrences"("requestId");
CREATE UNIQUE INDEX IF NOT EXISTS "scheduled_occurrences_idempotencyKey_key" ON "scheduled_occurrences"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "scheduled_occurrences_scheduleId_idx" ON "scheduled_occurrences"("scheduleId");
