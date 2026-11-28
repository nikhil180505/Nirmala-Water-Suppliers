# Operations and rollback

## Routine operation

- Check `/api/health`, service logs, database availability, connection-pool saturation, error/latency metrics, and provider status.
- Back up PostgreSQL automatically and encrypt backup storage. Schedule restore drills.
- Apply only reviewed additive migrations with `prisma migrate deploy` after backup/snapshot. Never run `prisma migrate reset` or `docker compose down -v` against valuable data.
- Keep application versions immutable and retain the previous known-good image/release.

## Rollback

1. Stop rollout and capture logs/metrics; disable only the failing release if needed.
2. Redeploy the previous application image. Prefer backward-compatible additive migrations so code rollback remains safe.
3. Do not reverse a migration by dropping columns/tables during incident response. If data repair is required, restore a snapshot to an isolated DB, validate it, and follow a reviewed recovery plan.
4. Verify health, login, read-only orders, and payment state after rollback; notify affected users through the configured channel.
5. Record incident timeline, root cause, data impact, and follow-up actions.

Local standalone Compose uses its own named volume. `docker compose stop` and `down` preserve it; `down -v` deletes it and is intentionally excluded from normal operations.

## NWS production release operator checklist

### Evidence already available

- All 10 migrations applied successfully and `prisma migrate status` reported up to date on a clean local disposable PostgreSQL database. The focused legacy acceptance regression and destination compatibility test passed locally.
- The prior production migration-status check reported the four release migrations pending. A prior destination preflight returned no rows (`[]`); it did not check active requests missing price snapshots or approval-history partial artifacts.
- Vercel refused the prior production environment pull. No production backup/restore evidence, current artifact inspection, lock/traffic assessment, or tariff schedule has been verified here. Do not retry that environment-pull route from this workspace.

### Read-only production preflight - required before migration

Use only an already-authorized secure runner with access to the configured unpooled production database. Do not print or copy connection details.

- **Migration status:** obtain and run an approved read-only `prisma migrate status` command through that runner. The repository's `prisma:deploy:unpooled` script is a write operation and is not a status check.
- **Partial migration artifacts:** obtain/approve read-only SQL to inspect expected objects and migration history for all release migrations, including the destination compatibility trigger, destination snapshot columns, and approval-history enum, table, function, and trigger. The repository does not provide a checked-in production artifact diagnostic.
- **Active requests missing pricing snapshots:** obtain/approve read-only SQL that checks active tanker requests for each required price snapshot field. The repository does not provide a checked-in diagnostic for this condition. Do not return customer-identifying data; report counts and affected status categories only.
- **Backup/restore:** verify a current backup's completion time and coverage, then verify evidence of a successful restore/validation in an isolated database. The policy above requires backups and restore drills; it is not evidence that either occurred.
- **Locks/traffic:** obtain/approve read-only checks of active transactions and locks, plus current traffic/connection-pool health. No production lock query or timeout policy is supplied by this repository. Define the low-traffic execution window, monitoring owner, and abort thresholds before proceeding; if these cannot be established, do not migrate.

The commands/SQL missing above must be supplied or approved by the authorized database operator. Do not substitute unreviewed SQL or a new secret-access mechanism.

### One-tanker-per-supplier migration status

The live application database is intended to be Neon database `nws_prod_20261019`; confirm the runtime `NWS_PRODUCTION_DATABASE_URL` target in provider controls before any migration. A read-only audit on 2026-10-23 found the one-tanker migration already applied and no duplicate supplier groups in that database. The separate Marketplace database `neondb` has a duplicate group and is not the application migration target.

Before a future migration, create a current branch backup and rehearse the exact pending migrations on a clone of the verified target. The production migration runner requires a direct unpooled URL and rejects the wrong database name or a pooled endpoint. Provide the URL through a protected local process; never put it in source control, chat, or CLI arguments.
### Migration and deployment sequence

After every preflight gate passes and the backup/restore and execution window are confirmed:

1. From `backend`, use the documented migration command in the authorized Vercel environment:

   ```powershell
   npm run prisma:deploy:unpooled
   ```

   It requires `NWS_PRODUCTION_DATABASE_URL_UNPOOLED` (preferred) or a matching `DATABASE_URL_UNPOOLED`, validates the database name and rejects pooled endpoints, then runs `prisma migrate deploy`. Supply the value through a protected local process; never put the URL in source control, chat, or CLI arguments.
2. Verify migration history/status through the authorized read-only runner before deploying application code.
3. Deploy the backend, then the frontend, retaining the previous known-good application release. The destination legacy-write compatibility migration precedes the destination snapshot migration; then apply customer notes, admin pricing, and approval history.
4. Before customer bookings are enabled, an authorized admin signs in and configures/verifies the real approved tariff schedule at `/admin/pricing`. Do not invent or infer amounts.

### Post-deployment checks and recovery

- Run the documented checks: `/api/health`, login, read-only orders, and payment-state verification. Also verify session persistence, customer price display, admin pricing and tanker approval views, and destination display without creating a real booking or modifying orders/payments.
- Monitor service logs, database availability, connection-pool saturation, errors, latency, and provider status. Stop rollout if health, authorization, pricing, or destination checks fail, or if database errors/lock waits exceed the approved thresholds.
- On failure, stop rollout and capture logs/metrics; disable the failing release if needed and redeploy the previous application release. Do not drop schema objects to reverse migrations. If data repair is needed, restore a snapshot to an isolated database, validate it, and follow a reviewed recovery plan.

