"use strict";

const { spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "../..");
const migration = readFileSync(
  path.join(repoRoot, "backend", "prisma", "migrations", "20261015120000_tanker_approval_history", "migration.sql"),
  "utf8",
);
const schema = `approval_enum_${randomUUID().replaceAll("-", "")}`;

const sql = `
CREATE SCHEMA "${schema}";
SET search_path TO "${schema}";

CREATE TYPE "TankerStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'INACTIVE', 'REJECTED');
CREATE TABLE "users" ("id" TEXT PRIMARY KEY);
CREATE TABLE "tankers" ("id" TEXT PRIMARY KEY);

-- Simulate an interrupted earlier attempt that left only the enum behind.
CREATE TYPE "TankerApprovalAction" AS ENUM ('APPROVED', 'REJECTED');

${migration}

DO $$
DECLARE
  labels TEXT[];
BEGIN
  SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder)
    INTO labels
    FROM pg_enum AS e
    JOIN pg_type AS t ON t.oid = e.enumtypid
    JOIN pg_namespace AS n ON n.oid = t.typnamespace
   WHERE n.nspname = current_schema()
     AND t.typname = 'TankerApprovalAction';

  IF labels IS DISTINCT FROM ARRAY['APPROVED', 'REJECTED']::TEXT[] THEN
    RAISE EXCEPTION 'Approval action enum labels are incorrect';
  END IF;
  IF to_regclass('tanker_approval_history') IS NULL THEN
    RAISE EXCEPTION 'Approval history table was not created';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgname = 'tanker_approval_history_append_only'
       AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Append-only trigger was not created';
  END IF;
END;
$$;
`;

const result = spawnSync("docker", [
  "compose", "-p", "nws-queue-test", "-f", "docker-compose.queue-test.yml",
  "exec", "-T", "postgres", "psql", "-X", "-v", "ON_ERROR_STOP=1",
  "-U", "nws_test", "-d", "nws_queue_test",
], {
  cwd: repoRoot,
  input: sql,
  encoding: "utf8",
  maxBuffer: 4 * 1024 * 1024,
  windowsHide: true,
});

if (result.error || result.status !== 0) {
  process.stderr.write("Approval-history migration enum-recovery test failed.\n");
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.status || 1);
}

process.stdout.write("PASS: approval-history migration reuses an exact partial enum and creates its audit table/trigger.\n");
