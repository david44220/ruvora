-- Pass 28: Legitimate Ledger-Backed Revenue Streams (WorkspaceSubscription, CampaignFeaturedBoost,
-- CreatorStoreProduct, CreatorStoreOrder, CreatorSupportTip, PriorityReviewPass), Deal Room Signed
-- Collaboration Agreements (PartnershipAgreement), Recurring Weekly Digest Scheduling, and Alert Rules V2.
-- Forward-only migration #27 preserving all finalized economic history and append-only ledger invariants.

ALTER TABLE "User"
    ADD COLUMN "weeklyBriefDigestEnabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "lastWeeklyBriefSentAt" TIMESTAMP(3),
    ADD COLUMN "workspaceWeeklyDigestEnabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "lastWorkspaceDigestSentAt" TIMESTAMP(3);

ALTER TABLE "Campaign"
    ADD COLUMN "priorityReviewAt" TIMESTAMP(3);

ALTER TABLE "Event"
    ADD COLUMN "priorityReviewAt" TIMESTAMP(3);

ALTER TABLE "UserAlertRule"
    ADD COLUMN "triggerCount" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "UserAlertRule_triggerCount_check" CHECK ("triggerCount" >= 0);

CREATE TABLE "WorkspaceSubscription" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "planCode" TEXT NOT NULL DEFAULT 'FREE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "monthlyFeeMinor" BIGINT NOT NULL DEFAULT 0,
    "currentPeriodKey" TEXT NOT NULL,
    "currentPeriodStart" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "brandLabel" TEXT NOT NULL DEFAULT '',
    "brandAccentHex" TEXT NOT NULL DEFAULT '',
    "lastLedgerTransactionId" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceSubscription_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorkspaceSubscription_planCode_check" CHECK ("planCode" IN ('FREE', 'PRO', 'AGENCY')),
    CONSTRAINT "WorkspaceSubscription_status_check" CHECK ("status" IN ('ACTIVE', 'CANCELLED')),
    CONSTRAINT "WorkspaceSubscription_fee_check" CHECK ("monthlyFeeMinor" >= 0),
    CONSTRAINT "WorkspaceSubscription_period_check" CHECK ("currentPeriodEnd" > "currentPeriodStart")
);

CREATE TABLE "CampaignFeaturedBoost" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "advertiserId" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "feeMinor" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "ledgerTransactionId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignFeaturedBoost_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CampaignFeaturedBoost_duration_check" CHECK ("durationDays" IN (7, 14)),
    CONSTRAINT "CampaignFeaturedBoost_fee_check" CHECK ("feeMinor" > 0),
    CONSTRAINT "CampaignFeaturedBoost_status_check" CHECK ("status" IN ('ACTIVE', 'EXPIRED', 'CANCELLED')),
    CONSTRAINT "CampaignFeaturedBoost_window_check" CHECK ("endsAt" > "startsAt")
);

CREATE TABLE "CreatorStoreProduct" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'DIGITAL_LINK',
    "priceMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "deliveryUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreatorStoreProduct_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CreatorStoreProduct_kind_check" CHECK ("kind" IN ('DIGITAL_LINK', 'SERVICE_BRIEF')),
    CONSTRAINT "CreatorStoreProduct_price_check" CHECK ("priceMinor" >= 200 AND "priceMinor" <= 500000),
    CONSTRAINT "CreatorStoreProduct_title_len_check" CHECK (char_length("title") >= 2 AND char_length("title") <= 120),
    CONSTRAINT "CreatorStoreProduct_currency_check" CHECK ("currency" = 'EUR')
);

CREATE TABLE "CreatorStoreOrder" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "platformFeeMinor" BIGINT NOT NULL,
    "creatorNetMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "paymentSource" TEXT NOT NULL,
    "buyerNote" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "ledgerTransactionId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorStoreOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CreatorStoreOrder_gross_check" CHECK ("grossMinor" >= 200 AND "grossMinor" <= 500000),
    CONSTRAINT "CreatorStoreOrder_split_check" CHECK ("platformFeeMinor" >= 0 AND "creatorNetMinor" > 0 AND "platformFeeMinor" + "creatorNetMinor" = "grossMinor"),
    CONSTRAINT "CreatorStoreOrder_no_self_purchase_check" CHECK ("creatorId" <> "buyerId"),
    CONSTRAINT "CreatorStoreOrder_source_check" CHECK ("paymentSource" IN ('USER_WALLET', 'SIMULATED_CLEARING')),
    CONSTRAINT "CreatorStoreOrder_status_check" CHECK ("status" IN ('COMPLETED', 'REFUNDED')),
    CONSTRAINT "CreatorStoreOrder_currency_check" CHECK ("currency" = 'EUR')
);

