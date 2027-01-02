-- Pass 29: Creator Pro Subscription, Annual SaaS Billing & White-Label Themes,
-- Deal Room Partnership Escrow (92/8), Creator Spotlight Boosts,
-- Verified Brand KYB Seal (4-Eyes MFA), Store Promo Codes, and Event Co-Hosts.
-- Forward-only SQL migration #28 (83 -> 89 models). Zero modification to finalized economic history.

-- 1. Extend WorkspaceSubscription with Annual Billing Cycle & White-Label Theme Studio
ALTER TABLE "WorkspaceSubscription"
  ADD COLUMN "billingCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
  ADD COLUMN "whiteLabelTheme" TEXT NOT NULL DEFAULT 'obsidian_gold',
  ADD COLUMN "hideRuvoraFooter" BOOLEAN NOT NULL DEFAULT false;

-- 2. Extend CreatorStoreOrder and CreatorSupportTip with Promo Code & Exact Fee Bps tracking
ALTER TABLE "CreatorStoreOrder"
  ADD COLUMN "promoCodeId" TEXT,
  ADD COLUMN "discountMinor" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "platformFeeBps" INTEGER NOT NULL DEFAULT 500;

ALTER TABLE "CreatorSupportTip"
  ADD COLUMN "platformFeeBps" INTEGER NOT NULL DEFAULT 500;

-- 3. Creator Pro Subscription (84th model)
CREATE TABLE "CreatorSubscription" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "planCode" TEXT NOT NULL DEFAULT 'FREE',
  "billingCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "feeMinor" BIGINT NOT NULL DEFAULT 0,
  "currentPeriodKey" TEXT NOT NULL,
  "currentPeriodStart" TIMESTAMP(3) NOT NULL,
  "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
  "mediaKitTheme" TEXT NOT NULL DEFAULT 'obsidian_gold',
  "hideRuvoraFooter" BOOLEAN NOT NULL DEFAULT false,
  "lastLedgerTransactionId" TEXT,
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorSubscription_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorSubscription_fee_nonneg" CHECK ("feeMinor" >= 0),
  CONSTRAINT "CreatorSubscription_plan_valid" CHECK ("planCode" IN ('FREE', 'CREATOR_PRO')),
  CONSTRAINT "CreatorSubscription_cycle_valid" CHECK ("billingCycle" IN ('MONTHLY', 'ANNUAL'))
);

CREATE UNIQUE INDEX "CreatorSubscription_userId_key" ON "CreatorSubscription"("userId");
CREATE INDEX "CreatorSubscription_planCode_status_idx" ON "CreatorSubscription"("planCode", "status");

ALTER TABLE "CreatorSubscription"
  ADD CONSTRAINT "CreatorSubscription_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Deal Room Partnership Escrow (85th model — 92% Creator / 8% Platform, 0 RU/XP)
CREATE TABLE "PartnershipEscrow" (
  "id" TEXT NOT NULL,
  "agreementId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "brandOwnerId" TEXT NOT NULL,
  "grossMinor" BIGINT NOT NULL,
  "platformFeeBps" INTEGER NOT NULL DEFAULT 800,
  "platformFeeMinor" BIGINT NOT NULL,
  "creatorNetMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "status" TEXT NOT NULL DEFAULT 'FUNDED',
  "deliverableUrl" TEXT,
  "deliverablePrecheckScore" INTEGER,
  "deliverableNote" TEXT NOT NULL DEFAULT '',
  "deliverableSubmittedAt" TIMESTAMP(3),
  "fundLedgerTransactionId" TEXT NOT NULL,
  "settlementLedgerTransactionId" TEXT,
  "settledAt" TIMESTAMP(3),
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PartnershipEscrow_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PartnershipEscrow_no_self_funding" CHECK ("creatorId" <> "brandOwnerId"),
  CONSTRAINT "PartnershipEscrow_amounts_exact" CHECK (
    "grossMinor" > 0
    AND "platformFeeMinor" >= 0
    AND "creatorNetMinor" > 0
    AND "platformFeeMinor" + "creatorNetMinor" = "grossMinor"
  ),
  CONSTRAINT "PartnershipEscrow_status_valid" CHECK (
    "status" IN ('FUNDED', 'DELIVERABLE_SUBMITTED', 'RELEASED', 'REFUNDED')
  )
);

CREATE UNIQUE INDEX "PartnershipEscrow_agreementId_key" ON "PartnershipEscrow"("agreementId");
CREATE UNIQUE INDEX "PartnershipEscrow_fundLedgerTransactionId_key" ON "PartnershipEscrow"("fundLedgerTransactionId");
CREATE UNIQUE INDEX "PartnershipEscrow_settlementLedgerTransactionId_key" ON "PartnershipEscrow"("settlementLedgerTransactionId");
CREATE INDEX "PartnershipEscrow_creatorId_status_createdAt_idx" ON "PartnershipEscrow"("creatorId", "status", "createdAt");
CREATE INDEX "PartnershipEscrow_brandOwnerId_status_createdAt_idx" ON "PartnershipEscrow"("brandOwnerId", "status", "createdAt");

ALTER TABLE "PartnershipEscrow"
  ADD CONSTRAINT "PartnershipEscrow_agreementId_fkey"
  FOREIGN KEY ("agreementId") REFERENCES "PartnershipAgreement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PartnershipEscrow"
  ADD CONSTRAINT "PartnershipEscrow_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartnershipEscrow"
  ADD CONSTRAINT "PartnershipEscrow_brandOwnerId_fkey"
  FOREIGN KEY ("brandOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Creator Spotlight Boost on /creators Directory (86th model)
CREATE TABLE "CreatorSpotlightBoost" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "durationDays" INTEGER NOT NULL,
  "feeMinor" BIGINT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "ledgerTransactionId" TEXT NOT NULL,
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreatorSpotlightBoost_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorSpotlightBoost_fee_positive" CHECK ("feeMinor" > 0),
  CONSTRAINT "CreatorSpotlightBoost_duration_valid" CHECK ("durationDays" IN (7, 14, 30))
);

