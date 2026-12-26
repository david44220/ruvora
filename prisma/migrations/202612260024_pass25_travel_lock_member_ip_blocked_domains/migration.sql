-- Pass 25: Travel Vault Lock, Member IP/CIDR Allowlist, Per-Transaction Withdrawal Cap & Global Blocked Domains

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "travelLockUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "travelLockReason" TEXT,
  ADD COLUMN IF NOT EXISTS "travelLockLiftAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "memberAllowedCidrs" JSONB;

ALTER TABLE "WithdrawalGuard"
  ADD COLUMN IF NOT EXISTS "maxSingleMinor" BIGINT;

CREATE TABLE IF NOT EXISTS "BlockedDomain" (
  "id" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "BlockedDomain_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BlockedDomain_domain_key" ON "BlockedDomain"("domain");
CREATE INDEX IF NOT EXISTS "BlockedDomain_createdAt_idx" ON "BlockedDomain"("createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'BlockedDomain_createdById_fkey'
  ) THEN
    ALTER TABLE "BlockedDomain"
      ADD CONSTRAINT "BlockedDomain_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
