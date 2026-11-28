# Production migration handoff

Scope: static review of `backend/prisma/schema.prisma`, the five requested SQL migrations, prior migrations, seed code, application call sites, and related regression scripts. No production connection, credentials, schema changes, or migrations were used. The Prisma schema and application already describe the post-migration state; production must still be checked against actual catalog and data state before deployment.

## Key blockers

1. **Destination backfill safety is not proven by source inspection.** `20261015090000_delivery_destination_snapshots` updates every existing order and request by joining `addresses`, then makes address text and coordinates `NOT NULL`. Existing FK constraints should prevent missing linked addresses, but verify they exist and are valid in production. If any row is orphaned or its required address data is null, the backfill leaves required snapshot values null and `SET NOT NULL` fails. The backfill snapshots the address as it exists at migration time; it cannot reconstruct the delivery destination as it existed when a historical booking was made.
2. **Version skew matters.** Runtime code already writes/reads snapshot fields, notes, pricing rules, and approval history. Deploying that code before its corresponding schema migrations will fail. Keep the old application serving during the ordered migrations, then deploy the new application after all five succeed. The 850 compatibility trigger is specifically designed to keep old addressId-only inserts working across the snapshot change.
3. **Each migration may conflict with pre-existing target objects, with different behavior.** Migration 850 deliberately replaces a same-named function and drops/recreates same-named triggers. Migrations 900, 1000, and 1100 generally fail when target columns, tables, indexes, or constraints already exist. Migration 1200 tolerates only an exact orphaned enum; it does not tolerate an existing table, index, function, or trigger. Inspect catalogs and Prisma migration history for prior manual/partial application before running anything.
4. **Pricing is not seeded.** `backend/prisma/seed.ts` only upserts the 6000 L capacity and Drinking/Potable water type. It creates no `TankerPricingRule`. New booking/request code requires a matching active rule. Provision and verify active pricing rules for every intended capacity/water-type pair before enabling application code that relies on pricing.
5. **Approval-history retention is enforced at the database level.** The append-only trigger rejects updates/deletes. Its `ON DELETE RESTRICT` references also prevent deletion of referenced tankers/users. Confirm operational retention and account deletion expectations before enabling this code path.

## Migration-by-migration review

### 1. `20261015085000_destination_snapshot_legacy_write_compat`

- Creates/replaces `populate_destination_snapshot_from_address()` and drops/recreates `orders_destination_snapshot_compat` and `tanker_requests_destination_snapshot_compat` on existing tables.
- No data backfill, column default, constraint, or enum change.
- Conflict/risk: overwrites a pre-existing same-named function and removes/replaces same-named triggers regardless of their current definitions. Requires `orders`, `tanker_requests`, and `addresses` with the old columns used by the trigger (`addressId`, `formattedAddress`, `landmark`, `latitude`, `longitude`).
- Once snapshot columns exist, a BEFORE INSERT trigger fills missing snapshot values from the linked address and leaves complete explicit address/latitude/longitude snapshots intact. It does not handle UPDATEs. A partial explicit snapshot is filled field-by-field. A missing address is left for the FK to reject.
- Note: function and trigger DDL is outside an explicit `BEGIN`; inspect actual state after any interrupted attempt before retrying.

### 2. `20261015090000_delivery_destination_snapshots`

- Adds `addresses.isSaved BOOLEAN NOT NULL DEFAULT true`, nullable accuracy/capture metadata, six snapshot columns to each of `orders` and `tanker_requests`, and an index on `(customerId,isSaved)`.
- Backfills both tables from the currently linked `addresses` row. Makes `deliveryAddressSnapshot`, latitude, and longitude NOT NULL on both tables.
- No enum change or trigger creation; relies on the compatibility triggers installed by migration 850 for legacy inserts after the new required columns exist.
- Conflict/risk: every `ADD COLUMN`, `ALTER COLUMN`, and `CREATE INDEX` fails if its target already exists. If backfill joins no address or required source data is null, NOT NULL fails. The required values themselves are NOT NULL in the baseline schema, but orphaned rows remain possible if production constraints were removed/invalidated. Bulk UPDATE and NOT NULL validation can hold locks and generate write volume; assess row counts/maintenance window. Existing addresses receive `isSaved=true`; this is a real defaulted data change, not a historical inference.
- Historical accuracy limitation: the source is the current saved address, not a booking-time snapshot.

### 3. `20261015100000_booking_customer_notes`

- Adds nullable `VARCHAR(1000)` `customerNote` to `orders` and `tanker_requests`. Existing rows remain NULL. No backfill, default, constraint, trigger, or enum change.
- Conflict/risk: fails if either column already exists. Runtime validators cap notes at 1000 characters and trim input; existing data is unaffected.

### 4. `20261015110000_admin_tanker_pricing`