CREATE TABLE "CreatorSupportTip" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "supporterId" TEXT NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "platformFeeMinor" BIGINT NOT NULL,
    "creatorNetMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "paymentSource" TEXT NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "hiddenByCreator" BOOLEAN NOT NULL DEFAULT false,
    "ledgerTransactionId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorSupportTip_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CreatorSupportTip_gross_check" CHECK ("grossMinor" >= 200 AND "grossMinor" <= 50000),
    CONSTRAINT "CreatorSupportTip_split_check" CHECK ("platformFeeMinor" >= 0 AND "creatorNetMinor" > 0 AND "platformFeeMinor" + "creatorNetMinor" = "grossMinor"),
    CONSTRAINT "CreatorSupportTip_no_self_tip_check" CHECK ("creatorId" <> "supporterId"),
    CONSTRAINT "CreatorSupportTip_source_check" CHECK ("paymentSource" IN ('USER_WALLET', 'SIMULATED_CLEARING')),
    CONSTRAINT "CreatorSupportTip_message_len_check" CHECK (char_length("message") <= 240),
    CONSTRAINT "CreatorSupportTip_currency_check" CHECK ("currency" = 'EUR')
);

CREATE TABLE "PriorityReviewPass" (
    "id" TEXT NOT NULL,
    "payerId" TEXT NOT NULL,
    "targetKind" TEXT NOT NULL,
    "campaignId" TEXT,
    "eventId" TEXT,
    "feeMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "ledgerTransactionId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriorityReviewPass_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PriorityReviewPass_kind_check" CHECK ("targetKind" IN ('CAMPAIGN', 'EVENT')),
    CONSTRAINT "PriorityReviewPass_fee_check" CHECK ("feeMinor" > 0),
    CONSTRAINT "PriorityReviewPass_target_check" CHECK (
        ("targetKind" = 'CAMPAIGN' AND "campaignId" IS NOT NULL AND "eventId" IS NULL)
        OR ("targetKind" = 'EVENT' AND "eventId" IS NOT NULL AND "campaignId" IS NULL)
    ),
    CONSTRAINT "PriorityReviewPass_currency_check" CHECK ("currency" = 'EUR')
);

CREATE TABLE "PartnershipAgreement" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "deliverablesSummary" TEXT NOT NULL,
    "compensationLabel" TEXT NOT NULL,
    "timelineLabel" TEXT NOT NULL,
    "usageRightsLabel" TEXT NOT NULL DEFAULT 'Organic social & owned channels — 90 days',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "termsHashSha256" TEXT NOT NULL,
    "creatorSignedAt" TIMESTAMP(3),
    "brandSignTokenHash" TEXT,
    "brandSignerName" TEXT NOT NULL DEFAULT '',
    "brandSignerEmailMask" TEXT NOT NULL DEFAULT '',
    "brandSignedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnershipAgreement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PartnershipAgreement_status_check" CHECK ("status" IN ('DRAFT', 'CREATOR_SIGNED', 'EXECUTED', 'VOIDED')),
    CONSTRAINT "PartnershipAgreement_title_len_check" CHECK (char_length("title") >= 3 AND char_length("title") <= 140)
);

CREATE UNIQUE INDEX "WorkspaceSubscription_ownerId_key" ON "WorkspaceSubscription"("ownerId");
CREATE INDEX "WorkspaceSubscription_planCode_status_idx" ON "WorkspaceSubscription"("planCode", "status");

CREATE UNIQUE INDEX "CampaignFeaturedBoost_ledgerTransactionId_key" ON "CampaignFeaturedBoost"("ledgerTransactionId");
CREATE INDEX "CampaignFeaturedBoost_status_endsAt_idx" ON "CampaignFeaturedBoost"("status", "endsAt");
CREATE INDEX "CampaignFeaturedBoost_campaignId_status_endsAt_idx" ON "CampaignFeaturedBoost"("campaignId", "status", "endsAt");
CREATE INDEX "CampaignFeaturedBoost_advertiserId_createdAt_idx" ON "CampaignFeaturedBoost"("advertiserId", "createdAt");