CREATE UNIQUE INDEX "CreatorSpotlightBoost_ledgerTransactionId_key" ON "CreatorSpotlightBoost"("ledgerTransactionId");
CREATE INDEX "CreatorSpotlightBoost_status_endsAt_idx" ON "CreatorSpotlightBoost"("status", "endsAt");
CREATE INDEX "CreatorSpotlightBoost_creatorId_status_endsAt_idx" ON "CreatorSpotlightBoost"("creatorId", "status", "endsAt");

ALTER TABLE "CreatorSpotlightBoost"
  ADD CONSTRAINT "CreatorSpotlightBoost_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Verified Brand / Agency KYB Seal with 4-Eyes MFA Review (87th model)
CREATE TABLE "WorkspaceVerifiedBadge" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "legalName" TEXT NOT NULL,
  "registrationRef" TEXT NOT NULL,
  "websiteUrl" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  "feeMinor" BIGINT NOT NULL,
  "feeLedgerTransactionId" TEXT NOT NULL,
  "refundLedgerTransactionId" TEXT,
  "firstApproverId" TEXT,
  "firstApprovedAt" TIMESTAMP(3),
  "secondApproverId" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "reviewNote" TEXT NOT NULL DEFAULT '',
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkspaceVerifiedBadge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkspaceVerifiedBadge_fee_positive" CHECK ("feeMinor" > 0),
  CONSTRAINT "WorkspaceVerifiedBadge_four_eyes_distinct" CHECK (
    "firstApproverId" IS NULL OR "secondApproverId" IS NULL OR "firstApproverId" <> "secondApproverId"
  ),
  CONSTRAINT "WorkspaceVerifiedBadge_status_valid" CHECK (
    "status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REVOKED')
  )
);

CREATE UNIQUE INDEX "WorkspaceVerifiedBadge_ownerId_key" ON "WorkspaceVerifiedBadge"("ownerId");
CREATE UNIQUE INDEX "WorkspaceVerifiedBadge_feeLedgerTransactionId_key" ON "WorkspaceVerifiedBadge"("feeLedgerTransactionId");
CREATE UNIQUE INDEX "WorkspaceVerifiedBadge_refundLedgerTransactionId_key" ON "WorkspaceVerifiedBadge"("refundLedgerTransactionId");
CREATE INDEX "WorkspaceVerifiedBadge_status_expiresAt_idx" ON "WorkspaceVerifiedBadge"("status", "expiresAt");

ALTER TABLE "WorkspaceVerifiedBadge"
  ADD CONSTRAINT "WorkspaceVerifiedBadge_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkspaceVerifiedBadge"
  ADD CONSTRAINT "WorkspaceVerifiedBadge_firstApproverId_fkey"
  FOREIGN KEY ("firstApproverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceVerifiedBadge"
  ADD CONSTRAINT "WorkspaceVerifiedBadge_secondApproverId_fkey"
  FOREIGN KEY ("secondApproverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7. Creator Storefront Promo Codes (88th model)
CREATE TABLE "StorePromoCode" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "discountType" TEXT NOT NULL,
  "discountValue" INTEGER NOT NULL,
  "maxUses" INTEGER NOT NULL DEFAULT 50,
  "usesCount" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StorePromoCode_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StorePromoCode_type_valid" CHECK ("discountType" IN ('PERCENT', 'FIXED_MINOR')),
  CONSTRAINT "StorePromoCode_uses_bounded" CHECK ("usesCount" >= 0 AND "maxUses" >= 1 AND "usesCount" <= "maxUses")
);

CREATE UNIQUE INDEX "StorePromoCode_creatorId_code_key" ON "StorePromoCode"("creatorId", "code");
CREATE INDEX "StorePromoCode_creatorId_active_idx" ON "StorePromoCode"("creatorId", "active");

ALTER TABLE "StorePromoCode"
  ADD CONSTRAINT "StorePromoCode_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreatorStoreOrder"
  ADD CONSTRAINT "CreatorStoreOrder_promoCodeId_fkey"
  FOREIGN KEY ("promoCodeId") REFERENCES "StorePromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "CreatorStoreOrder_promoCodeId_idx" ON "CreatorStoreOrder"("promoCodeId");

-- 8. Sponsored Event Co-Hosting (89th model — P1 Roadmap)
CREATE TABLE "EventCoHost" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "invitedById" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'CO_HOST',
  "status" TEXT NOT NULL DEFAULT 'INVITED',
  "note" TEXT NOT NULL DEFAULT '',
  "respondedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventCoHost_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EventCoHost_role_valid" CHECK ("role" IN ('CO_HOST', 'PROMOTER')),
  CONSTRAINT "EventCoHost_status_valid" CHECK ("status" IN ('INVITED', 'ACCEPTED', 'DECLINED', 'REVOKED'))
);

CREATE UNIQUE INDEX "EventCoHost_eventId_creatorId_key" ON "EventCoHost"("eventId", "creatorId");
CREATE INDEX "EventCoHost_creatorId_status_idx" ON "EventCoHost"("creatorId", "status");
CREATE INDEX "EventCoHost_eventId_status_idx" ON "EventCoHost"("eventId", "status");

ALTER TABLE "EventCoHost"
  ADD CONSTRAINT "EventCoHost_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventCoHost"
  ADD CONSTRAINT "EventCoHost_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventCoHost"
  ADD CONSTRAINT "EventCoHost_invitedById_fkey"
  FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
