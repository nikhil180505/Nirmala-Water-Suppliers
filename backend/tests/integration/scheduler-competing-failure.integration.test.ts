import { execSync } from "child_process";
import crypto from "crypto";

describe("Scheduler Competing State Change Atomic Race Verification (Isolated PostgreSQL)", () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const testScheduleId = `integ-sched-${runId}`;
  const testOccDispatchedId = `integ-occ-disp-${runId}`;
  const testOccSkippedId = `integ-occ-skip-${runId}`;
  const testOccFailedId = `integ-occ-fail-${runId}`;

  const keyDispatched = `sched_${testScheduleId}_disp`;
  const keySkipped = `sched_${testScheduleId}_skip`;
  const keyFailed = `sched_${testScheduleId}_fail`;
  const keyNonExistent = `sched_${testScheduleId}_nonexistent`;

  let customerId: string;
  let addressId: string;
  let capacityId: string;
  let waterTypeId: string;

  beforeAll(() => {
    // 1. Fetch valid foreign key references from isolated PostgreSQL
    const refsOutput = execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t`,
      {
        input: `
          SELECT 
            (SELECT id FROM customer_profiles LIMIT 1),
            (SELECT id FROM addresses LIMIT 1),
            (SELECT id FROM tanker_capacities LIMIT 1),
            (SELECT id FROM water_types LIMIT 1);
        `,
        encoding: "utf8",
      }
    ).trim();

    const parts = refsOutput.split("|").map((p) => p.trim());
    customerId = parts[0];
    addressId = parts[1];
    capacityId = parts[2];
    waterTypeId = parts[3];

    // 2. Insert test delivery schedule in PostgreSQL
    execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      {
        input: `
          INSERT INTO delivery_schedules ("id", "customerId", "addressId", "capacityId", "waterTypeId", "frequency", "deliveryTime", "startDate", "nextRunAt", "status", "createdAt", "updatedAt")
          VALUES ('${testScheduleId}', '${customerId}', '${addressId}', '${capacityId}', '${waterTypeId}', 'DAILY', '10:00', NOW(), NOW(), 'ACTIVE', NOW(), NOW());
        `,
        encoding: "utf8",
      }
    );
  });

  afterAll(() => {
    // Provably clean up all test entities created by this test
    execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      {
        input: `
          DELETE FROM scheduled_occurrences WHERE "scheduleId" = '${testScheduleId}';
          DELETE FROM delivery_schedules WHERE id = '${testScheduleId}';
        `,
        encoding: "utf8",
      }
    );
  });

  function executeAtomicFailureUpsert(scheduleId: string, idempotencyKey: string, failureReason: string) {
    const occId = crypto.randomUUID();
    const sql = `
      INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
      VALUES ('${occId}', '${scheduleId}', NOW(), 'FAILED', '${idempotencyKey}', '${failureReason}', NOW())
      ON CONFLICT ("idempotencyKey")
      DO UPDATE SET
        "status" = 'FAILED',
        "failureReason" = EXCLUDED."failureReason"
      WHERE scheduled_occurrences.status NOT IN ('DISPATCHED', 'SKIPPED');
    `;
    return execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      { input: sql, encoding: "utf8" }
    );
  }

  function queryOccurrence(idempotencyKey: string) {
    const out = execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t`,
      {
        input: `SELECT status, "failureReason" FROM scheduled_occurrences WHERE "idempotencyKey" = '${idempotencyKey}';`,
        encoding: "utf8",
      }
    ).trim();
    if (!out) return null;
    const [status, failureReason] = out.split("|").map((s) => s.trim());
    return { status, failureReason: failureReason || null };
  }

  it("atomic failure upsert CANNOT overwrite an occurrence that is already DISPATCHED", () => {
    // Worker A already dispatched this occurrence
    execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      {
        input: `
          INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
          VALUES ('${testOccDispatchedId}', '${testScheduleId}', NOW(), 'DISPATCHED', '${keyDispatched}', NULL, NOW());
        `,
        encoding: "utf8",
      }
    );

    // Competing Worker B fails and executes atomic failure upsert
    executeAtomicFailureUpsert(testScheduleId, keyDispatched, "Transient network timeout on competing worker");

    // Must remain DISPATCHED and failureReason must NOT be overwritten
    const occ = queryOccurrence(keyDispatched);
    expect(occ).not.toBeNull();
    expect(occ!.status).toBe("DISPATCHED");
    expect(occ!.failureReason).toBeNull();
  });

  it("atomic failure upsert CANNOT overwrite an occurrence that was SKIPPED by customer", () => {
    // Customer skipped this occurrence
    execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      {
        input: `
          INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
          VALUES ('${testOccSkippedId}', '${testScheduleId}', NOW(), 'SKIPPED', '${keySkipped}', NULL, NOW());
        `,
        encoding: "utf8",
      }
    );

    // Competing worker tries to record failure
    executeAtomicFailureUpsert(testScheduleId, keySkipped, "Lock timeout");

    const occ = queryOccurrence(keySkipped);
    expect(occ).not.toBeNull();
    expect(occ!.status).toBe("SKIPPED");
    expect(occ!.failureReason).toBeNull();
  });

  it("atomic failure upsert updates failureReason when occurrence is already FAILED (eligible for retry)", () => {
    // Previously recorded failure
    execSync(
      `docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`,
      {
        input: `
          INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
          VALUES ('${testOccFailedId}', '${testScheduleId}', NOW(), 'FAILED', '${keyFailed}', 'Initial pricing failure', NOW());
        `,
        encoding: "utf8",
      }
    );

    // Subsequent worker retry also fails with updated message
    executeAtomicFailureUpsert(testScheduleId, keyFailed, "Subsequent quote expired error");

    const occ = queryOccurrence(keyFailed);
    expect(occ).not.toBeNull();
    expect(occ!.status).toBe("FAILED");
    expect(occ!.failureReason).toBe("Subsequent quote expired error");
  });

  it("atomic failure upsert creates new row with status FAILED when occurrence does not yet exist", () => {
    executeAtomicFailureUpsert(testScheduleId, keyNonExistent, "Failed before occurrence creation");

    const occ = queryOccurrence(keyNonExistent);
    expect(occ).not.toBeNull();
    expect(occ!.status).toBe("FAILED");
    expect(occ!.failureReason).toBe("Failed before occurrence creation");
  });
});