CREATE UNIQUE INDEX "CreatorStoreProduct_creatorId_slug_key" ON "CreatorStoreProduct"("creatorId", "slug");
CREATE INDEX "CreatorStoreProduct_creatorId_active_sortOrder_idx" ON "CreatorStoreProduct"("creatorId", "active", "sortOrder");

CREATE UNIQUE INDEX "CreatorStoreOrder_ledgerTransactionId_key" ON "CreatorStoreOrder"("ledgerTransactionId");
CREATE INDEX "CreatorStoreOrder_creatorId_createdAt_idx" ON "CreatorStoreOrder"("creatorId", "createdAt");
CREATE INDEX "CreatorStoreOrder_buyerId_createdAt_idx" ON "CreatorStoreOrder"("buyerId", "createdAt");
CREATE INDEX "CreatorStoreOrder_productId_createdAt_idx" ON "CreatorStoreOrder"("productId", "createdAt");

CREATE UNIQUE INDEX "CreatorSupportTip_ledgerTransactionId_key" ON "CreatorSupportTip"("ledgerTransactionId");
CREATE INDEX "CreatorSupportTip_creatorId_isPublic_hiddenByCreator_createdAt_idx" ON "CreatorSupportTip"("creatorId", "isPublic", "hiddenByCreator", "createdAt");
CREATE INDEX "CreatorSupportTip_supporterId_createdAt_idx" ON "CreatorSupportTip"("supporterId", "createdAt");

CREATE UNIQUE INDEX "PriorityReviewPass_ledgerTransactionId_key" ON "PriorityReviewPass"("ledgerTransactionId");
CREATE INDEX "PriorityReviewPass_payerId_createdAt_idx" ON "PriorityReviewPass"("payerId", "createdAt");
CREATE INDEX "PriorityReviewPass_campaignId_idx" ON "PriorityReviewPass"("campaignId");
CREATE INDEX "PriorityReviewPass_eventId_idx" ON "PriorityReviewPass"("eventId");

CREATE UNIQUE INDEX "PartnershipAgreement_inquiryId_key" ON "PartnershipAgreement"("inquiryId");
CREATE UNIQUE INDEX "PartnershipAgreement_brandSignTokenHash_key" ON "PartnershipAgreement"("brandSignTokenHash");
CREATE INDEX "PartnershipAgreement_creatorId_status_updatedAt_idx" ON "PartnershipAgreement"("creatorId", "status", "updatedAt");

CREATE INDEX "Campaign_state_priorityReviewAt_idx" ON "Campaign"("state", "priorityReviewAt");
CREATE INDEX "Event_state_priorityReviewAt_idx" ON "Event"("state", "priorityReviewAt");

ALTER TABLE "WorkspaceSubscription"
    ADD CONSTRAINT "WorkspaceSubscription_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignFeaturedBoost"
    ADD CONSTRAINT "CampaignFeaturedBoost_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignFeaturedBoost"
    ADD CONSTRAINT "CampaignFeaturedBoost_advertiserId_fkey"
    FOREIGN KEY ("advertiserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CreatorStoreProduct"
    ADD CONSTRAINT "CreatorStoreProduct_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreatorStoreOrder"
    ADD CONSTRAINT "CreatorStoreOrder_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "CreatorStoreProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CreatorStoreOrder"
    ADD CONSTRAINT "CreatorStoreOrder_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CreatorStoreOrder"
    ADD CONSTRAINT "CreatorStoreOrder_buyerId_fkey"
    FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CreatorSupportTip"
    ADD CONSTRAINT "CreatorSupportTip_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CreatorSupportTip"
    ADD CONSTRAINT "CreatorSupportTip_supporterId_fkey"
    FOREIGN KEY ("supporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PriorityReviewPass"
    ADD CONSTRAINT "PriorityReviewPass_payerId_fkey"
    FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PriorityReviewPass"
    ADD CONSTRAINT "PriorityReviewPass_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PriorityReviewPass"
    ADD CONSTRAINT "PriorityReviewPass_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PartnershipAgreement"
    ADD CONSTRAINT "PartnershipAgreement_inquiryId_fkey"
    FOREIGN KEY ("inquiryId") REFERENCES "BrandInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PartnershipAgreement"
    ADD CONSTRAINT "PartnershipAgreement_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
