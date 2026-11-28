import { execSync } from "child_process";
import { readFileSync } from "fs";
import path from "path";
import crypto from "crypto";

describe("One active tanker per supplier with retired fleet history", () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const userId = `integ-supp-${runId}`;
  const adminId = `integ-admin-${runId}`;
  const supplierId = `integ-prof-${runId}`;
  const retiredTankerId = `integ-ret-${runId}`;
  const activeTankerId = `integ-act-${runId}`;
  const duplicateTankerId = `integ-dup-${runId}`;
  let capacityId: string;
  let waterTypeId: string;

  const psql = (sql: string) => execSync(
    "docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -At -v ON_ERROR_STOP=1",
    { input: sql, encoding: "utf8" },
  );

  beforeAll(() => {
    // Keep the isolated integration database aligned with the forward migration.
    psql(`ALTER TYPE "TankerStatus" ADD VALUE IF NOT EXISTS 'RETIRED';`);
    psql(`ALTER TYPE "TankerApprovalAction" ADD VALUE IF NOT EXISTS 'RETIRED';`);
    psql(`
      DROP INDEX IF EXISTS "tankers_supplierId_key";
      CREATE INDEX IF NOT EXISTS "tankers_supplierId_idx" ON "tankers"("supplierId");
      CREATE UNIQUE INDEX IF NOT EXISTS "tankers_supplierId_active_key"
        ON "tankers"("supplierId") WHERE "status" <> 'RETIRED';
    `);

    const refs = psql(`
      SELECT (SELECT id FROM tanker_capacities LIMIT 1), (SELECT id FROM water_types LIMIT 1);
    `).trim().split("|").map((part) => part.trim());
    capacityId = refs[0];
    waterTypeId = refs[1];

    psql(`
      INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt")
      VALUES ('${userId}', '+9199999${runId.slice(0, 5)}', 'supplier_${runId}@test.local', 'hash', 'SUPPLIER', 'ACTIVE', NOW(), NOW());
      INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt")
      VALUES ('${adminId}', '+9188888${runId.slice(0, 5)}', 'admin_${runId}@test.local', 'hash', 'ADMIN', 'ACTIVE', NOW(), NOW());
      INSERT INTO supplier_profiles ("id", "userId", "businessName", "verificationStatus", "isAvailable", "createdAt", "updatedAt")
      VALUES ('${supplierId}', '${userId}', 'Integration Supplier ${runId}', 'APPROVED', true, NOW(), NOW());
    `);
  });

  afterAll(() => {
    psql(`
      DELETE FROM tankers WHERE "supplierId" = '${supplierId}';
      DELETE FROM supplier_profiles WHERE id = '${supplierId}';
      DELETE FROM users WHERE id = '${adminId}';
      DELETE FROM users WHERE id = '${userId}';
    `);
  });

  it("allows a replacement after retirement and blocks a second non-retired tanker", () => {
    psql(`
      INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "createdAt", "updatedAt")
      VALUES ('${retiredTankerId}', '${supplierId}', 'RET-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'RETIRED', NOW(), NOW());
      INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "createdAt", "updatedAt")
      VALUES ('${activeTankerId}', '${supplierId}', 'ACT-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'ACTIVE', NOW(), NOW());
    `);

    let errorOutput = "";
    try {
      psql(`
        INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "createdAt", "updatedAt")
        VALUES ('${duplicateTankerId}', '${supplierId}', 'DUP-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'ACTIVE', NOW(), NOW());
      `);
    } catch (error: any) {
      errorOutput = error.stdout?.toString() || error.stderr?.toString() || error.message;
    }

    expect(errorOutput).toContain("tankers_supplierId_active_key");
    expect(errorOutput).toContain("duplicate key value violates unique constraint");
    psql(`DELETE FROM tankers WHERE "supplierId" = '${supplierId}';`);
  });

  it("retires only duplicate extras and appends protected history in the migration", () => {
    const migration = readFileSync(
      path.resolve(__dirname, "../../prisma/migrations/20261020130000_retire_duplicate_tankers/migration.sql"),
      "utf8",
    );
    const output = psql(`
      BEGIN;
      DROP INDEX IF EXISTS "tankers_supplierId_active_key";
      INSERT INTO tankers ("id", "supplierId", "registrationNumber", "capacityId", "waterTypeId", "price", "status", "createdAt", "updatedAt")
      VALUES
        ('${runId}-old', '${supplierId}', 'OLD-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'ACTIVE', NOW() - INTERVAL '3 days', NOW()),
        ('${runId}-mid', '${supplierId}', 'MID-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'ACTIVE', NOW() - INTERVAL '2 days', NOW()),
        ('${runId}-new', '${supplierId}', 'NEW-${runId}', '${capacityId}', '${waterTypeId}', 1000, 'ACTIVE', NOW() - INTERVAL '1 day', NOW());
      ${migration}
      SELECT string_agg(status::text, ',' ORDER BY "createdAt") FROM tankers WHERE "supplierId" = '${supplierId}';
      SELECT COUNT(*) FROM tanker_approval_history WHERE "tankerId" IN ('${runId}-mid', '${runId}-new');
      ROLLBACK;
    `);
    expect(output).toContain("ACTIVE,RETIRED,RETIRED");
    expect(output).toContain("\n2\n");
    expect(output).toContain("ROLLBACK");
  });
});
