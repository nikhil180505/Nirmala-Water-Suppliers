-- Each driver signs in with an individual supplier account and manages one tanker.
-- Abort without changing data if any account already owns multiple tankers.
DO $$
DECLARE
  v_conflicts TEXT;
BEGIN
  SELECT string_agg(format('supplierId %s (%s tankers)', "supplierId", cnt), '; ')
  INTO v_conflicts
  FROM (
    SELECT "supplierId", COUNT(*) as cnt
    FROM "tankers"
    GROUP BY "supplierId"
    HAVING COUNT(*) > 1
  ) sub;

  IF v_conflicts IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot enforce one tanker per supplier: duplicate tankers detected for %. Pre-migration data cleanup or operator confirmation required before applying UNIQUE constraint.', v_conflicts
      USING DETAIL = 'Table "tankers" contains multiple records sharing the same "supplierId".',
            HINT = 'Resolve duplicate tankers for the reported suppliers (or verify disposable test data) before running this migration.';
  END IF;
END $$;

DROP INDEX IF EXISTS "tankers_supplierId_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "tankers_supplierId_key" ON "tankers"("supplierId");

