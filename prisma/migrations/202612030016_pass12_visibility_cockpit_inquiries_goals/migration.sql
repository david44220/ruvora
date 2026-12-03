-- Pass 12: Custom Avatars, Brand Inquiries, Monthly Creator Goals & Scheduled Audience Drops
-- Forward-only additive migration; preserves all finalized economic/ledger history.

ALTER TABLE "User"
  ADD COLUMN "avatarStorageKey" TEXT,
  ADD COLUMN "brandInquiriesEnabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "User"
  ADD CONSTRAINT "user_avatar_storage_key_valid"
  CHECK ("avatarStorageKey" IS NULL OR "avatarStorageKey" ~ '^[a-zA-Z0-9-]+\.webp$');

ALTER TABLE "AudienceBroadcast"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'SENT',
  ADD COLUMN "sourceFilter" TEXT NOT NULL DEFAULT 'ALL',
  ADD COLUMN "scheduledFor" TIMESTAMP(3),
  ADD COLUMN "sentAt" TIMESTAMP(3);

ALTER TABLE "AudienceBroadcast"
  ADD CONSTRAINT "audience_broadcast_status_valid"
  CHECK ("status" IN ('SCHEDULED', 'SENT', 'CANCELLED')),
  ADD CONSTRAINT "audience_broadcast_source_filter_valid"
  CHECK ("sourceFilter" IN ('ALL', 'PROFILE', 'COLLECTION'));

CREATE INDEX "AudienceBroadcast_status_scheduledFor_idx"
  ON "AudienceBroadcast"("status", "scheduledFor");

CREATE TABLE "BrandInquiry" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "brandName" TEXT NOT NULL,
  "contactEmailCiphertext" TEXT NOT NULL,
  "network" TEXT NOT NULL DEFAULT 'Multi',
  "budgetRange" TEXT NOT NULL DEFAULT 'CUSTOM',
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "creatorNote" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "BrandInquiry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "brand_inquiry_status_valid" CHECK ("status" IN ('NEW', 'REPLIED', 'ARCHIVED')),
  CONSTRAINT "brand_inquiry_budget_valid" CHECK ("budgetRange" IN ('UNDER_500', '500_2000', '2000_5000', 'OVER_5000', 'CUSTOM'))
);

CREATE INDEX "BrandInquiry_creatorId_status_createdAt_idx"
  ON "BrandInquiry"("creatorId", "status", "createdAt");

ALTER TABLE "BrandInquiry"
  ADD CONSTRAINT "BrandInquiry_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CreatorGoal" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "periodMonth" TEXT NOT NULL,
  "clicksTarget" INTEGER NOT NULL DEFAULT 250,
  "postsTarget" INTEGER NOT NULL DEFAULT 12,
  "subscribersTarget" INTEGER NOT NULL DEFAULT 20,
  "xpMilestoneClaimedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CreatorGoal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "creator_goal_period_month_valid" CHECK ("periodMonth" ~ '^[0-9]{4}-[0-9]{2}$'),
  CONSTRAINT "creator_goal_targets_valid" CHECK (
    "clicksTarget" BETWEEN 10 AND 1000000 AND
    "postsTarget" BETWEEN 1 AND 365 AND
    "subscribersTarget" BETWEEN 1 AND 100000
  )
);

CREATE UNIQUE INDEX "CreatorGoal_userId_periodMonth_key"
  ON "CreatorGoal"("userId", "periodMonth");

CREATE INDEX "CreatorGoal_userId_updatedAt_idx"
  ON "CreatorGoal"("userId", "updatedAt");

ALTER TABLE "CreatorGoal"
  ADD CONSTRAINT "CreatorGoal_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
