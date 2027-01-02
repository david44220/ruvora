-- Pass 30: Creator Club Memberships, Storefront Bundles, Multi-Milestone Deal Escrow,
-- UGC Paid-Media Usage Rights Licenses, Booking Calendar Slots, Deal Escrow Disputes (4-Eyes MFA),
-- Private Expirable Media Kit Links, Anti-Hijack Email Change, Scoped Workspace REST API Keys &
-- Immutable Versioned Terms Consent Ledger.
-- Forward-only SQL migration #29 (89 -> 100 models). Zero modification to finalized economic history.

-- 1. CreatorMembershipTier (90th model — max 3 active per creator, €3–€199/mo, 0 RU / 0 XP)
CREATE TABLE "CreatorMembershipTier" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "monthlyPriceMinor" BIGINT NOT NULL,
  "perksJson" JSONB NOT NULL,
  "exclusiveResourceUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorMembershipTier_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorMembershipTier_price_bounds" CHECK ("monthlyPriceMinor" >= 300 AND "monthlyPriceMinor" <= 19900)
);

CREATE UNIQUE INDEX "CreatorMembershipTier_creatorId_slug_key" ON "CreatorMembershipTier"("creatorId", "slug");
CREATE INDEX "CreatorMembershipTier_creatorId_isActive_idx" ON "CreatorMembershipTier"("creatorId", "isActive");

ALTER TABLE "CreatorMembershipTier"
  ADD CONSTRAINT "CreatorMembershipTier_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. CreatorMembershipSubscription (91st model — exact 95/5 or 97/3 Creator Pro split, anti-self-subscribe)
CREATE TABLE "CreatorMembershipSubscription" (
  "id" TEXT NOT NULL,
  "tierId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "currentPeriodKey" TEXT NOT NULL,
  "monthlyGrossMinor" BIGINT NOT NULL,
  "platformFeeBps" INTEGER NOT NULL DEFAULT 500,
  "platformFeeMinor" BIGINT NOT NULL,
  "creatorNetMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "paymentSource" TEXT NOT NULL,
  "ledgerTransactionId" TEXT NOT NULL,
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
  "canceledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorMembershipSubscription_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorMembershipSubscription_no_self" CHECK ("creatorId" <> "memberId"),
  CONSTRAINT "CreatorMembershipSubscription_amounts_exact" CHECK (
    "monthlyGrossMinor" >= 300
    AND "platformFeeMinor" >= 0
    AND "creatorNetMinor" > 0
    AND "platformFeeMinor" + "creatorNetMinor" = "monthlyGrossMinor"
  ),
  CONSTRAINT "CreatorMembershipSubscription_status_valid" CHECK ("status" IN ('ACTIVE', 'CANCELED'))
);

CREATE UNIQUE INDEX "CreatorMembershipSubscription_ledgerTransactionId_key" ON "CreatorMembershipSubscription"("ledgerTransactionId");
CREATE UNIQUE INDEX "CreatorMembershipSubscription_tierId_memberId_key" ON "CreatorMembershipSubscription"("tierId", "memberId");
CREATE INDEX "CreatorMembershipSubscription_creatorId_status_idx" ON "CreatorMembershipSubscription"("creatorId", "status");
CREATE INDEX "CreatorMembershipSubscription_memberId_status_idx" ON "CreatorMembershipSubscription"("memberId", "status");

ALTER TABLE "CreatorMembershipSubscription"
  ADD CONSTRAINT "CreatorMembershipSubscription_tierId_fkey"
  FOREIGN KEY ("tierId") REFERENCES "CreatorMembershipTier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreatorMembershipSubscription"
  ADD CONSTRAINT "CreatorMembershipSubscription_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreatorMembershipSubscription"
  ADD CONSTRAINT "CreatorMembershipSubscription_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. CreatorStoreBundle (92nd model — 2 to 5 digital products, 15%–40% discount, €2.00 floor)
CREATE TABLE "CreatorStoreBundle" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "productIdsJson" JSONB NOT NULL,
  "discountPct" INTEGER NOT NULL,
  "bundlePriceMinor" BIGINT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "salesCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorStoreBundle_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorStoreBundle_discount_bounds" CHECK ("discountPct" >= 15 AND "discountPct" <= 40),
  CONSTRAINT "CreatorStoreBundle_price_floor" CHECK ("bundlePriceMinor" >= 200)
);

