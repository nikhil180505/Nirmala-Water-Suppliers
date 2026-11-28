-- Email is optional for new accounts. Existing email-only accounts retain
-- their current email and can continue using the transitional email login.
-- Phone remains nullable for legacy rows; registration enforces it at the
-- API boundary. Never fabricate phone numbers during this migration.
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
