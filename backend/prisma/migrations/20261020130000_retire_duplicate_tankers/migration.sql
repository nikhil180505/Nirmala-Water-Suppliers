-- Keep historical tanker rows and append a system audit event for each extra
-- tanker before enforcing the one non-retired tanker per supplier rule.
DO $$
DECLARE
  v_actor_id TEXT;
  v_duplicate_groups INTEGER;
  v_duplicate_tankers INTEGER;
BEGIN
  SELECT COUNT(*)::int, COALESCE(SUM(tanker_count), 0)::int
    INTO v_duplicate_groups, v_duplicate_tankers
  FROM (
    SELECT COUNT(*) AS tanker_count
    FROM "tankers"
    GROUP BY "supplierId"
    HAVING COUNT(*) > 1
  ) groups_to_retire;

  IF v_duplicate_groups > 0 AND (v_duplicate_groups <> 1 OR v_duplicate_tankers <> 3) THEN
    RAISE EXCEPTION 'Expected only the reviewed three-tanker duplicate group; found % groups and % tanker rows.', v_duplicate_groups, v_duplicate_tankers;
  END IF;

  IF EXISTS (
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY "supplierId" ORDER BY (status = 'RETIRED'), "createdAt", id) AS row_num
      FROM "tankers"
    )
    SELECT 1
    FROM ranked r
    JOIN "orders" o ON o."tankerId" = r.id
    WHERE r.row_num > 1 AND o."status" IN ('PENDING', 'ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING')
  ) THEN
    RAISE EXCEPTION 'Cannot retire duplicate tankers while they have active orders.';
  END IF;

  SELECT id INTO v_actor_id FROM "users" WHERE role = 'ADMIN' ORDER BY "createdAt", id LIMIT 1;
  IF v_actor_id IS NULL AND EXISTS (
    SELECT 1 FROM "tankers" GROUP BY "supplierId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot record tanker retirement: no admin actor exists.';
  END IF;

  WITH ranked AS (
    SELECT id, status, ROW_NUMBER() OVER (PARTITION BY "supplierId" ORDER BY (status = 'RETIRED'), "createdAt", id) AS row_num
    FROM "tankers"
  ), retired AS (
    UPDATE "tankers" t
    SET status = 'RETIRED'
    FROM ranked r
    WHERE t.id = r.id AND r.row_num > 1 AND t.status <> 'RETIRED'
    RETURNING t.id
  )
  INSERT INTO "tanker_approval_history" (
    id, "tankerId", "actorUserId", action, "previousStatus", "newStatus", reason, "createdAt"
  )
  SELECT
    gen_random_uuid()::text, r.id, v_actor_id, 'RETIRED', r.status, 'RETIRED',
    'Retired duplicate tanker during one-tanker-per-supplier migration; related history was preserved.',
    CURRENT_TIMESTAMP
  FROM retired d
  JOIN ranked r ON r.id = d.id;
END;
$$;

DROP INDEX IF EXISTS "tankers_supplierId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "tankers_supplierId_active_key"
  ON "tankers"("supplierId") WHERE "status" <> 'RETIRED';
