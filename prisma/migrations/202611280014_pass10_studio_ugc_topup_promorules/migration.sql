-- Pass 10: Studio UX/Perf + Advertiser & Agency Pro
-- Additive forward migration preserving all immutable financial, ledger, and audit history.

-- 1. Automated campaign budget consumption alerts (50% / 80% / 95%)
ALTER TABLE "Campaign"
  ADD COLUMN "budgetThresholdsNotified" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

-- 2. Advanced promo code rules (optional usage cap + optional expiration)
ALTER TABLE "PromoCode"
  ADD COLUMN "maxUses" INTEGER,
  ADD COLUMN "expiresAt" TIMESTAMP(3);

ALTER TABLE "PromoCode"
  ADD CONSTRAINT "promo_code_max_uses_positive"
  CHECK ("maxUses" IS NULL OR "maxUses" > 0);

-- 3. Structured UGC deliverable discussion threads (Advertiser <-> Creator, 0 EUR / 0 RU)
CREATE TABLE "UgcMessage" (
    "id" TEXT NOT NULL,
    "deliverableId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UgcMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ugc_message_role_valid" CHECK ("authorRole" IN ('CREATOR', 'ADVERTISER'))
);

CREATE INDEX "UgcMessage_deliverableId_createdAt_idx" ON "UgcMessage"("deliverableId", "createdAt");
CREATE INDEX "UgcMessage_authorId_idx" ON "UgcMessage"("authorId");

ALTER TABLE "UgcMessage"
  ADD CONSTRAINT "UgcMessage_deliverableId_fkey"
  FOREIGN KEY ("deliverableId") REFERENCES "UgcDeliverable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UgcMessage"
  ADD CONSTRAINT "UgcMessage_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
