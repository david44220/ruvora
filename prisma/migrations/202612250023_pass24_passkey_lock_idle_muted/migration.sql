-- Pass 24: Passkey-Only Sign-In Lock, Custom Session Idle Timeout (Admin 2h cap),
-- Non-Destructive 2FA Readiness Drill timestamp & Personal Muted Offers (0 EUR / 0 RU)

ALTER TABLE "User"
  ADD COLUMN "passkeyOnlyLogin" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sessionIdleTimeoutMinutes" INTEGER NOT NULL DEFAULT 10080,
  ADD COLUMN "mfaLastDrillAt" TIMESTAMP(3);

ALTER TABLE "User"
  ADD CONSTRAINT "User_sessionIdleTimeoutMinutes_check"
  CHECK ("sessionIdleTimeoutMinutes" IN (15, 60, 1440, 10080));

ALTER TABLE "Session"
  ADD COLUMN "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "MutedCampaign" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MutedCampaign_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MutedCampaign_userId_campaignId_key" ON "MutedCampaign"("userId", "campaignId");
CREATE INDEX "MutedCampaign_userId_createdAt_idx" ON "MutedCampaign"("userId", "createdAt");
CREATE INDEX "MutedCampaign_campaignId_idx" ON "MutedCampaign"("campaignId");

ALTER TABLE "MutedCampaign"
  ADD CONSTRAINT "MutedCampaign_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MutedCampaign"
  ADD CONSTRAINT "MutedCampaign_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