CREATE UNIQUE INDEX "CreatorStoreBundle_creatorId_slug_key" ON "CreatorStoreBundle"("creatorId", "slug");
CREATE INDEX "CreatorStoreBundle_creatorId_isActive_idx" ON "CreatorStoreBundle"("creatorId", "isActive");

ALTER TABLE "CreatorStoreBundle"
  ADD CONSTRAINT "CreatorStoreBundle_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Extend CreatorStoreOrder with nullable bundleId FK
ALTER TABLE "CreatorStoreOrder" ADD COLUMN "bundleId" TEXT;
CREATE INDEX "CreatorStoreOrder_bundleId_idx" ON "CreatorStoreOrder"("bundleId");
ALTER TABLE "CreatorStoreOrder"
  ADD CONSTRAINT "CreatorStoreOrder_bundleId_fkey"
  FOREIGN KEY ("bundleId") REFERENCES "CreatorStoreBundle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. PartnershipEscrowMilestone (93rd model — 2 to 4 milestones, exact BigInt conservation)
CREATE TABLE "PartnershipEscrowMilestone" (
  "id" TEXT NOT NULL,
  "escrowId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "deliverableUrl" TEXT,
  "deliverableNote" TEXT NOT NULL DEFAULT '',
  "ugcPrecheckScore" INTEGER,
  "deliverableSubmittedAt" TIMESTAMP(3),
  "releaseLedgerTxId" TEXT,
  "refundLedgerTxId" TEXT,
  "creatorNetMinor" BIGINT NOT NULL DEFAULT 0,
  "platformFeeMinor" BIGINT NOT NULL DEFAULT 0,
  "settledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PartnershipEscrowMilestone_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PartnershipEscrowMilestone_amount_pos" CHECK ("amountMinor" > 0),
  CONSTRAINT "PartnershipEscrowMilestone_seq_bounds" CHECK ("sequence" >= 1 AND "sequence" <= 4),
  CONSTRAINT "PartnershipEscrowMilestone_status_valid" CHECK (
    "status" IN ('PENDING', 'DELIVERABLE_SUBMITTED', 'RELEASED', 'REFUNDED')
  )
);

CREATE UNIQUE INDEX "PartnershipEscrowMilestone_escrowId_sequence_key" ON "PartnershipEscrowMilestone"("escrowId", "sequence");
CREATE UNIQUE INDEX "PartnershipEscrowMilestone_releaseLedgerTxId_key" ON "PartnershipEscrowMilestone"("releaseLedgerTxId");
CREATE UNIQUE INDEX "PartnershipEscrowMilestone_refundLedgerTxId_key" ON "PartnershipEscrowMilestone"("refundLedgerTxId");
CREATE INDEX "PartnershipEscrowMilestone_escrowId_status_idx" ON "PartnershipEscrowMilestone"("escrowId", "status");

ALTER TABLE "PartnershipEscrowMilestone"
  ADD CONSTRAINT "PartnershipEscrowMilestone_escrowId_fkey"
  FOREIGN KEY ("escrowId") REFERENCES "PartnershipEscrow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. UgcUsageRightsLicense (94th model — Paid-Media / Whitelisting 92% creator / 8% platform, 24th schema)
CREATE TABLE "UgcUsageRightsLicense" (
  "id" TEXT NOT NULL,
  "agreementId" TEXT,
  "creatorId" TEXT NOT NULL,
  "brandUserId" TEXT NOT NULL,
  "workspaceOwnerId" TEXT NOT NULL,
  "assetTitle" TEXT NOT NULL,
  "assetUrl" TEXT NOT NULL,
  "durationDays" INTEGER NOT NULL,
  "territory" TEXT NOT NULL DEFAULT 'Worldwide',
  "channelsJson" JSONB NOT NULL,
  "grossMinor" BIGINT NOT NULL,
  "platformFeeBps" INTEGER NOT NULL DEFAULT 800,
  "platformFeeMinor" BIGINT NOT NULL,
  "creatorNetMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'EUR',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "paymentSource" TEXT NOT NULL,
  "ledgerTransactionId" TEXT NOT NULL,
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UgcUsageRightsLicense_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UgcUsageRightsLicense_no_self" CHECK ("creatorId" <> "brandUserId"),
  CONSTRAINT "UgcUsageRightsLicense_duration_valid" CHECK ("durationDays" IN (30, 90, 365)),
  CONSTRAINT "UgcUsageRightsLicense_amounts_exact" CHECK (
    "grossMinor" >= 2500
    AND "grossMinor" <= 2500000
    AND "platformFeeMinor" >= 0
    AND "creatorNetMinor" > 0
    AND "platformFeeMinor" + "creatorNetMinor" = "grossMinor"
  ),
  CONSTRAINT "UgcUsageRightsLicense_status_valid" CHECK ("status" IN ('ACTIVE', 'EXPIRED', 'REVOKED'))
);

