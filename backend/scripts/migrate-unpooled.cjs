// Production migration runner. It targets the same database as the running
// app, never the Marketplace rollback database. This is invoked only in a
// Vercel production build, where the protected NWS URL is available. Never log
// either URL.
if (process.env.VERCEL_ENV !== "production") {
  console.log("Skipping production migrations outside a Vercel production build.");
  process.exit(0);
}

let migrationUrl = process.env.NWS_PRODUCTION_DATABASE_URL_UNPOOLED;
if (!migrationUrl && process.env.NWS_PRODUCTION_DATABASE_URL) {
  try {
    const appUrl = new URL(process.env.NWS_PRODUCTION_DATABASE_URL);
    // Neon pooled hosts use `-pooler.`; derive the direct host while retaining
    // the protected credentials and database name from the app's own URL.
    appUrl.hostname = appUrl.hostname.replace("-pooler.", ".");
    appUrl.searchParams.delete("pgbouncer");
    migrationUrl = appUrl.toString();
  } catch {
    console.error("Rejected: NWS production database URL is invalid.");
    process.exit(2);
  }
}
if (!migrationUrl) {
  console.error("NWS_PRODUCTION_DATABASE_URL_UNPOOLED or NWS_PRODUCTION_DATABASE_URL is required.");
  process.exit(2);
}

let target;
try {
  target = new URL(migrationUrl);
} catch {
  console.error("Rejected: production migration URL is invalid.");
  process.exit(2);
}

const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ""));
if (databaseName !== "nws_prod_20261019") {
  console.error("Rejected: production migrations must target the verified NWS database nws_prod_20261019.");
  process.exit(2);
}
if (target.hostname.includes("-pooler.")) {
  console.error("Rejected: Prisma migrations require the direct, unpooled Neon endpoint.");
  process.exit(2);
}

process.env.DATABASE_URL = target.toString();
const { spawnSync } = require("node:child_process");
const prismaCli = require.resolve("prisma/build/index.js");
const migrationName = "20261020130000_retire_duplicate_tankers";

async function deployMigrations() {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: target.toString() } } });
  try {
    const [failed] = await prisma.$queryRawUnsafe(`
      SELECT COUNT(*)::int AS count
      FROM "_prisma_migrations"
      WHERE migration_name = '${migrationName}'
        AND finished_at IS NULL AND rolled_back_at IS NULL
    `);
    if (failed.count > 0) {
      const [schemaState] = await prisma.$queryRawUnsafe(`
        SELECT
          EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'TankerStatus' AND e.enumlabel = 'RETIRED') AS has_retired_status,
          EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'TankerApprovalAction' AND e.enumlabel = 'RETIRED') AS has_retired_action,
          to_regclass('public."tankers_supplierId_active_key"')::text AS retirement_index,
          (SELECT tgenabled::text FROM pg_trigger WHERE tgname = 'tanker_approval_history_append_only') AS history_trigger
      `);
      if (schemaState.has_retired_status || schemaState.has_retired_action || schemaState.retirement_index || schemaState.history_trigger !== "O") {
        throw new Error("Failed migration recovery guard rejected the database schema state.");
      }
      console.log("Recovering the failed retirement migration; preflight confirmed no retirement changes were applied.");
      const recovery = spawnSync(process.execPath, [prismaCli, "migrate", "resolve", "--rolled-back", migrationName], {
        stdio: "inherit",
        env: process.env,
      });
      if (recovery.status !== 0) process.exit(recovery.status ?? 1);
    }
  } finally {
    await prisma.$disconnect();
  }

  const result = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);

  const verifiedPrisma = new PrismaClient({ datasources: { db: { url: target.toString() } } });
  try {
    const [tankers] = await verifiedPrisma.$queryRawUnsafe(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'RETIRED')::int AS retired,
        COUNT(*) FILTER (WHERE status <> 'RETIRED')::int AS retained
      FROM "tankers"
    `);
    const [history] = await verifiedPrisma.$queryRawUnsafe(`
      SELECT COUNT(*)::int AS retirement_events
      FROM "tanker_approval_history" WHERE action = 'RETIRED'
    `);
    const [uniqueness] = await verifiedPrisma.$queryRawUnsafe(`
      SELECT COUNT(*)::int AS duplicate_active_supplier_groups
      FROM (
        SELECT "supplierId" FROM "tankers" WHERE status <> 'RETIRED'
        GROUP BY "supplierId" HAVING COUNT(*) > 1
      ) duplicate_groups
    `);
    const [trigger] = await verifiedPrisma.$queryRawUnsafe(`
      SELECT tgenabled::text AS enabled FROM pg_trigger WHERE tgname = 'tanker_approval_history_append_only'
    `);
    console.log("Production migration verification:", JSON.stringify({ tankers, history, uniqueness, approvalHistoryTrigger: trigger?.enabled ?? "missing" }));
  } finally {
    await verifiedPrisma.$disconnect();
  }
}

deployMigrations().catch((error) => {
  console.error(error instanceof Error ? error.message : "Production migration preflight failed.");
  process.exit(1);
});
