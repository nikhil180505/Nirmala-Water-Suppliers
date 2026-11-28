-- Make the migration atomic and tolerate the exact enum being left behind by
-- an earlier interrupted/manual application. Refuse to reuse an incompatible
-- enum rather than silently changing its meaning.
BEGIN;

DO $$
DECLARE
    existing_labels TEXT[];
BEGIN
    SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder)
      INTO existing_labels
      FROM pg_type AS t
      JOIN pg_namespace AS n ON n.oid = t.typnamespace
      JOIN pg_enum AS e ON e.enumtypid = t.oid
     WHERE n.nspname = current_schema()
       AND t.typname = 'TankerApprovalAction';

    IF existing_labels IS NULL THEN
        CREATE TYPE "TankerApprovalAction" AS ENUM ('APPROVED', 'REJECTED');
    ELSIF existing_labels <> ARRAY['APPROVED', 'REJECTED']::TEXT[] THEN
        RAISE EXCEPTION 'Existing TankerApprovalAction enum has unexpected labels: %', existing_labels;
    END IF;
END;
$$;

CREATE TABLE "tanker_approval_history" (
    "id" TEXT NOT NULL,
    "tankerId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" "TankerApprovalAction" NOT NULL,
    "previousStatus" "TankerStatus" NOT NULL,
    "newStatus" "TankerStatus" NOT NULL,
    "reason" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tanker_approval_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tanker_approval_history_tankerId_createdAt_idx"
    ON "tanker_approval_history"("tankerId", "createdAt");
CREATE INDEX "tanker_approval_history_actorUserId_createdAt_idx"
    ON "tanker_approval_history"("actorUserId", "createdAt");

ALTER TABLE "tanker_approval_history"
    ADD CONSTRAINT "tanker_approval_history_tankerId_fkey"
    FOREIGN KEY ("tankerId") REFERENCES "tankers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tanker_approval_history"
    ADD CONSTRAINT "tanker_approval_history_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION prevent_tanker_approval_history_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Tanker approval history is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tanker_approval_history_append_only
    BEFORE UPDATE OR DELETE ON "tanker_approval_history"
    FOR EACH ROW EXECUTE FUNCTION prevent_tanker_approval_history_mutation();

COMMIT;
