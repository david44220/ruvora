import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { canonicalizeJson } from "../lib/pass18";
import { atomic, db, jsonValue } from "./db";
import { assert } from "./errors";
import { verifyPassword, hashPassword } from "./security/password";
import { tokenDigest } from "./auth";
import { assertNotTravelLocked } from "./security/pass25-primitives";

const anonymizeSchema = z
  .object({
    password: z.string().min(1).max(200),
    confirmation: z.literal("ANONYMIZE_MY_ACCOUNT"),
  })
  .strict();

/**
 * GDPR Article 20 Data Portability export.
 * Returns all user-owned records while excluding password hashes, TOTP secrets,
 * recovery code digests, and session bearer hashes.
 */
export async function exportUserGdprData(user: User) {
  const [
    profile,
    sessions,
    activities,
    ledgerEntries,
    promoCodes,
    questClaims,
    notifications,
    payouts,
    disputes,
    invitations,
    deliverables,
    passkeys,
    audienceSnapshots,
    showcaseItems,
    profileLinkClicksCount,
    postPlans,
    collections,
    savedCampaigns,
    audienceSubscribersCount,
    ugcMessages,
    audienceBroadcasts,
    brandInquiries,
    creatorGoals,
    creatorShortlists,
    advertiserTemplates,
    campaignShareReports,
    savedOpportunityFilters,
    withdrawalGuard,
    savedPayoutDestinations,
    watchOnlyViewKeys,
    forensicWatermarks,
    trustedDevices,
    mutedCampaigns,
    documentAnchors,
    alertRules,
    campaignTeamNotes,
    workspaceSubscriptions,
    featuredBoosts,
    storeProducts,
    storeOrders,
    supportTips,
    partnershipAgreements,
    creatorSubscriptions,
    partnershipEscrows,
    creatorSpotlightBoosts,
    workspaceVerifiedBadges,
    storePromoCodes,
    eventCoHosts,
    clubTiers,
    clubSubscriptions,
    storeBundles,
    escrowMilestones,
    ugcUsageLicenses,
    bookingSlots,
    escrowDisputes,
    mediaKitAccessLinks,
    pendingEmailChanges,
    workspaceApiKeys,
    termsConsents,
  ] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        displayName: true,
        handle: true,
        roles: true,
        locale: true,
        country: true,
        city: true,
        preferredLanguages: true,
        bio: true,
        category: true,
        socialLinks: true,
        customLinks: true,
        followers: true,
        audienceStatus: true,
        audienceVerifiedAt: true,
        audienceVerifiedPlatform: true,
        audienceVerifiedSource: true,
        autoMonetize: true,
        profileTheme: true,
        directoryOptIn: true,
        leaderboardOptIn: true,
        audienceCaptureEnabled: true,
        audienceCapturePrompt: true,
        spotlightBanner: true,
        serviceOffers: true,
        partnershipAvailability: true,
        notificationPrefs: true,
        kycStatus: true,
        billingEntityName: true,
        vatNumber: true,
        maxConcurrentSessions: true,
        strictUserAgentBinding: true,
        requireNewDeviceStepUp: true,
        passkeyOnlyLogin: true,
        sessionIdleTimeoutMinutes: true,
        mfaLastDrillAt: true,
        travelLockUntil: true,
        travelLockReason: true,
        travelLockLiftAt: true,
        memberAllowedCidrs: true,
        weeklyBriefDigestEnabled: true,
        workspaceWeeklyDigestEnabled: true,
        createdAt: true,
      },
    }),
    db.session.findMany({
      where: { userId: user.id },
      select: { id: true, createdAt: true, authenticatedAt: true, expiresAt: true },
    }),
    db.activity.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        campaignId: true,
        type: true,
        state: true,
        billableMinor: true,
        abVariantId: true,
        promoCodeUsed: true,
        createdAt: true,
        validatedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
    db.ledgerEntry.findMany({
      where: { accountId: `user:${user.id}` },
      include: {
        transaction: { select: { id: true, kind: true, description: true, createdAt: true } },
      },
      orderBy: { transaction: { createdAt: "desc" } },
      take: 1000,
    }),
    db.promoCode.findMany({
      where: { creatorId: user.id },
      select: { code: true, campaignId: true, usesCount: true, createdAt: true },
    }),
    db.questClaim.findMany({
      where: { userId: user.id },
      select: { questCode: true, xpAwarded: true, claimedAt: true },
    }),
    db.notification.findMany({
      where: { userId: user.id },
      select: { id: true, kind: true, titleKey: true, createdAt: true, readAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    db.payoutRequest.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        amountMinor: true,
        currency: true,
        state: true,
        destinationSummary: true,
        createdAt: true,
        settledAt: true,
      },
    }),
    db.activityDispute.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        activityId: true,
        reason: true,
        state: true,
        createdAt: true,
        resolvedAt: true,
      },
    }),
    db.campaignInvitation.findMany({
      where: { creatorId: user.id },
      select: { id: true, campaignId: true, state: true, createdAt: true, respondedAt: true },
    }),
    db.ugcDeliverable.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        campaignId: true,
        state: true,
        pitch: true,
        draftUrl: true,
        createdAt: true,
      },
    }),
    db.passkeyCredential.findMany({
      where: { userId: user.id },
      select: { id: true, label: true, createdAt: true, lastUsedAt: true },
    }),
    db.audienceVerificationSnapshot.findMany({
      where: { userId: user.id },
      orderBy: { verifiedAt: "desc" },
    }),
    db.creatorShowcaseItem.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        campaignId: true,
        collectionName: true,
        creatorNote: true,
        pinned: true,
        createdAt: true,
      },
    }),
    db.profileLinkClick.count({
      where: { userId: user.id },
    }),
    db.creatorPostPlan.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        campaignId: true,
        socialChannel: true,
        title: true,
        scheduledFor: true,
        status: true,
        note: true,
        publishedAt: true,
        createdAt: true,
      },
      orderBy: { scheduledFor: "desc" },
    }),
    db.creatorCollection.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        theme: true,
        published: true,
        viewsCount: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    db.savedCampaign.findMany({
      where: { userId: user.id },
      select: { campaignId: true, privateNote: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    db.audienceSubscriber.count({
      where: { creatorId: user.id, status: "CONFIRMED" },
    }),
    db.ugcMessage.findMany({
      where: { authorId: user.id },
      select: { id: true, deliverableId: true, authorRole: true, body: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    db.audienceBroadcast.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        campaignId: true,
        collectionId: true,
        subject: true,
        recipientCount: true,
        queuedCount: true,
        status: true,
        sourceFilter: true,
        scheduledFor: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.brandInquiry.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        brandName: true,
        network: true,
        budgetRange: true,
        status: true,
        agreedEstimateLabel: true,
        followUpAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorGoal.findMany({
      where: { userId: user.id },
      select: {
        periodMonth: true,
        clicksTarget: true,
        postsTarget: true,
        subscribersTarget: true,
        xpMilestoneClaimedAt: true,
      },
      orderBy: { periodMonth: "desc" },
      take: 36,
    }),
    db.creatorShortlist.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        name: true,
        description: true,
        createdAt: true,
        items: { select: { creatorId: true, note: true, createdAt: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.advertiserCampaignTemplate.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        name: true,
        category: true,
        objective: true,
        deliveryMode: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.campaignShareReport.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        campaignId: true,
        label: true,
        tokenPrefix: true,
        includeBudget: true,
        expiresAt: true,
        revokedAt: true,
        viewCount: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.savedOpportunityFilter.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        name: true,
        query: true,
        objective: true,
        deliveryMode: true,
        category: true,
        notifyInApp: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.withdrawalGuard.findUnique({
      where: { userId: user.id },
      select: {
        paused: true,
        dailyLimitMinor: true,
        maxSingleMinor: true,
        blockedStartHourUtc: true,
        blockedEndHourUtc: true,
        allowlistOnly: true,
        pendingEffectiveAt: true,
        updatedAt: true,
      },
    }),
    db.savedPayoutDestination.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        label: true,
        accountMask: true,
        quarantineEndsAt: true,
        revokedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.watchOnlyViewKey.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        label: true,
        keyPrefix: true,
        isCanary: true,
        canaryAutoFreeze: true,
        canaryTrippedCount: true,
        lastTrippedAt: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    db.forensicExportWatermark.findMany({
      where: { userId: user.id },
      select: {
        code: true,
        exportKind: true,
        artifactSha256: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.trustedDevice.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        label: true,
        lastSeenAt: true,
        revokedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.mutedCampaign.findMany({
      where: { userId: user.id },
      select: { campaignId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.documentAnchor.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        label: true,
        category: true,
        fileName: true,
        fileSizeBytes: true,
        sha256Hex: true,
        note: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.userAlertRule.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        name: true,
        metric: true,
        thresholdValue: true,
        channel: true,
        enabled: true,
        lastTriggeredAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.campaignTeamNote.findMany({
      where: { authorId: user.id },
      select: {
        id: true,
        campaignId: true,
        content: true,
        pinned: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.workspaceSubscription.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        planCode: true,
        billingCycle: true,
        status: true,
        monthlyFeeMinor: true,
        currentPeriodKey: true,
        brandLabel: true,
        brandAccentHex: true,
        whiteLabelTheme: true,
        hideRuvoraFooter: true,
        createdAt: true,
      },
    }),
    db.campaignFeaturedBoost.findMany({
      where: { advertiserId: user.id },
      select: {
        id: true,
        campaignId: true,
        durationDays: true,
        feeMinor: true,
        status: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorStoreProduct.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        slug: true,
        title: true,
        kind: true,
        priceMinor: true,
        active: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.creatorStoreOrder.findMany({
      where: { OR: [{ buyerId: user.id }, { creatorId: user.id }] },
      select: {
        id: true,
        productId: true,
        discountMinor: true,
        grossMinor: true,
        platformFeeBps: true,
        platformFeeMinor: true,
        creatorNetMinor: true,
        paymentSource: true,
        buyerNote: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.creatorSupportTip.findMany({
      where: { OR: [{ supporterId: user.id }, { creatorId: user.id }] },
      select: {
        id: true,
        grossMinor: true,
        platformFeeBps: true,
        platformFeeMinor: true,
        creatorNetMinor: true,
        message: true,
        isPublic: true,
        hiddenByCreator: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.partnershipAgreement.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        inquiryId: true,
        title: true,
        status: true,
        termsHashSha256: true,
        creatorSignedAt: true,
        brandSignedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorSubscription.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        planCode: true,
        billingCycle: true,
        status: true,
        feeMinor: true,
        currentPeriodKey: true,
        mediaKitTheme: true,
        hideRuvoraFooter: true,
        createdAt: true,
      },
    }),
    db.partnershipEscrow.findMany({
      where: { OR: [{ creatorId: user.id }, { brandOwnerId: user.id }] },
      select: {
        id: true,
        agreementId: true,
        grossMinor: true,
        platformFeeBps: true,
        platformFeeMinor: true,
        creatorNetMinor: true,
        status: true,
        deliverablePrecheckScore: true,
        settledAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorSpotlightBoost.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        durationDays: true,
        feeMinor: true,
        status: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.workspaceVerifiedBadge.findMany({
      where: { ownerId: user.id },
      select: {
        id: true,
        legalName: true,
        registrationRef: true,
        websiteUrl: true,
        status: true,
        feeMinor: true,
        verifiedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    }),
    db.storePromoCode.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        code: true,
        discountType: true,
        discountValue: true,
        maxUses: true,
        usesCount: true,
        active: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.eventCoHost.findMany({
      where: { OR: [{ creatorId: user.id }, { invitedById: user.id }] },
      select: {
        id: true,
        eventId: true,
        role: true,
        status: true,
        respondedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.creatorMembershipTier.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        slug: true,
        name: true,
        monthlyPriceMinor: true,
        isActive: true,
        createdAt: true,
      },
      take: 20,
    }),
    db.creatorMembershipSubscription.findMany({
      where: { OR: [{ creatorId: user.id }, { memberId: user.id }] },
      select: {
        id: true,
        tierId: true,
        status: true,
        monthlyGrossMinor: true,
        platformFeeMinor: true,
        creatorNetMinor: true,
        currentPeriodKey: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorStoreBundle.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        slug: true,
        title: true,
        discountPct: true,
        bundlePriceMinor: true,
        isActive: true,
        salesCount: true,
        createdAt: true,
      },
      take: 20,
    }),
    db.partnershipEscrowMilestone.findMany({
      where: {
        escrow: { OR: [{ creatorId: user.id }, { brandOwnerId: user.id }] },
      },
      select: {
        id: true,
        escrowId: true,
        sequence: true,
        title: true,
        amountMinor: true,
        status: true,
        settledAt: true,
        createdAt: true,
      },
      take: 100,
    }),
    db.ugcUsageRightsLicense.findMany({
      where: {
        OR: [{ creatorId: user.id }, { brandUserId: user.id }, { workspaceOwnerId: user.id }],
      },
      select: {
        id: true,
        assetTitle: true,
        durationDays: true,
        territory: true,
        grossMinor: true,
        platformFeeMinor: true,
        creatorNetMinor: true,
        status: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.creatorBookingSlot.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        monthKey: true,
        slotLabel: true,
        formatTitle: true,
        indicativeMinor: true,
        status: true,
        createdAt: true,
      },
      take: 50,
    }),
    db.dealEscrowDispute.findMany({
      where: {
        OR: [
          { openedByUserId: user.id },
          { escrow: { OR: [{ creatorId: user.id }, { brandOwnerId: user.id }] } },
        ],
      },
      select: {
        id: true,
        escrowId: true,
        openedByRole: true,
        status: true,
        resolutionMode: true,
        creatorShareBps: true,
        resolvedAt: true,
        createdAt: true,
      },
      take: 50,
    }),
    db.mediaKitAccessLink.findMany({
      where: { creatorId: user.id },
      select: {
        id: true,
        label: true,
        showDetailedRates: true,
        viewCount: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
      take: 50,
    }),
    db.pendingEmailChange.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        newEmail: true,
        status: true,
        expiresAt: true,
        confirmedAt: true,
        canceledAt: true,
        createdAt: true,
      },
      take: 20,
    }),
    db.workspaceApiKey.findMany({
      where: { OR: [{ workspaceOwnerId: user.id }, { createdByUserId: user.id }] },
      select: {
        id: true,
        label: true,
        keyPrefix: true,
        scopesJson: true,
        allowedCidrs: true,
        expiresAt: true,
        lastUsedAt: true,
        useCount: true,
        revokedAt: true,
        createdAt: true,
      },
      take: 50,
    }),
    db.termsConsentRecord.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        contextKind: true,
        termsVersion: true,
        termsHashSha256: true,
        referenceId: true,
        acceptedAt: true,
      },
      orderBy: { acceptedAt: "desc" },
      take: 100,
    }),
  ]);

  const rawBody = jsonValue({
    exportedAt: new Date().toISOString(),
    schemaVersion: "ruvora-gdpr-v1",
    accountingRetentionNotice:
      "Append-only financial ledger records and audit trails are retained in pseudonymized form as required for financial integrity.",
    profile,
    sessions,
    activities,
    ledgerEntries: ledgerEntries.map((e) => ({
      transactionId: e.transaction.id,
      kind: e.transaction.kind,
      amountMinor: e.amountMinor.toString(),
      description: e.transaction.description,
      createdAt: e.transaction.createdAt.toISOString(),
    })),
    promoCodes,
    questClaims,
    notifications,
    payouts,
    disputes,
    invitations,
    deliverables,
    passkeys,
    audienceSnapshots,
    showcaseItems,
    profileLinkClicksCount,
    postPlans,
    collections,
    savedCampaigns,
    audienceSubscribersCount,
    ugcMessages,
    audienceBroadcasts,
    brandInquiries,
    creatorGoals,
    creatorShortlists,
    advertiserTemplates,
    campaignShareReports,
    savedOpportunityFilters,
    withdrawalGuard: withdrawalGuard
      ? {
          ...withdrawalGuard,
          dailyLimitMinor: withdrawalGuard.dailyLimitMinor?.toString() ?? null,
        }
      : null,
    savedPayoutDestinations,
    watchOnlyViewKeys,
    forensicWatermarks,
    trustedDevices,
    mutedCampaigns,
    documentAnchors: documentAnchors.map((a) => ({
      ...a,
      fileSizeBytes: a.fileSizeBytes.toString(),
    })),
    alertRules,
    campaignTeamNotes,
    workspaceSubscriptions: workspaceSubscriptions.map((s) => ({
      ...s,
      monthlyFeeMinor: s.monthlyFeeMinor.toString(),
    })),
    featuredBoosts: featuredBoosts.map((b) => ({
      ...b,
      feeMinor: b.feeMinor.toString(),
    })),
    storeProducts: storeProducts.map((p) => ({
      ...p,
      priceMinor: p.priceMinor.toString(),
    })),
    storeOrders: storeOrders.map((o) => ({
      ...o,
      discountMinor: o.discountMinor.toString(),
      grossMinor: o.grossMinor.toString(),
      platformFeeMinor: o.platformFeeMinor.toString(),
      creatorNetMinor: o.creatorNetMinor.toString(),
    })),
    supportTips: supportTips.map((t) => ({
      ...t,
      grossMinor: t.grossMinor.toString(),
      platformFeeMinor: t.platformFeeMinor.toString(),
      creatorNetMinor: t.creatorNetMinor.toString(),
    })),
    partnershipAgreements,
    creatorSubscriptions: creatorSubscriptions.map((s) => ({
      ...s,
      feeMinor: s.feeMinor.toString(),
    })),
    partnershipEscrows: partnershipEscrows.map((e) => ({
      ...e,
      grossMinor: e.grossMinor.toString(),
      platformFeeMinor: e.platformFeeMinor.toString(),
      creatorNetMinor: e.creatorNetMinor.toString(),
    })),
    creatorSpotlightBoosts: creatorSpotlightBoosts.map((b) => ({
      ...b,
      feeMinor: b.feeMinor.toString(),
    })),
    workspaceVerifiedBadges: workspaceVerifiedBadges.map((b) => ({
      ...b,
      feeMinor: b.feeMinor.toString(),
    })),
    storePromoCodes,
    eventCoHosts,
    clubTiers: clubTiers.map((t) => ({
      ...t,
      monthlyPriceMinor: t.monthlyPriceMinor.toString(),
    })),
    clubSubscriptions: clubSubscriptions.map((s) => ({
      ...s,
      monthlyGrossMinor: s.monthlyGrossMinor.toString(),
      platformFeeMinor: s.platformFeeMinor.toString(),
      creatorNetMinor: s.creatorNetMinor.toString(),
    })),
    storeBundles: storeBundles.map((b) => ({
      ...b,
      bundlePriceMinor: b.bundlePriceMinor.toString(),
    })),
    escrowMilestones: escrowMilestones.map((m) => ({
      ...m,
      amountMinor: m.amountMinor.toString(),
    })),
    ugcUsageLicenses: ugcUsageLicenses.map((l) => ({
      ...l,
      grossMinor: l.grossMinor.toString(),
      platformFeeMinor: l.platformFeeMinor.toString(),
      creatorNetMinor: l.creatorNetMinor.toString(),
    })),
    bookingSlots: bookingSlots.map((s) => ({
      ...s,
      indicativeMinor: s.indicativeMinor.toString(),
    })),
    escrowDisputes,
    mediaKitAccessLinks,
    pendingEmailChanges,
    workspaceApiKeys,
    termsConsents,
  }) as Record<string, unknown>;

  const canonicalPayloadSha256 = createHash("sha256")
    .update(canonicalizeJson(rawBody))
    .digest("hex");

  const recordCounts: Record<string, number> = {
    profile: 1,
    sessions: sessions.length,
    activities: activities.length,
    ledgerEntries: ledgerEntries.length,
    promoCodes: promoCodes.length,
    questClaims: questClaims.length,
    notifications: notifications.length,
    payouts: payouts.length,
    disputes: disputes.length,
    invitations: invitations.length,
    deliverables: deliverables.length,
    passkeys: passkeys.length,
    audienceSnapshots: audienceSnapshots.length,
    showcaseItems: showcaseItems.length,
    profileLinkClicksCount,
    postPlans: postPlans.length,
    collections: collections.length,
    savedCampaigns: savedCampaigns.length,
    audienceSubscribersCount,
    ugcMessages: ugcMessages.length,
    audienceBroadcasts: audienceBroadcasts.length,
    brandInquiries: brandInquiries.length,
    creatorGoals: creatorGoals.length,
    creatorShortlists: creatorShortlists.length,
    advertiserTemplates: advertiserTemplates.length,
    campaignShareReports: campaignShareReports.length,
    savedOpportunityFilters: savedOpportunityFilters.length,
    savedPayoutDestinations: savedPayoutDestinations.length,
    watchOnlyViewKeys: watchOnlyViewKeys.length,
    forensicWatermarks: forensicWatermarks.length,
    trustedDevices: trustedDevices.length,
    mutedCampaigns: mutedCampaigns.length,
    documentAnchors: documentAnchors.length,
    alertRules: alertRules.length,
    campaignTeamNotes: campaignTeamNotes.length,
    workspaceSubscriptions: workspaceSubscriptions.length,
    featuredBoosts: featuredBoosts.length,
    storeProducts: storeProducts.length,
    storeOrders: storeOrders.length,
    supportTips: supportTips.length,
    partnershipAgreements: partnershipAgreements.length,
    creatorSubscriptions: creatorSubscriptions.length,
    partnershipEscrows: partnershipEscrows.length,
    creatorSpotlightBoosts: creatorSpotlightBoosts.length,
    workspaceVerifiedBadges: workspaceVerifiedBadges.length,
    storePromoCodes: storePromoCodes.length,
    eventCoHosts: eventCoHosts.length,
    clubTiers: clubTiers.length,
    clubSubscriptions: clubSubscriptions.length,
    storeBundles: storeBundles.length,
    escrowMilestones: escrowMilestones.length,
    ugcUsageLicenses: ugcUsageLicenses.length,
    bookingSlots: bookingSlots.length,
    escrowDisputes: escrowDisputes.length,
    mediaKitAccessLinks: mediaKitAccessLinks.length,
    pendingEmailChanges: pendingEmailChanges.length,
    workspaceApiKeys: workspaceApiKeys.length,
    termsConsents: termsConsents.length,
  };

  return jsonValue({
    ...rawBody,
    integrity: {
      schema: "ruvora.gdpr_export.v2",
      algorithm: "SHA-256",
      canonicalPayloadSha256,
      recordCounts,
      verificationTarget: "/economy#sha256-verifier",
    },
  });
}

/**
 * GDPR Article 17 Erasure via PII anonymization / crypto-shredding:
 * Scrubs personal identifiers, revokes sessions/share links/passkeys/integrations,
 * and disables login while strictly preserving immutable Ledger, Distribution, and AuditLog history.
 */
export async function anonymizeUserAccount(
  user: User,
  sessionToken: string | undefined,
  input: unknown,
) {
  assert(
    !user.roles.includes("ADMIN"),
    "ADMIN_ANONYMIZATION_FORBIDDEN",
    "Administrator accounts cannot self-anonymize.",
    403,
  );
  const freshTravel = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshTravel, "GDPR_ACCOUNT_ANONYMIZE");
  const value = anonymizeSchema.parse(input);
  assert(
    await verifyPassword(value.password, user.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );
  return atomic(async (tx) => {
    if (user.mfaEnabledAt) {
      assert(
        sessionToken && sessionToken.length <= 128,
        "UNAUTHENTICATED",
        "Sign in to continue.",
        401,
      );
      const session = await tx.session.findUnique({
        where: { tokenHash: tokenDigest(sessionToken) },
      });
      const cutoff = Date.now() - 15 * 60_000;
      assert(
        session &&
          session.userId === user.id &&
          session.expiresAt > new Date() &&
          session.mfaVerifiedAt &&
          session.mfaVerifiedAt.getTime() > cutoff,
        "FRESH_AUTH_REQUIRED",
        "Confirm your authenticator code before anonymizing your account.",
        403,
      );
    }
    const pendingPayout = await tx.payoutRequest.findFirst({
      where: { userId: user.id, state: { in: ["REQUESTED", "PROCESSING"] } },
    });
    assert(
      !pendingPayout,
      "PENDING_PAYOUT_EXISTS",
      "Resolve open payout requests before anonymizing your account.",
      409,
    );
    const activeEscrowDispute = await tx.dealEscrowDispute.findFirst({
      where: {
        status: { in: ["OPEN", "FIRST_APPROVED"] },
        OR: [
          { openedByUserId: user.id },
          { escrow: { OR: [{ creatorId: user.id }, { brandOwnerId: user.id }] } },
        ],
      },
      select: { id: true },
    });
    assert(
      !activeEscrowDispute,
      "ACTIVE_ESCROW_DISPUTE_EXISTS",
      "Resolve open Deal Room escrow disputes before anonymizing your account.",
      409,
    );
    const activeEscrow = await tx.partnershipEscrow.findFirst({
      where: {
        OR: [{ creatorId: user.id }, { brandOwnerId: user.id }],
        status: { in: ["FUNDED", "DELIVERABLE_SUBMITTED"] },
      },
      select: { id: true },
    });
    assert(
      !activeEscrow,
      "ACTIVE_ESCROW_EXISTS",
      "Settle or refund open Deal Room escrows before anonymizing your account.",
      409,
    );

    const token = randomBytes(12).toString("hex");
    const lockedPasswordHash = await hashPassword(randomBytes(32).toString("hex"));

    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.passwordHistory.deleteMany({ where: { userId: user.id } });
    await tx.withdrawalGuard.deleteMany({ where: { userId: user.id } });
    await tx.savedPayoutDestination.deleteMany({ where: { userId: user.id } });
    await tx.watchOnlyViewKey.deleteMany({ where: { userId: user.id } });
    await tx.forensicExportWatermark.deleteMany({ where: { userId: user.id } });
    await tx.trustedDevice.deleteMany({ where: { userId: user.id } });
    await tx.deviceStepUpChallenge.deleteMany({ where: { userId: user.id } });
    await tx.emergencyActionToken.deleteMany({ where: { userId: user.id } });
    await tx.passkeyCredential.deleteMany({ where: { userId: user.id } });
    await tx.passkeyChallenge.deleteMany({ where: { userId: user.id } });
    await tx.creatorShowcaseItem.deleteMany({ where: { creatorId: user.id } });
    await tx.profileLinkClick.deleteMany({ where: { userId: user.id } });
    await tx.creatorPostPlan.deleteMany({ where: { userId: user.id } });
    await tx.creatorCollection.deleteMany({ where: { creatorId: user.id } });
    await tx.audienceSubscriber.deleteMany({ where: { creatorId: user.id } });
    await tx.audienceBroadcast.deleteMany({ where: { creatorId: user.id } });
    // Delete only partnership agreements without settled financial escrow; scrub those with escrow
    await tx.partnershipAgreement.deleteMany({
      where: { creatorId: user.id, escrow: { is: null } },
    });
    await tx.partnershipAgreement.updateMany({
      where: { creatorId: user.id, escrow: { isNot: null } },
      data: {
        title: "Archived agreement",
        deliverablesSummary: "",
        brandSignerName: "",
        brandSignerEmailMask: "",
      },
    });
    await tx.partnershipEscrow.updateMany({
      where: { OR: [{ creatorId: user.id }, { brandOwnerId: user.id }] },
      data: { deliverableUrl: null, deliverableNote: "" },
    });
    await tx.brandInquiry.deleteMany({
      where: { creatorId: user.id, agreement: { is: null } },
    });
    await tx.brandInquiry.updateMany({
      where: { creatorId: user.id, agreement: { isNot: null } },
      data: {
        brandName: "Archived Brand",
        contactEmailCiphertext: "",
        message: "",
        creatorNote: "",
      },
    });
    await tx.creatorGoal.deleteMany({ where: { userId: user.id } });
    await tx.creatorShortlistItem.deleteMany({ where: { creatorId: user.id } });
    await tx.creatorShortlist.deleteMany({ where: { ownerId: user.id } });
    await tx.advertiserCampaignTemplate.deleteMany({ where: { ownerId: user.id } });
    await tx.campaignShareReport.deleteMany({
      where: { OR: [{ ownerId: user.id }, { createdById: user.id }] },
    });
    await tx.savedOpportunityFilter.deleteMany({ where: { userId: user.id } });
    await tx.savedCampaign.deleteMany({ where: { userId: user.id } });
    await tx.mutedCampaign.deleteMany({ where: { userId: user.id } });
    await tx.documentAnchor.deleteMany({ where: { userId: user.id } });
    await tx.userAlertRule.deleteMany({ where: { userId: user.id } });
    await tx.campaignTeamNote.deleteMany({ where: { authorId: user.id } });
    await tx.ugcMessage.deleteMany({ where: { authorId: user.id } });
    await tx.storePromoCode.deleteMany({ where: { creatorId: user.id } });
    await tx.eventCoHost.deleteMany({
      where: { OR: [{ creatorId: user.id }, { invitedById: user.id }] },
    });
    // Scrub Pass 28 & Pass 29 PII fields while strictly retaining financial ledger & order/tip amounts
    await tx.workspaceSubscription.updateMany({
      where: { ownerId: user.id },
      data: { brandLabel: "", brandAccentHex: "", hideRuvoraFooter: false, status: "CANCELLED" },
    });
    await tx.creatorSubscription.updateMany({
      where: { userId: user.id },
      data: { mediaKitTheme: "obsidian_gold", hideRuvoraFooter: false, status: "CANCELLED" },
    });
    await tx.creatorSpotlightBoost.updateMany({
      where: { creatorId: user.id, status: "ACTIVE" },
      data: { status: "EXPIRED" },
    });
    await tx.workspaceVerifiedBadge.updateMany({
      where: { ownerId: user.id },
      data: {
        legalName: "Archived Entity",
        registrationRef: "REDACTED",
        websiteUrl: "",
        reviewNote: "",
        status: "REVOKED",
      },
    });
    await tx.creatorStoreProduct.updateMany({
      where: { creatorId: user.id },
      data: { active: false, title: "Archived item", description: "", deliveryUrl: null },
    });
    await tx.creatorStoreOrder.updateMany({
      where: { buyerId: user.id },
      data: { buyerNote: "" },
    });
    await tx.creatorSupportTip.updateMany({
      where: { OR: [{ supporterId: user.id }, { creatorId: user.id }] },
      data: { message: "", isPublic: false, hiddenByCreator: true },
    });
    // Scrub Pass 30 PII & operational tokens while retaining immutable financial records
    await tx.mediaKitAccessLink.deleteMany({ where: { creatorId: user.id } });
    await tx.pendingEmailChange.deleteMany({ where: { userId: user.id } });
    await tx.workspaceApiKey.deleteMany({
      where: { OR: [{ workspaceOwnerId: user.id }, { createdByUserId: user.id }] },
    });
    await tx.creatorBookingSlot.deleteMany({ where: { creatorId: user.id } });
    await tx.creatorStoreBundle.updateMany({
      where: { creatorId: user.id },
      data: { isActive: false, title: "Archived bundle", description: "" },
    });
    await tx.creatorMembershipTier.updateMany({
      where: { creatorId: user.id },
      data: { isActive: false, name: "Archived tier", description: "", exclusiveResourceUrl: null },
    });
    await tx.creatorMembershipSubscription.updateMany({
      where: { OR: [{ creatorId: user.id }, { memberId: user.id }], status: "ACTIVE" },
      data: { status: "CANCELED", canceledAt: new Date() },
    });
    await tx.ugcUsageRightsLicense.updateMany({
      where: {
        OR: [{ creatorId: user.id }, { brandUserId: user.id }, { workspaceOwnerId: user.id }],
      },
      data: { assetTitle: "Archived asset", assetUrl: "" },
    });
    await tx.termsConsentRecord.updateMany({
      where: { userId: user.id },
      data: { ipSubnetHash: "" },
    });
    await tx.shareLink.updateMany({ where: { ownerId: user.id }, data: { active: false } });
    await tx.promoCode.updateMany({ where: { creatorId: user.id }, data: { active: false } });
    await tx.advertiserIntegration.deleteMany({ where: { advertiserId: user.id } });
    await tx.workspaceMember.deleteMany({
      where: { OR: [{ ownerId: user.id }, { memberId: user.id }] },
    });

    await tx.user.update({
      where: { id: user.id },
      data: {
        email: `anonymized-${token}@deleted.ruvora.invalid`,
        passwordHash: lockedPasswordHash,
        displayName: "Deleted User",
        handle: null,
        bio: "",
        city: null,
        country: null,
        socialLinks: [],
        customLinks: [],
        profileModules: [],
        billingEntityName: null,
        vatNumber: null,
        directoryOptIn: false,
        leaderboardOptIn: false,
        audienceCaptureEnabled: false,
        audienceCapturePrompt: "",
        avatarStorageKey: null,
        brandInquiriesEnabled: false,
        spotlightBanner: jsonValue(null),
        serviceOffers: jsonValue(null),
        partnershipAvailability: jsonValue(null),
        notificationPrefs: jsonValue(null),
        lastWeeklyDigestAt: null,
        weeklyBriefDigestEnabled: false,
        lastWeeklyBriefSentAt: null,
        workspaceWeeklyDigestEnabled: false,
        lastWorkspaceDigestSentAt: null,
        autoMonetize: false,
        audienceVerifyCode: null,
        antiPhishingCiphertext: null,
        maxConcurrentSessions: null,
        strictUserAgentBinding: false,
        requireNewDeviceStepUp: false,
        passkeyOnlyLogin: false,
        sessionIdleTimeoutMinutes: 10080,
        mfaLastDrillAt: null,
        travelLockUntil: null,
        travelLockReason: null,
        travelLockLiftAt: null,
        adminAllowedCidrs: jsonValue(null),
        memberAllowedCidrs: jsonValue(null),
        suspended: true,
        anonymizedAt: new Date(),
      },
    });
    await tx.$executeRaw`UPDATE "User" SET "adminAllowedCidrs" = NULL, "memberAllowedCidrs" = NULL WHERE "id" = ${user.id}`;

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "GDPR_ACCOUNT_ANONYMIZED",
        targetId: user.id,
        details: jsonValue({
          preservedFinancialHistory: true,
          anonymizedAt: new Date().toISOString(),
        }),
      },
    });

    return { anonymized: true };
  });
}