- Creates `tanker_pricing_rules` and `tanker_pricing_rule_history`; creates PKs, unique `(capacityId,waterTypeId)`, active/history indexes, and FKs to capacities, water types, pricing rules, and users. Adds three nullable pricing-description snapshot columns to orders, five nullable pricing snapshot columns to tanker_requests, and index `payments(status,paidAt)`.
- Defaults: rule `deliveryCharge=0`, `isActive=true`, timestamps `CURRENT_TIMESTAMP`; history timestamp defaults to current time. No existing rows are backfilled and no enum/trigger is changed.
- Conflict/risk: fails on existing target tables, columns, indexes, or constraint names. The new unique rule pair prevents duplicate capacity/water-type tariffs; FKs require referenced IDs to exist for future rows. Existing orders/requests stay NULL in new pricing snapshot fields by design. The seed script creates no pricing rules; this migration creates none either. A new application requiring active rules cannot serve new bookings until rules are deliberately configured. `CREATE INDEX` on payments may take a lock; consider table size and deployment window.

### 5. `20261015120000_tanker_approval_history`

- In an explicit transaction, creates `TankerApprovalAction` if missing; if present, accepts only labels in exact order `APPROVED, REJECTED` and otherwise raises. Creates approval history table, two indexes, FKs to tankers/users with `ON DELETE RESTRICT`, a trigger function, and a BEFORE UPDATE OR DELETE append-only trigger.
- No data backfill. Defaults `createdAt=CURRENT_TIMESTAMP`; `reason` is nullable `VARCHAR(1000)`. `action`, `previousStatus`, and `newStatus` are required enum values. No enum is added to the existing `TankerStatus` type.
- Conflict/risk: exact enum recovery handles only an orphaned compatible enum. Existing table/index/constraint/function/trigger names cause failure; function uses `CREATE FUNCTION` (not replace). PostgreSQL transaction rollback should undo all this migration's DDL if it fails, including a newly created enum. The trigger deliberately makes audit rows immutable and FK references restrict deletion.

## Read-only production data checks

Run these against the production database only through the approved read-only operational path; these statements are SELECTs and do not modify data. Do not paste row contents containing customer data into tickets; counts are sufficient. The checks diagnose the snapshot backfill's required source rows and quantify the work:

```sql
WITH issues AS (
  SELECT 'orders' AS source_table, o."id" AS row_id, o."addressId" AS address_id,
         CASE WHEN a."id" IS NULL THEN 'missing address' ELSE 'null required address field' END AS issue
    FROM "orders" o
    LEFT JOIN "addresses" a ON a."id" = o."addressId"
   WHERE a."id" IS NULL OR a."formattedAddress" IS NULL
      OR a."latitude" IS NULL OR a."longitude" IS NULL
  UNION ALL
  SELECT 'tanker_requests', r."id", r."addressId",
         CASE WHEN a."id" IS NULL THEN 'missing address' ELSE 'null required address field' END
    FROM "tanker_requests" r
    LEFT JOIN "addresses" a ON a."id" = r."addressId"
   WHERE a."id" IS NULL OR a."formattedAddress" IS NULL
      OR a."latitude" IS NULL OR a."longitude" IS NULL
)
SELECT source_table, issue, count(*) AS affected_rows
  FROM issues
 GROUP BY source_table, issue
 ORDER BY source_table, issue;
```

A zero-row result is the required pass condition. To size the bulk update before scheduling:

```sql
SELECT (SELECT count(*) FROM "orders") AS orders_to_backfill,
       (SELECT count(*) FROM "tanker_requests") AS requests_to_backfill,
       (SELECT count(*) FROM "addresses") AS addresses_affected_by_isSaved_default;
```

Check whether a nominal FK exists and is validated (data query above remains necessary if a constraint is absent or `NOT VALID`):

```sql
SELECT conrelid::regclass AS table_name, conname, convalidated,
       pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
 WHERE conname IN ('orders_addressId_fkey', 'tanker_requests_addressId_fkey')
 ORDER BY conrelid::regclass::text, conname;
```

Before any DDL, inspect object collisions and the enum state using catalogs. These checks return metadata only:

