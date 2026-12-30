-- Pass 27: Custom Threshold Alert Rules (UserAlertRule) & Agency Campaign Team Notes (CampaignTeamNote)
-- Forward-only migration #26 preserving all finalized economic history and append-only ledger invariants.

CREATE TABLE "UserAlertRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "thresholdValue" INTEGER NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastTriggeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserAlertRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserAlertRule_metric_check" CHECK ("metric" IN ('CAMPAIGN_BUDGET_LOW', 'CLICKS_7D_THRESHOLD', 'CONVERSIONS_7D_THRESHOLD', 'EVENT_ENDING_SOON')),
    CONSTRAINT "UserAlertRule_channel_check" CHECK ("channel" IN ('IN_APP', 'EMAIL_AND_IN_APP')),
    CONSTRAINT "UserAlertRule_threshold_check" CHECK ("thresholdValue" >= 1 AND "thresholdValue" <= 1000000),
    CONSTRAINT "UserAlertRule_name_len_check" CHECK (char_length("name") >= 2 AND char_length("name") <= 80)
);

CREATE TABLE "CampaignTeamNote" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignTeamNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CampaignTeamNote_content_len_check" CHECK (char_length("content") >= 2 AND char_length("content") <= 500)
);

CREATE INDEX "UserAlertRule_userId_enabled_idx" ON "UserAlertRule"("userId", "enabled");
CREATE INDEX "UserAlertRule_userId_createdAt_idx" ON "UserAlertRule"("userId", "createdAt");
CREATE INDEX "CampaignTeamNote_campaignId_pinned_createdAt_idx" ON "CampaignTeamNote"("campaignId", "pinned", "createdAt");
CREATE INDEX "CampaignTeamNote_authorId_createdAt_idx" ON "CampaignTeamNote"("authorId", "createdAt");

ALTER TABLE "UserAlertRule"
    ADD CONSTRAINT "UserAlertRule_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignTeamNote"
    ADD CONSTRAINT "CampaignTeamNote_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignTeamNote"
    ADD CONSTRAINT "CampaignTeamNote_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