CREATE UNIQUE INDEX "UgcUsageRightsLicense_ledgerTransactionId_key" ON "UgcUsageRightsLicense"("ledgerTransactionId");
CREATE INDEX "UgcUsageRightsLicense_creatorId_status_createdAt_idx" ON "UgcUsageRightsLicense"("creatorId", "status", "createdAt");
CREATE INDEX "UgcUsageRightsLicense_workspaceOwnerId_status_createdAt_idx" ON "UgcUsageRightsLicense"("workspaceOwnerId", "status", "createdAt");
CREATE INDEX "UgcUsageRightsLicense_agreementId_idx" ON "UgcUsageRightsLicense"("agreementId");

ALTER TABLE "UgcUsageRightsLicense"
  ADD CONSTRAINT "UgcUsageRightsLicense_agreementId_fkey"
  FOREIGN KEY ("agreementId") REFERENCES "PartnershipAgreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "UgcUsageRightsLicense"
  ADD CONSTRAINT "UgcUsageRightsLicense_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UgcUsageRightsLicense"
  ADD CONSTRAINT "UgcUsageRightsLicense_brandUserId_fkey"
  FOREIGN KEY ("brandUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UgcUsageRightsLicense"
  ADD CONSTRAINT "UgcUsageRightsLicense_workspaceOwnerId_fkey"
  FOREIGN KEY ("workspaceOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. CreatorBookingSlot (95th model — sponsorable monthly calendar slots, 0 EUR / 0 RU)
CREATE TABLE "CreatorBookingSlot" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "monthKey" TEXT NOT NULL,
  "slotLabel" TEXT NOT NULL,
  "formatTitle" TEXT NOT NULL,
  "indicativeMinor" BIGINT NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "inquiryId" TEXT,
  "bookedByName" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorBookingSlot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorBookingSlot_indicative_nonneg" CHECK ("indicativeMinor" >= 0),
  CONSTRAINT "CreatorBookingSlot_status_valid" CHECK ("status" IN ('OPEN', 'REQUESTED', 'BOOKED', 'CLOSED'))
);

CREATE INDEX "CreatorBookingSlot_creatorId_status_monthKey_idx" ON "CreatorBookingSlot"("creatorId", "status", "monthKey");

ALTER TABLE "CreatorBookingSlot"
  ADD CONSTRAINT "CreatorBookingSlot_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 7. DealEscrowDispute (96th model — strict 4-Eyes MFA independent admin arbitration)
CREATE TABLE "DealEscrowDispute" (
  "id" TEXT NOT NULL,
  "escrowId" TEXT NOT NULL,
  "openedByUserId" TEXT NOT NULL,
  "openedByRole" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "evidenceUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "resolutionMode" TEXT,
  "creatorShareBps" INTEGER,
  "firstAdminId" TEXT,
  "firstAdminNote" TEXT NOT NULL DEFAULT '',
  "firstApprovedAt" TIMESTAMP(3),
  "secondAdminId" TEXT,
  "secondAdminNote" TEXT NOT NULL DEFAULT '',
  "resolvedAt" TIMESTAMP(3),
  "resolutionLedgerTx" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DealEscrowDispute_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DealEscrowDispute_role_valid" CHECK ("openedByRole" IN ('CREATOR', 'BRAND')),
  CONSTRAINT "DealEscrowDispute_status_valid" CHECK ("status" IN ('OPEN', 'FIRST_APPROVED', 'RESOLVED', 'DISMISSED')),
  CONSTRAINT "DealEscrowDispute_share_bounds" CHECK ("creatorShareBps" IS NULL OR ("creatorShareBps" >= 0 AND "creatorShareBps" <= 10000)),
  CONSTRAINT "DealEscrowDispute_four_eyes" CHECK ("firstAdminId" IS NULL OR "secondAdminId" IS NULL OR "firstAdminId" <> "secondAdminId")
);

CREATE UNIQUE INDEX "DealEscrowDispute_escrowId_key" ON "DealEscrowDispute"("escrowId");
CREATE UNIQUE INDEX "DealEscrowDispute_resolutionLedgerTx_key" ON "DealEscrowDispute"("resolutionLedgerTx");
CREATE INDEX "DealEscrowDispute_status_createdAt_idx" ON "DealEscrowDispute"("status", "createdAt");

ALTER TABLE "DealEscrowDispute"
  ADD CONSTRAINT "DealEscrowDispute_escrowId_fkey"
  FOREIGN KEY ("escrowId") REFERENCES "PartnershipEscrow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DealEscrowDispute"
  ADD CONSTRAINT "DealEscrowDispute_openedByUserId_fkey"
  FOREIGN KEY ("openedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DealEscrowDispute"
  ADD CONSTRAINT "DealEscrowDispute_firstAdminId_fkey"
  FOREIGN KEY ("firstAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DealEscrowDispute"
  ADD CONSTRAINT "DealEscrowDispute_secondAdminId_fkey"
  FOREIGN KEY ("secondAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 8. MediaKitAccessLink (97th model — expirable private Media Kit token + optional 6-digit PIN)
CREATE TABLE "MediaKitAccessLink" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "pinHash" TEXT,
  "showDetailedRates" BOOLEAN NOT NULL DEFAULT true,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "lastViewedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MediaKitAccessLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MediaKitAccessLink_tokenHash_key" ON "MediaKitAccessLink"("tokenHash");
CREATE INDEX "MediaKitAccessLink_creatorId_revokedAt_expiresAt_idx" ON "MediaKitAccessLink"("creatorId", "revokedAt", "expiresAt");

ALTER TABLE "MediaKitAccessLink"
  ADD CONSTRAINT "MediaKitAccessLink_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 9. PendingEmailChange (98th model — dual-token anti-hijack email change + Safe-GET cancel)
CREATE TABLE "PendingEmailChange" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "oldEmail" TEXT NOT NULL,
  "newEmail" TEXT NOT NULL,
  "confirmTokenHash" TEXT NOT NULL,
  "cancelTokenHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "canceledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PendingEmailChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PendingEmailChange_status_valid" CHECK ("status" IN ('PENDING', 'CONFIRMED', 'CANCELED', 'EXPIRED'))
);

CREATE UNIQUE INDEX "PendingEmailChange_confirmTokenHash_key" ON "PendingEmailChange"("confirmTokenHash");
CREATE UNIQUE INDEX "PendingEmailChange_cancelTokenHash_key" ON "PendingEmailChange"("cancelTokenHash");
CREATE INDEX "PendingEmailChange_userId_status_expiresAt_idx" ON "PendingEmailChange"("userId", "status", "expiresAt");

ALTER TABLE "PendingEmailChange"
  ADD CONSTRAINT "PendingEmailChange_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 10. WorkspaceApiKey (99th model — scoped read-only Bearer REST API keys + CIDR + expiry)
CREATE TABLE "WorkspaceApiKey" (
  "id" TEXT NOT NULL,
  "workspaceOwnerId" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "keyPrefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "scopesJson" JSONB NOT NULL,
  "allowedCidrs" TEXT NOT NULL DEFAULT '',
  "expiresAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3),
  "useCount" INTEGER NOT NULL DEFAULT 0,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkspaceApiKey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkspaceApiKey_keyHash_key" ON "WorkspaceApiKey"("keyHash");
CREATE INDEX "WorkspaceApiKey_workspaceOwnerId_revokedAt_idx" ON "WorkspaceApiKey"("workspaceOwnerId", "revokedAt");

ALTER TABLE "WorkspaceApiKey"
  ADD CONSTRAINT "WorkspaceApiKey_workspaceOwnerId_fkey"
  FOREIGN KEY ("workspaceOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkspaceApiKey"
  ADD CONSTRAINT "WorkspaceApiKey_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 11. TermsConsentRecord (100th model — immutable versioned commercial consent SHA-256 ledger)
CREATE TABLE "TermsConsentRecord" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "contextKind" TEXT NOT NULL,
  "termsVersion" TEXT NOT NULL,
  "termsHashSha256" TEXT NOT NULL,
  "referenceId" TEXT,
  "ipSubnetHash" TEXT NOT NULL DEFAULT '',
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TermsConsentRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TermsConsentRecord_userId_contextKind_acceptedAt_idx" ON "TermsConsentRecord"("userId", "contextKind", "acceptedAt");

ALTER TABLE "TermsConsentRecord"
  ADD CONSTRAINT "TermsConsentRecord_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
