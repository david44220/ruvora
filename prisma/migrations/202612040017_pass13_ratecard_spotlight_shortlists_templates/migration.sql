-- Pass 13: Creator Spotlight Banner, Indicative Rate Card, Advertiser Creator Shortlists & Personal Campaign Templates
-- Forward-only additive migration; preserves all finalized economic/ledger history.

ALTER TABLE "User"
  ADD COLUMN "spotlightBanner" JSONB,
  ADD COLUMN "serviceOffers" JSONB;

CREATE TABLE "CreatorShortlist" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CreatorShortlist_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CreatorShortlist_ownerId_updatedAt_idx"
  ON "CreatorShortlist"("ownerId", "updatedAt");

ALTER TABLE "CreatorShortlist"
  ADD CONSTRAINT "CreatorShortlist_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CreatorShortlistItem" (
  "id" TEXT NOT NULL,
  "shortlistId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CreatorShortlistItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreatorShortlistItem_shortlistId_creatorId_key"
  ON "CreatorShortlistItem"("shortlistId", "creatorId");

CREATE INDEX "CreatorShortlistItem_creatorId_idx"
  ON "CreatorShortlistItem"("creatorId");

ALTER TABLE "CreatorShortlistItem"
  ADD CONSTRAINT "CreatorShortlistItem_shortlistId_fkey"
  FOREIGN KEY ("shortlistId") REFERENCES "CreatorShortlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreatorShortlistItem"
  ADD CONSTRAINT "CreatorShortlistItem_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdvertiserCampaignTemplate" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'General',
  "objective" TEXT NOT NULL,
  "deliveryMode" TEXT NOT NULL DEFAULT 'OPEN',
  "description" TEXT NOT NULL,
  "creativeBrief" TEXT NOT NULL DEFAULT '',
  "unitPriceMinor" BIGINT NOT NULL,
  "dailyCapMinor" BIGINT NOT NULL,
  "suggestedBudgetMinor" BIGINT NOT NULL,
  "targetCountries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "targetPlatforms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "minFollowers" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AdvertiserCampaignTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "advertiser_template_objective_valid" CHECK ("objective" IN ('CLICK', 'QUALIFIED_VIEW', 'CONVERSION', 'SPONSORED_MISSION')),
  CONSTRAINT "advertiser_template_delivery_valid" CHECK ("deliveryMode" IN ('OPEN', 'INVITE_ONLY', 'APPLICATION')),
  CONSTRAINT "advertiser_template_amounts_valid" CHECK ("unitPriceMinor" > 0 AND "dailyCapMinor" > 0 AND "suggestedBudgetMinor" > 0 AND "minFollowers" >= 0)
);

CREATE INDEX "AdvertiserCampaignTemplate_ownerId_updatedAt_idx"
  ON "AdvertiserCampaignTemplate"("ownerId", "updatedAt");

ALTER TABLE "AdvertiserCampaignTemplate"
  ADD CONSTRAINT "AdvertiserCampaignTemplate_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