```sql
SELECT name, to_regclass(name) AS existing_relation
  FROM unnest(ARRAY[
    'addresses_customerId_isSaved_idx',
    'tanker_pricing_rules', 'tanker_pricing_rule_history',
    'tanker_pricing_rules_capacityId_waterTypeId_key', 'tanker_pricing_rules_isActive_idx',
    'tanker_pricing_rule_history_pricingRuleId_createdAt_idx',
    'payments_status_paidAt_idx', 'tanker_approval_history',
    'tanker_approval_history_tankerId_createdAt_idx',
    'tanker_approval_history_actorUserId_createdAt_idx'
  ]) AS x(name);

SELECT c.relname AS table_name, t.tgname AS trigger_name
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
 WHERE NOT t.tgisinternal
   AND t.tgname IN ('orders_destination_snapshot_compat',
                    'tanker_requests_destination_snapshot_compat',
                    'tanker_approval_history_append_only');

SELECT conrelid::regclass AS table_name, conname
  FROM pg_constraint
 WHERE conname IN (
   'tanker_pricing_rules_pkey', 'tanker_pricing_rules_capacityId_waterTypeId_key',
   'tanker_pricing_rules_capacityId_fkey', 'tanker_pricing_rules_waterTypeId_fkey',
   'tanker_pricing_rule_history_pkey', 'tanker_pricing_rule_history_pricingRuleId_fkey',
   'tanker_pricing_rule_history_changedByUserId_fkey',
   'tanker_approval_history_pkey', 'tanker_approval_history_tankerId_fkey',
   'tanker_approval_history_actorUserId_fkey'
 );

SELECT n.nspname, p.proname
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = current_schema()
   AND p.proname IN ('populate_destination_snapshot_from_address',
                     'prevent_tanker_approval_history_mutation');

SELECT t.typname, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
  FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
  LEFT JOIN pg_enum e ON e.enumtypid = t.oid
 WHERE n.nspname = current_schema() AND t.typname = 'TankerApprovalAction'
 GROUP BY t.typname;
```

Also inspect `_prisma_migrations` for all five names and failed/incomplete attempts before deciding whether to deploy. A migration name marked applied while its objects are missing, or objects present while the name is unapplied, is a stop condition requiring a deliberate reconciliation plan; do not blindly rerun or mark applied. The table may use a non-default schema, so set the correct `search_path`/schema context in the operational console.

## Exact order and prerequisites

1. Confirm all earlier migrations through `20261014230000_durable_fifo_availability` are recorded successful in the intended production schema. Confirm the five target names are not already applied or partially applied. Confirm the expected baseline tables and FK definitions.
2. Run the snapshot diagnostic query; require zero blockers. Review row counts, lock/write window, backup/PITR posture, available storage, and current traffic. Freeze deployment of application code that references the not-yet-present columns/tables.
3. Apply, in exact timestamp order: `20261015085000_destination_snapshot_legacy_write_compat` → `20261015090000_delivery_destination_snapshots` → `20261015100000_booking_customer_notes` → `20261015110000_admin_tanker_pricing` → `20261015120000_tanker_approval_history`.
4. Keep the old app version serving through DDL. The compatibility triggers allow its addressId-only inserts after the required snapshot fields are added. Apply via the normal Prisma migration deploy mechanism, one controlled deployment, with logs captured; don't apply these SQL files by ad hoc copy/paste.
5. Verify schema and migration history, then create/verify active pricing rules for each intended capacity/water-type pair through the normal admin/provisioning process. Only then deploy the application version whose order/request paths require prices and whose tanker approval path writes approval history.

## Verification and recovery

After migration, verify all five migration records are successful; columns exist with expected types/nullability; new tables, FKs, indexes, enum labels, trigger definitions, and validation state match the intended schema. Rerun the snapshot issue query (zero rows) and verify required snapshot columns contain no NULLs. Test one old-shape insert only in a non-production rehearsal environment; the repository's `backend/scripts/test-destination-snapshot-compat.cjs` and `backend/scripts/test-approval-history-enum-recovery.cjs` cover the trigger and orphan-enum cases, respectively. These scripts use the isolated Docker test database; this review did not rerun them. Validate active tariff coverage before traffic is shifted to new booking code.

Recovery sequence:

- If a migration reports failure, stop deployment and retain logs. Inspect `_prisma_migrations` and the catalog to determine exactly which statements committed; migrations 850, 900, 1000, and 1100 have no explicit encompassing transaction and can leave partial DDL. Migration 1200 is explicitly atomic.
- Do not blindly rerun a partial migration: its statements are generally not idempotent. Do not drop objects, edit migration history, or use `migrate resolve` without a reviewed reconciliation plan and backup/PITR recovery decision. Restore/repair only the specific known partial state, then resume at the first verified unapplied migration.
- If the snapshot backfill succeeds but application rollout must be rolled back, keep the additive columns and compatibility triggers in place while reverting application code; do not reverse/drop snapshot data. If a data defect is found, pause rollout and use the pre-deployment backup/PITR process or a separately reviewed repair script.
- The pricing and approval-history migrations are additive. A code rollback does not require dropping their objects. Preserve approval history as immutable audit data.

## Code and test comparison

- Snapshot fields are written directly by `order.service.ts` and `tankerRequest.service.ts`; request acceptance copies snapshot and pricing fields into the order. Compatibility regression script covers old and explicit destination writes.
- Note input is validated to 1000 characters and persisted on order/request. Pricing repositories require active rules and append history on rule changes. Seed only provides lookup rows, not tariffs.
- Approval repository updates tanker status and inserts a history row in one transaction; history reads are ordered by creation time. The migration's actor FK requires a real `users.id` and its tanker FK a real `tankers.id` for every future audit row.
- Existing focused test files include destination compatibility and enum recovery scripts plus pricing, booking, and approval repository/service tests. No tests were rerun because this was a static handoff and no implementation changed.

