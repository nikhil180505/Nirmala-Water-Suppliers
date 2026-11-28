"use strict";

const { spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "../..");
const migrationRoot = path.join(repoRoot, "backend", "prisma", "migrations");
const compatibilityMigration = readFileSync(
  path.join(migrationRoot, "20261015085000_destination_snapshot_legacy_write_compat", "migration.sql"),
  "utf8",
);
const destinationMigration = readFileSync(
  path.join(migrationRoot, "20261015090000_delivery_destination_snapshots", "migration.sql"),
  "utf8",
);

const schema = `destination_compat_${randomUUID().replaceAll("-", "")}`;
const sql = `
BEGIN;
CREATE SCHEMA "${schema}";
SET LOCAL search_path TO "${schema}";

-- Minimal pre-migration tables: these contain only columns known to the old API.
CREATE TABLE "addresses" (
  "id" TEXT PRIMARY KEY,
  "customerId" TEXT NOT NULL,
  "formattedAddress" TEXT NOT NULL,
  "landmark" TEXT,
  "latitude" NUMERIC(9,6) NOT NULL,
  "longitude" NUMERIC(9,6) NOT NULL
);
CREATE TABLE "orders" (
  "id" TEXT PRIMARY KEY,
  "addressId" TEXT NOT NULL REFERENCES "addresses"("id")
);
CREATE TABLE "tanker_requests" (
  "id" TEXT PRIMARY KEY,
  "addressId" TEXT NOT NULL REFERENCES "addresses"("id")
);

INSERT INTO "addresses" ("id", "customerId", "formattedAddress", "landmark", "latitude", "longitude")
VALUES ('address-1', 'customer-1', 'Confirmed destination', 'North gate', 22.719568, 75.857727);

-- Existing rows are backfilled by the destination migration.
INSERT INTO "orders" ("id", "addressId") VALUES ('preexisting-order', 'address-1');
INSERT INTO "tanker_requests" ("id", "addressId") VALUES ('preexisting-request', 'address-1');

-- Apply the compatibility phase before adding snapshot columns.
${compatibilityMigration}

-- Old API write shape during the transition: addressId only.
INSERT INTO "orders" ("id", "addressId") VALUES ('legacy-order-before', 'address-1');
INSERT INTO "tanker_requests" ("id", "addressId") VALUES ('legacy-request-before', 'address-1');

-- Apply the existing destination schema/backfill migration.
${destinationMigration}

-- Old API write shape after the required columns exist must be filled by trigger.
INSERT INTO "orders" ("id", "addressId") VALUES ('legacy-order-after', 'address-1');
INSERT INTO "tanker_requests" ("id", "addressId") VALUES ('legacy-request-after', 'address-1');

-- New API supplied destinations must never be overwritten by the trigger.
INSERT INTO "orders" (
  "id", "addressId", "deliveryAddressSnapshot", "deliveryLatitudeSnapshot", "deliveryLongitudeSnapshot"
) VALUES ('explicit-order', 'address-1', 'Customer pin destination', 23.022505, 72.571362);
INSERT INTO "tanker_requests" (
  "id", "addressId", "deliveryAddressSnapshot", "deliveryLatitudeSnapshot", "deliveryLongitudeSnapshot"
) VALUES ('explicit-request', 'address-1', 'Customer pin destination', 23.022505, 72.571362);

DO $$
DECLARE
  row_record RECORD;
BEGIN
  FOR row_record IN
    SELECT "deliveryAddressSnapshot" AS address, "deliveryLatitudeSnapshot" AS latitude, "deliveryLongitudeSnapshot" AS longitude
      FROM "orders" WHERE "id" IN ('preexisting-order', 'legacy-order-before', 'legacy-order-after')
    UNION ALL
    SELECT "deliveryAddressSnapshot", "deliveryLatitudeSnapshot", "deliveryLongitudeSnapshot"
      FROM "tanker_requests" WHERE "id" IN ('preexisting-request', 'legacy-request-before', 'legacy-request-after')
  LOOP
    IF row_record.address IS DISTINCT FROM 'Confirmed destination'
       OR row_record.latitude IS DISTINCT FROM 22.719568::NUMERIC
       OR row_record.longitude IS DISTINCT FROM 75.857727::NUMERIC THEN
      RAISE EXCEPTION 'Legacy destination snapshot was not preserved from its address';
    END IF;
  END LOOP;

  IF (SELECT COUNT(*) FROM "orders" WHERE "id" IN ('preexisting-order', 'legacy-order-before', 'legacy-order-after')) <> 3
     OR (SELECT COUNT(*) FROM "tanker_requests" WHERE "id" IN ('preexisting-request', 'legacy-request-before', 'legacy-request-after')) <> 3 THEN
    RAISE EXCEPTION 'Expected all legacy write fixtures to exist';
  END IF;

  IF (SELECT "deliveryAddressSnapshot" FROM "orders" WHERE "id" = 'explicit-order') <> 'Customer pin destination'
     OR (SELECT "deliveryLatitudeSnapshot" FROM "orders" WHERE "id" = 'explicit-order') <> 23.022505
     OR (SELECT "deliveryLongitudeSnapshot" FROM "orders" WHERE "id" = 'explicit-order') <> 72.571362
     OR (SELECT "deliveryAddressSnapshot" FROM "tanker_requests" WHERE "id" = 'explicit-request') <> 'Customer pin destination'
     OR (SELECT "deliveryLatitudeSnapshot" FROM "tanker_requests" WHERE "id" = 'explicit-request') <> 23.022505
     OR (SELECT "deliveryLongitudeSnapshot" FROM "tanker_requests" WHERE "id" = 'explicit-request') <> 72.571362 THEN
    RAISE EXCEPTION 'Explicit customer destination snapshots were overwritten';
  END IF;
END;
$$;

ROLLBACK;
`;

const compose = [
  "compose",
  "-p", "nws-queue-test",
  "-f", "docker-compose.queue-test.yml",
];

function runDocker(args, input) {
  return spawnSync("docker", [...compose, ...args], {
    cwd: repoRoot,
    input,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
}

const up = runDocker(["up", "-d", "postgres"]);
if (up.error || up.status !== 0) {
  process.stderr.write("Could not start the isolated nws-queue-test PostgreSQL service.\n");
  if (up.stderr) process.stderr.write(up.stderr);
  process.exit(up.status || 1);
}

const result = runDocker([
  "exec", "-T", "postgres", "psql", "-X", "-v", "ON_ERROR_STOP=1",
  "-U", "nws_test", "-d", "nws_queue_test",
], sql);

if (result.error || result.status !== 0) {
  process.stderr.write("Destination snapshot compatibility regression failed.\n");
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.status || 1);
}

process.stdout.write("PASS: legacy Order/TankerRequest writes survive the snapshot migration and preserve explicit destinations.\n");
