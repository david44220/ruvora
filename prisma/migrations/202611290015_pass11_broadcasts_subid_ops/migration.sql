-- Pass 11: Audience Broadcasts + ShareLink Post-Tag (subId)
-- Additive forward migration preserving all immutable financial, ledger, and audit history.

-- 1. Optional creator post-level tracking tag (subId) on ShareLink
ALTER TABLE "ShareLink"
  ADD COLUMN "subId" TEXT;

ALTER TABLE "ShareLink"
  ADD CONSTRAINT "share_link_sub_id_valid"
  CHECK ("subId" IS NULL OR ("subId" ~ '^[a-z0-9][a-z0-9_-]{1,39}$'));

CREATE INDEX "ShareLink_creatorId_subId_idx" ON "ShareLink"("creatorId", "subId");

-- 2. Creator double-opt-in Audience Broadcast drops (0 EUR / 0 RU at send time)
CREATE TABLE "AudienceBroadcast" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "campaignId" TEXT,
    "collectionId" TEXT,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'fr',
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "queuedCount" INTEGER NOT NULL DEFAULT 0,
    "targetUrl" TEXT NOT NULL,
    "promoCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AudienceBroadcast_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "audience_broadcast_counts_valid"
      CHECK ("recipientCount" >= 0 AND "queuedCount" >= 0 AND "queuedCount" <= "recipientCount"),
    CONSTRAINT "audience_broadcast_locale_valid"
      CHECK ("locale" IN ('en', 'fr'))
);

CREATE INDEX "AudienceBroadcast_creatorId_createdAt_idx" ON "AudienceBroadcast"("creatorId", "createdAt");

ALTER TABLE "AudienceBroadcast"
  ADD CONSTRAINT "AudienceBroadcast_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AudienceBroadcast"
  ADD CONSTRAINT "AudienceBroadcast_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AudienceBroadcast"
  ADD CONSTRAINT "AudienceBroadcast_collectionId_fkey"
  FOREIGN KEY ("collectionId") REFERENCES "CreatorCollection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
