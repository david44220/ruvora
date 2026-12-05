-- Pass 14: Agency Client Campaign Share Reports & Creator Partnerships CRM V3
-- Forward-only additive migration; preserves all finalized economic/ledger history.

ALTER TABLE "BrandInquiry"
  DROP CONSTRAINT "brand_inquiry_status_valid",
  ADD COLUMN "agreedEstimateLabel" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "followUpAt" TIMESTAMP(3),
  ADD COLUMN "linkedPostPlanId" TEXT,
  ADD CONSTRAINT "brand_inquiry_status_valid"
    CHECK ("status" IN ('NEW', 'REPLIED', 'NEGOTIATING', 'ACCEPTED', 'COMPLETED', 'ARCHIVED'));

CREATE TABLE "CampaignShareReport" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "label" TEXT NOT NULL DEFAULT '',
  "tokenHash" TEXT NOT NULL,
  "tokenPrefix" TEXT NOT NULL,
  "includeBudget" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "lastViewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CampaignShareReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaign_share_report_views_non_negative" CHECK ("viewCount" >= 0)
);

CREATE UNIQUE INDEX "CampaignShareReport_tokenHash_key"
  ON "CampaignShareReport"("tokenHash");

CREATE INDEX "CampaignShareReport_ownerId_createdAt_idx"
  ON "CampaignShareReport"("ownerId", "createdAt");

CREATE INDEX "CampaignShareReport_campaignId_revokedAt_idx"
  ON "CampaignShareReport"("campaignId", "revokedAt");

ALTER TABLE "CampaignShareReport"
  ADD CONSTRAINT "CampaignShareReport_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignShareReport"
  ADD CONSTRAINT "CampaignShareReport_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignShareReport"
  ADD CONSTRAINT "CampaignShareReport_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
