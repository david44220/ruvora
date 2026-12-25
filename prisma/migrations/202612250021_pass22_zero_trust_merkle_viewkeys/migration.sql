-- Pass 22: Bank-Grade Zero-Trust Security (Anti-Phishing, Withdrawal Guard + 24h Ratchet,
-- Session Concurrency & UA Binding, 5-Password HMAC History, Payout Destination Allowlist)
-- + RFC-6962 Chained Ledger Merkle Checkpoints & Watch-Only View Keys

-- AlterTable: User
ALTER TABLE "User"
  ADD COLUMN "antiPhishingCiphertext" TEXT,
  ADD COLUMN "maxConcurrentSessions" INTEGER,
  ADD COLUMN "strictUserAgentBinding" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "User_maxConcurrentSessions_check"
    CHECK ("maxConcurrentSessions" IS NULL OR ("maxConcurrentSessions" >= 1 AND "maxConcurrentSessions" <= 10));

-- AlterTable: Session
ALTER TABLE "Session"
  ADD COLUMN "userAgentHash" TEXT;

-- CreateTable: PasswordHistory
CREATE TABLE "PasswordHistory" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "passwordDigest" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PasswordHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WithdrawalGuard
CREATE TABLE "WithdrawalGuard" (
  "userId" TEXT NOT NULL,
  "paused" BOOLEAN NOT NULL DEFAULT false,
  "dailyLimitMinor" BIGINT,
  "blockedStartHourUtc" INTEGER,
  "blockedEndHourUtc" INTEGER,
  "allowlistOnly" BOOLEAN NOT NULL DEFAULT false,
  "pendingRelaxation" JSONB,
  "pendingEffectiveAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "WithdrawalGuard_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "WithdrawalGuard_dailyLimitMinor_check"
    CHECK ("dailyLimitMinor" IS NULL OR "dailyLimitMinor" >= 500),
  CONSTRAINT "WithdrawalGuard_blockedHours_check"
    CHECK (
      ("blockedStartHourUtc" IS NULL AND "blockedEndHourUtc" IS NULL)
      OR (
        "blockedStartHourUtc" >= 0 AND "blockedStartHourUtc" <= 23
        AND "blockedEndHourUtc" >= 0 AND "blockedEndHourUtc" <= 23
      )
    )
);

-- CreateTable: SavedPayoutDestination
CREATE TABLE "SavedPayoutDestination" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "accountMask" TEXT NOT NULL,
  "accountDigest" TEXT NOT NULL,
  "destinationCiphertext" TEXT NOT NULL,
  "quarantineEndsAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SavedPayoutDestination_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WatchOnlyViewKey
CREATE TABLE "WatchOnlyViewKey" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "keyPrefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WatchOnlyViewKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LedgerMerkleCheckpoint
CREATE TABLE "LedgerMerkleCheckpoint" (
  "id" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "entryCount" INTEGER NOT NULL,
  "lastEntryId" TEXT,
  "rootHash" TEXT NOT NULL,
  "previousRootHash" TEXT,
  "signatureEd25519" TEXT NOT NULL,
  "ed25519KeyId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LedgerMerkleCheckpoint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LedgerMerkleCheckpoint_sequence_check" CHECK ("sequence" > 0),
  CONSTRAINT "LedgerMerkleCheckpoint_entryCount_check" CHECK ("entryCount" >= 0)
);

-- Indexes
CREATE INDEX "PasswordHistory_userId_createdAt_idx" ON "PasswordHistory"("userId", "createdAt");
CREATE UNIQUE INDEX "SavedPayoutDestination_userId_accountDigest_key" ON "SavedPayoutDestination"("userId", "accountDigest");
CREATE INDEX "SavedPayoutDestination_userId_revokedAt_idx" ON "SavedPayoutDestination"("userId", "revokedAt");
CREATE UNIQUE INDEX "WatchOnlyViewKey_keyHash_key" ON "WatchOnlyViewKey"("keyHash");
CREATE INDEX "WatchOnlyViewKey_userId_revokedAt_idx" ON "WatchOnlyViewKey"("userId", "revokedAt");
CREATE INDEX "WatchOnlyViewKey_expiresAt_idx" ON "WatchOnlyViewKey"("expiresAt");
CREATE UNIQUE INDEX "LedgerMerkleCheckpoint_sequence_key" ON "LedgerMerkleCheckpoint"("sequence");
CREATE INDEX "LedgerMerkleCheckpoint_createdAt_idx" ON "LedgerMerkleCheckpoint"("createdAt");

-- Foreign Keys
ALTER TABLE "PasswordHistory"
  ADD CONSTRAINT "PasswordHistory_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WithdrawalGuard"
  ADD CONSTRAINT "WithdrawalGuard_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SavedPayoutDestination"
  ADD CONSTRAINT "SavedPayoutDestination_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WatchOnlyViewKey"
  ADD CONSTRAINT "WatchOnlyViewKey_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
