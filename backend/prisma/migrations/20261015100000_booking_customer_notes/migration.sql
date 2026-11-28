-- Optional plain-text delivery instructions. Existing records remain null.
ALTER TABLE "orders"
  ADD COLUMN "customerNote" VARCHAR(1000);

ALTER TABLE "tanker_requests"
  ADD COLUMN "customerNote" VARCHAR(1000);
