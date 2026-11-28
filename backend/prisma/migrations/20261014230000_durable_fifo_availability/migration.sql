ALTER TABLE "supplier_profiles"
  ADD COLUMN "isAvailable" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "notifications"
  ADD COLUMN "dedupeKey" TEXT;

ALTER TABLE "tanker_requests"
  ADD COLUMN "lastNotifiedEtaMinutes" INTEGER,
  ADD COLUMN "lastNotifiedAvailabilityReason" TEXT;

CREATE UNIQUE INDEX "notifications_dedupeKey_key"
  ON "notifications"("dedupeKey");

CREATE INDEX "tanker_requests_status_createdAt_id_idx"
  ON "tanker_requests"("status", "createdAt", "id");

CREATE TABLE "queue_dispatch_cursors" (
  "id" TEXT NOT NULL,
  "afterCreatedAt" TIMESTAMP(3),
  "afterRequestId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "queue_dispatch_cursors_pkey" PRIMARY KEY ("id")
);

INSERT INTO "queue_dispatch_cursors" ("id", "updatedAt") VALUES ('global', CURRENT_TIMESTAMP);
