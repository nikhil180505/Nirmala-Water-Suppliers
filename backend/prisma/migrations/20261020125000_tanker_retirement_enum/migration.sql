-- Extend existing enums in a separate migration so the new values are
-- committed before later migrations use them in SQL predicates and updates.
ALTER TYPE "TankerStatus" ADD VALUE IF NOT EXISTS 'RETIRED';
ALTER TYPE "TankerApprovalAction" ADD VALUE IF NOT EXISTS 'RETIRED';
