import { createHash, randomBytes } from "node:crypto";
import type { AccountKind, User } from "@prisma/client";
import { atomic, db, jsonValue, type Tx } from "./db";
import { assert } from "./errors";
import { limitRate, requireRole } from "./auth";
import { appOrigin, isDevelopment } from "./environment";
import { account as ensureLedgerAccount, balance as ledgerBalance, postLedger } from "./ledger";
import { notifyUser } from "./notifications";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { queueSecurityMail } from "./security/email";
import { requireFreshMfa } from "./security/mfa";
import { signCanonicalPayload } from "./security/ed25519";
import { stampForensicWatermark } from "./security/pass23-primitives";
import {
  assertNotTravelLocked,
  assertUrlNotBlockedOrHomoglyph,
} from "./security/pass25-primitives";
import { getWithdrawalsCircuitBreakerState } from "./pass21";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { canonicalizeJson } from "../lib/pass18";
import { doesAlertRuleTrigger, type UserAlertMetric } from "../lib/pass27";
import {
  brandCounterSignAgreementSchema,
  buildCanonicalAgreementTermsString,
  buildRevenuePnlSummary,
  computeCommerceFeeSplit,
  createFeaturedBoostSchema,
  createStoreProductSchema,
  createSupportTipSchema,
  digestScheduleSchema,
  evaluateUgcDeliverablePrecheck,
  FEATURED_BOOST_PACKAGES,
  getBillingPeriodBounds,
  getWorkspacePlanConfig,
  isDigestDue,
  maskEmailForCertificate,
  MAX_CONCURRENT_FEATURED_BOOSTS,
  MAX_CREATOR_STORE_PRODUCTS,
  moderateSupportTipSchema,
  PRIORITY_REVIEW_FEE_MINOR,
  purchaseStoreProductSchema,
  SAAS_PLANS,
  slugifyStoreProductTitle,
  ugcPrecheckRequestSchema,
  updateStoreProductSchema,
  updateWorkspaceSubscriptionSchema,
  upsertPartnershipAgreementSchema,
  type SaasPlanCode,
} from "../lib/pass28";
import {
  applyStorePromoDiscount,
  buildRevenuePnlStackedSvg,
  getBillingCyclePeriodBounds,
  getWorkspacePlanFeeMinor,
  normalizeStorePromoCode,
  normalizeWhiteLabelTheme,
  WORKSPACE_ANNUAL_FEES_MINOR,
  type BillingCycle,
  type StorePromoDiscountType,
} from "../lib/pass29";
import { assertCommerceVelocityAllowed, getActiveCreatorPlanSummary } from "./pass29";

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function formatEurMinor(minor: bigint): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const euros = abs / 100n;
  const cents = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${euros.toString()}.${cents} EUR`;
}

function csvSafeCell(value: string): string {
  const trimmed = value.replace(/[\r\n]+/g, " ");
  const safe = /^[=+\-@\t]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function assertUserNotTravelLocked(userId: string, actionLabel: string): Promise<void> {
  const row = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(row, actionLabel);
}

async function assertSafeStoreUrl(url: string | null, actorId: string): Promise<string | null> {
  if (!url) return null;
  const precheck = evaluateUgcDeliverablePrecheck({ url });
  assert(
    precheck.valid && precheck.normalizedUrl,
    "INVALID_URL",
    "Delivery URL must be a valid public HTTPS URL without private hosts or IDN homoglyphs.",
    422,
  );
  await assertUrlNotBlockedOrHomoglyph(precheck.normalizedUrl, actorId);
  return precheck.normalizedUrl;
}

async function postZeroSumTransfer(
  tx: Tx,
  input: {
    key: string;
    kind: string;
    referenceId: string;
    description: string;
    isDemo: boolean;
    entries: {
      accountId: string;
      kind: AccountKind;
      userId?: string;
      amountMinor: bigint;
    }[];
  },
) {
  for (const e of input.entries) {
    await ensureLedgerAccount(tx, e.accountId, e.kind, e.userId ? { userId: e.userId } : {});
    if (e.amountMinor < 0n && e.kind !== "CASH_CLEARING") {
      const avail = await ledgerBalance(tx, e.accountId);
      assert(
        avail >= -e.amountMinor,
        "INSUFFICIENT_FUNDS",
        "Insufficient EUR balance to complete this transaction.",
        409,
      );
    }
  }
  return postLedger(tx, {
    key: input.key,
    kind: input.kind,
    referenceId: input.referenceId,
    description: input.description,
    isDemo: input.isDemo,
    entries: input.entries.map((e) => ({
      accountId: e.accountId,
      amountMinor: e.amountMinor,
    })),
  });
}

// ============================================================================
// 1. Advertiser & Agency SaaS Plans (WorkspaceSubscription, 0 RU / 0 XP)
// ============================================================================

export async function getWorkspaceSubscription(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");

  const [sub, seatsUsed, alertRulesUsed, shortlistsUsed, ownerRow, balanceAgg] = await Promise.all([
    db.workspaceSubscription.findUnique({ where: { ownerId: ws.ownerId } }),
    db.workspaceMember.count({ where: { ownerId: ws.ownerId } }),
    db.userAlertRule.count({ where: { userId: ws.ownerId } }),
    db.creatorShortlist.count({ where: { ownerId: ws.ownerId } }),
    db.user.findUniqueOrThrow({
      where: { id: ws.ownerId },
      select: {
        id: true,
        displayName: true,
        workspaceWeeklyDigestEnabled: true,
        lastWorkspaceDigestSentAt: true,
        isDemo: true,
      },
    }),
    db.ledgerEntry.aggregate({
      where: { accountId: `advertiser:${ws.ownerId}` },
      _sum: { amountMinor: true },
    }),
  ]);

  const activePlanCode: SaasPlanCode =
    sub && sub.status === "ACTIVE" ? (sub.planCode as SaasPlanCode) : "FREE";
  const activeCycle: BillingCycle = sub?.billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY";
  const period =
    activeCycle === "ANNUAL" ? getBillingCyclePeriodBounds("ANNUAL") : getBillingPeriodBounds();
  const plan = getWorkspacePlanConfig(activePlanCode);

  return {
    ownerId: ws.ownerId,
    workspaceName: ownerRow.displayName,
    role: ws.role,
    planCode: plan.code,
    billingCycle: activeCycle,
    monthlyFeeMinor: (sub && sub.status === "ACTIVE"
      ? sub.monthlyFeeMinor
      : plan.monthlyFeeMinor
    ).toString(),
    status: sub?.status ?? "ACTIVE",
    currentPeriodKey: sub?.currentPeriodKey ?? period.periodKey,
    currentPeriodStart: (sub?.currentPeriodStart ?? period.start).toISOString(),
    currentPeriodEnd: (sub?.currentPeriodEnd ?? period.end).toISOString(),
    brandLabel: plan.whiteLabelEnabled ? (sub?.brandLabel ?? "") : "",
    brandAccentHex: plan.whiteLabelEnabled ? (sub?.brandAccentHex ?? "") : "",
    whiteLabelTheme: plan.whiteLabelEnabled
      ? normalizeWhiteLabelTheme(sub?.whiteLabelTheme)
      : "obsidian_gold",
    hideRuvoraFooter: plan.whiteLabelEnabled ? Boolean(sub?.hideRuvoraFooter) : false,
    lastLedgerTransactionId: sub?.lastLedgerTransactionId ?? null,
    quotas: {
      maxWorkspaceSeats: plan.maxWorkspaceSeats,
      maxAlertRules: plan.maxAlertRules,
      maxShortlists: plan.maxShortlists,
      whiteLabelEnabled: plan.whiteLabelEnabled,
    },
    usage: {
      seatsUsed,
      alertRulesUsed,
      shortlistsUsed,
    },
    advertiserAvailableMinor: (balanceAgg._sum.amountMinor ?? 0n).toString(),
    workspaceWeeklyDigestEnabled: ownerRow.workspaceWeeklyDigestEnabled,
    lastWorkspaceDigestSentAt: ownerRow.lastWorkspaceDigestSentAt?.toISOString() ?? null,
    plansCatalog: Object.values(SAAS_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: WORKSPACE_ANNUAL_FEES_MINOR[p.code].toString(),
      maxWorkspaceSeats: p.maxWorkspaceSeats,
      maxAlertRules: p.maxAlertRules,
      maxShortlists: p.maxShortlists,
      whiteLabelEnabled: p.whiteLabelEnabled,
    })),
    development: isDevelopment(),
    isDemo: Boolean(sub?.isDemo || ownerRow.isDemo || isDevelopment()),
  };
}

export async function updateWorkspaceSubscription(
  user: User,
  workspaceId: string | undefined,
  input: unknown,
) {
  await limitRate("workspace-sub-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "WORKSPACE_SUBSCRIPTION_UPDATE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = updateWorkspaceSubscriptionSchema.parse(input);
  const targetPlan = SAAS_PLANS[parsed.planCode];
  const targetCycle: BillingCycle = parsed.billingCycle ?? "MONTHLY";
  const targetFeeMinor = getWorkspacePlanFeeMinor(targetPlan.code, targetCycle);
  const now = new Date();
  const period =
    targetCycle === "ANNUAL"
      ? getBillingCyclePeriodBounds("ANNUAL", now)
      : getBillingPeriodBounds(now);
  const dev = isDevelopment();

  const result = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(
      !owner.suspended && !owner.economicHold,
      "ACCOUNT_HOLD",
      "Workspace owner account is on hold or suspended.",
      403,
    );

    const existing = await tx.workspaceSubscription.findUnique({
      where: { ownerId: ws.ownerId },
    });

    // Calculate delta fee if upgrading within the same billing period; never double-charge.
    const sameActivePeriod = Boolean(
      existing &&
      existing.status === "ACTIVE" &&
      existing.currentPeriodEnd > now &&
      (existing.currentPeriodKey === period.periodKey ||
        (existing.billingCycle === "ANNUAL" && targetCycle === "MONTHLY")),
    );
    const alreadyPaidThisPeriodMinor = sameActivePeriod ? (existing?.monthlyFeeMinor ?? 0n) : 0n;
    const chargeMinor =
      targetFeeMinor > alreadyPaidThisPeriodMinor
        ? targetFeeMinor - alreadyPaidThisPeriodMinor
        : 0n;

    let ledgerTxId: string | null = existing?.lastLedgerTransactionId ?? null;
    if (chargeMinor > 0n) {
      const txRec = await postZeroSumTransfer(tx, {
        key: `saas-sub:${ws.ownerId}:${period.periodKey}:${targetPlan.code}:${targetCycle}`,
        kind: "SAAS_SUBSCRIPTION_FEE",
        referenceId: `workspace:${ws.ownerId}:${period.periodKey}`,
        description: `Ruvora ${targetPlan.code} (${targetCycle}) SaaS workspace plan (${period.periodKey})`,
        isDemo: dev || owner.isDemo,
        entries: [
          {
            accountId: `advertiser:${ws.ownerId}`,
            kind: "ADVERTISER_AVAILABLE",
            userId: ws.ownerId,
            amountMinor: -chargeMinor,
          },
          {
            accountId: "platform:revenue",
            kind: "PLATFORM_REVENUE",
            amountMinor: chargeMinor,
          },
        ],
      });
      ledgerTxId = txRec.id;
    }

    const brandLabel = targetPlan.whiteLabelEnabled ? parsed.brandLabel : "";
    const brandAccentHex = targetPlan.whiteLabelEnabled ? parsed.brandAccentHex : "";
    const whiteLabelTheme = targetPlan.whiteLabelEnabled
      ? normalizeWhiteLabelTheme(parsed.whiteLabelTheme)
      : "obsidian_gold";
    const hideRuvoraFooter = targetPlan.whiteLabelEnabled
      ? Boolean(parsed.hideRuvoraFooter)
      : false;

    const effectiveFeeMinor = sameActivePeriod
      ? targetFeeMinor > alreadyPaidThisPeriodMinor
        ? targetFeeMinor
        : alreadyPaidThisPeriodMinor
      : targetFeeMinor;

    const saved = await tx.workspaceSubscription.upsert({
      where: { ownerId: ws.ownerId },
      create: {
        ownerId: ws.ownerId,
        planCode: targetPlan.code,
        billingCycle: targetCycle,
        status: "ACTIVE",
        monthlyFeeMinor: effectiveFeeMinor,
        currentPeriodKey: period.periodKey,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        brandLabel,
        brandAccentHex,
        whiteLabelTheme,
        hideRuvoraFooter,
        lastLedgerTransactionId: ledgerTxId,
        isDemo: dev || owner.isDemo,
      },
      update: {
        planCode: targetPlan.code,
        billingCycle:
          existing && existing.billingCycle === "ANNUAL" && existing.currentPeriodEnd > now
            ? "ANNUAL"
            : targetCycle,
        status: "ACTIVE",
        monthlyFeeMinor: effectiveFeeMinor,
        currentPeriodKey:
          existing && existing.billingCycle === "ANNUAL" && existing.currentPeriodEnd > now
            ? existing.currentPeriodKey
            : period.periodKey,
        currentPeriodStart:
          existing && existing.billingCycle === "ANNUAL" && existing.currentPeriodEnd > now
            ? existing.currentPeriodStart
            : period.start,
        currentPeriodEnd:
          existing && existing.billingCycle === "ANNUAL" && existing.currentPeriodEnd > now
            ? existing.currentPeriodEnd
            : period.end,
        brandLabel,
        brandAccentHex,
        whiteLabelTheme,
        hideRuvoraFooter,
        lastLedgerTransactionId: ledgerTxId,
        isDemo: dev || owner.isDemo,
      },
    });

    if (chargeMinor > 0n) {
      await tx.termsConsentRecord.create({
        data: {
          userId: user.id,
          contextKind: "WORKSPACE_SAAS",
          termsVersion: "2027.01.v1",
          termsHashSha256: sha256Hex(
            `WORKSPACE_SAAS:2027.01.v1:${targetPlan.code}:${saved.billingCycle}`,
          ),
          referenceId: saved.id,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WORKSPACE_SUBSCRIPTION_UPDATED",
        targetId: saved.id,
        details: jsonValue({
          ownerId: ws.ownerId,
          planCode: targetPlan.code,
          billingCycle: saved.billingCycle,
          periodKey: saved.currentPeriodKey,
          chargedMinor: chargeMinor.toString(),
          whiteLabelTheme: saved.whiteLabelTheme,
          hideRuvoraFooter: saved.hideRuvoraFooter,
          ledgerTransactionId: ledgerTxId,
          zeroRuMinted: true,
        }),
      },
    });

    return { saved, chargeMinor };
  });

  const view = await getWorkspaceSubscription(user, workspaceId);
  return {
    ...view,
    chargedMinor: result.chargeMinor.toString(),
  };
}

export async function generateWorkspaceSubscriptionInvoicePdf(user: User, workspaceId?: string) {
  const sub = await getWorkspaceSubscription(user, workspaceId);
  const dev = isDevelopment();
  const lines: PdfLine[] = [
    { text: "ADVERTISER / AGENCY SAAS SUBSCRIPTION INVOICE", size: 13, bold: true },
    {
      text: dev
        ? "DEVELOPMENT / SIMULATED ACCOUNTING STATEMENT - NOT A LIVE PAYMENT RECEIPT"
        : "OFFICIAL APPEND-ONLY SUBLEDGER SAAS INVOICE",
      size: 9,
      bold: true,
      gapBefore: 4,
    },
    { text: `Workspace Owner: ${sub.workspaceName} (${sub.ownerId})`, gapBefore: 12 },
    {
      text: `Billing Cycle: ${sub.billingCycle}  |  Period: ${sub.currentPeriodKey} (${sub.currentPeriodStart.slice(0, 10)} to ${sub.currentPeriodEnd.slice(0, 10)})`,
    },
    { text: `Active Plan Tier: ${sub.planCode}`, bold: true, gapBefore: 8 },
    { text: `Period Plan Fee: ${formatEurMinor(BigInt(sub.monthlyFeeMinor))}`, bold: true },
    {
      text: `Ledger Transaction ID: ${sub.lastLedgerTransactionId ?? "FREE TIER (0.00 EUR)"}`,
      gapBefore: 6,
    },
    { text: "Included Operational Capacities:", bold: true, gapBefore: 12 },
    {
      text: `- Workspace Seats: ${sub.usage.seatsUsed} / ${sub.quotas.maxWorkspaceSeats}`,
    },
    {
      text: `- Custom Alert Rules: ${sub.usage.alertRulesUsed} / ${sub.quotas.maxAlertRules}`,
    },
    {
      text: `- Creator Shortlists: ${sub.usage.shortlistsUsed} / ${sub.quotas.maxShortlists}`,
    },
    {
      text: `- Agency White-Label Reports: ${sub.quotas.whiteLabelEnabled ? `Enabled (${sub.brandLabel || "Default"} · ${sub.whiteLabelTheme})` : "Agency tier only"}`,
    },
    {
      text: "Economic Separation Notice: SaaS operational fees credit PLATFORM_REVENUE exclusively and mint 0 RU, 0 XP, and 0 Event Points.",
      size: 8,
      gapBefore: 16,
    },
  ];

  const buffer = buildPdfDocument(`SaaS Invoice - ${sub.currentPeriodKey}`, lines);
  const sha256 = sha256Hex(buffer);
  const wm = await stampForensicWatermark(user.id, "SAAS_SUBSCRIPTION_INVOICE_PDF", sha256);

  return {
    buffer,
    sha256,
    watermarkCode: wm.code,
    filename: `ruvora-saas-invoice-${sub.currentPeriodKey}.pdf`,
  };
}

// ============================================================================
// 2. Featured Placement Boosts (Capped at 3 Platform-Wide, 0 RU / 0 XP)
// ============================================================================

export async function listActiveFeaturedCampaigns() {
  const now = new Date();
  const dev = isDevelopment();
  const activeBoosts = await db.campaignFeaturedBoost.findMany({
    where: {
      status: "ACTIVE",
      endsAt: { gt: now },
      campaign: {
        state: "ACTIVE",
        endAt: { gt: now },
        ...(dev ? {} : { isDemo: false }),
      },
    },
    include: {
      campaign: {
        select: {
          id: true,
          name: true,
          objective: true,
          endAt: true,
          advertiser: { select: { displayName: true } },
        },
      },
    },
    orderBy: [{ createdAt: "asc" }],
    take: MAX_CONCURRENT_FEATURED_BOOSTS,
  });

  return {
    slotsUsed: activeBoosts.length,
    slotsMax: MAX_CONCURRENT_FEATURED_BOOSTS,
    slotsRemaining: Math.max(0, MAX_CONCURRENT_FEATURED_BOOSTS - activeBoosts.length),
    packages: Object.values(FEATURED_BOOST_PACKAGES).map((p) => ({
      durationDays: p.durationDays,
      feeMinor: p.feeMinor.toString(),
    })),
    items: activeBoosts.map((b) => ({
      id: b.id,
      campaignId: b.campaignId,
      campaignName: b.campaign.name,
      objective: b.campaign.objective,
      advertiserName: b.campaign.advertiser.displayName,
      durationDays: b.durationDays,
      feeMinor: b.feeMinor.toString(),
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      isDemo: b.isDemo,
    })),
  };
}

export async function purchaseCampaignFeaturedBoost(
  user: User,
  campaignId: string,
  input: unknown,
  workspaceId?: string,
) {
  await limitRate("featured-boost-mut", user.id, 10, 600);
  await assertUserNotTravelLocked(user.id, "CAMPAIGN_FEATURED_BOOST");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = createFeaturedBoostSchema.parse(input);
  const pkg = FEATURED_BOOST_PACKAGES[parsed.durationDays];
  const now = new Date();
  const endsAt = new Date(now.getTime() + pkg.durationDays * 86_400_000);
  const dev = isDevelopment();

  const boost = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(!owner.suspended && !owner.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);

    const campaign = await tx.campaign.findFirst({
      where: { id: campaignId, advertiserId: ws.ownerId },
    });
    assert(campaign, "NOT_FOUND", "Campaign not found.", 404);
    assert(
      campaign.state === "ACTIVE" && campaign.endAt > now,
      "CAMPAIGN_NOT_ACTIVE",
      "Only active, already-approved campaigns can be promoted with a Featured Boost.",
      409,
    );

    // Expire elapsed boosts cleanly before enforcing the strict 3-slot platform cap.
    await tx.campaignFeaturedBoost.updateMany({
      where: { status: "ACTIVE", endsAt: { lte: now } },
      data: { status: "EXPIRED" },
    });

    const existingForCampaign = await tx.campaignFeaturedBoost.findFirst({
      where: { campaignId: campaign.id, status: "ACTIVE", endsAt: { gt: now } },
    });
    assert(
      !existingForCampaign,
      "CAMPAIGN_ALREADY_FEATURED",
      "This campaign already has an active Featured Placement Boost.",
      409,
    );

    const activeCount = await tx.campaignFeaturedBoost.count({
      where: { status: "ACTIVE", endsAt: { gt: now } },
    });
    assert(
      activeCount < MAX_CONCURRENT_FEATURED_BOOSTS,
      "FEATURED_SLOTS_FULL",
      `All ${MAX_CONCURRENT_FEATURED_BOOSTS} featured placement slots are currently occupied.`,
      409,
    );

    const txRec = await postZeroSumTransfer(tx, {
      key: `featured-boost:${campaign.id}:${Math.floor(now.getTime() / 1000)}:${randomBytes(4).toString("hex")}`,
      kind: "FEATURED_PLACEMENT_FEE",
      referenceId: campaign.id,
      description: `Featured Placement Boost (${pkg.durationDays}d) for campaign ${campaign.name}`,
      isDemo: dev || campaign.isDemo,
      entries: [
        {
          accountId: `advertiser:${ws.ownerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: ws.ownerId,
          amountMinor: -pkg.feeMinor,
        },
        {
          accountId: "platform:revenue",
          kind: "PLATFORM_REVENUE",
          amountMinor: pkg.feeMinor,
        },
      ],
    });

    const created = await tx.campaignFeaturedBoost.create({
      data: {
        campaignId: campaign.id,
        advertiserId: ws.ownerId,
        durationDays: pkg.durationDays,
        feeMinor: pkg.feeMinor,
        status: "ACTIVE",
        startsAt: now,
        endsAt,
        ledgerTransactionId: txRec.id,
        isDemo: dev || campaign.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CAMPAIGN_FEATURED_BOOST_PURCHASED",
        targetId: created.id,
        details: jsonValue({
          campaignId: campaign.id,
          durationDays: pkg.durationDays,
          feeMinor: pkg.feeMinor.toString(),
          ledgerTransactionId: txRec.id,
          zeroRuMinted: true,
        }),
      },
    });

    return created;
  });

  return {
    id: boost.id,
    campaignId: boost.campaignId,
    durationDays: boost.durationDays,
    feeMinor: boost.feeMinor.toString(),
    startsAt: boost.startsAt.toISOString(),
    endsAt: boost.endsAt.toISOString(),
    ledgerTransactionId: boost.ledgerTransactionId,
    isDemo: boost.isDemo,
  };
}

// ============================================================================
// 3. Creator Digital Storefront & Direct Support (Exact 5% Split, 0 RU / 0 XP)
// ============================================================================

export async function getPublicCreatorStorefront(handle: string, viewer: User | null) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const creator = await db.user.findFirst({
    where: {
      handle: { equals: cleanHandle, mode: "insensitive" },
      suspended: false,
      roles: { has: "CREATOR" },
    },
    select: {
      id: true,
      handle: true,
      displayName: true,
      isDemo: true,
    },
  });
  assert(creator, "NOT_FOUND", "Creator profile not found.", 404);

  const creatorPlan = await getActiveCreatorPlanSummary(db, creator.id);
  const now = new Date();

  const [products, bundles, publicTips, totalSupportAgg, viewerOrders, activePromoCount] =
    await Promise.all([
      db.creatorStoreProduct.findMany({
        where: { creatorId: creator.id, active: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        take: creatorPlan.maxStoreProducts,
        include: { _count: { select: { orders: true } } },
      }),
      db.creatorStoreBundle.findMany({
        where: { creatorId: creator.id, isActive: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      db.creatorSupportTip.findMany({
        where: {
          creatorId: creator.id,
          isPublic: true,
          hiddenByCreator: false,
        },
        orderBy: { createdAt: "desc" },
        take: 12,
        include: {
          supporter: { select: { displayName: true, handle: true } },
        },
      }),
      db.creatorSupportTip.aggregate({
        where: { creatorId: creator.id },
        _count: { id: true },
        _sum: { grossMinor: true },
      }),
      viewer
        ? db.creatorStoreOrder.findMany({
            where: { buyerId: viewer.id, creatorId: creator.id },
            select: { id: true, productId: true, bundleId: true, createdAt: true },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      db.storePromoCode.count({
        where: {
          creatorId: creator.id,
          active: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
    ]);

  const orderByProductId = new Map<string, { id: string; createdAt: string }>();
  const orderByBundleId = new Map<string, { id: string; createdAt: string }>();
  const bundleProductIdsMap = new Map<string, string[]>();
  for (const b of bundles) {
    bundleProductIdsMap.set(
      b.id,
      Array.isArray(b.productIdsJson) ? (b.productIdsJson as string[]) : [],
    );
  }
  for (const ord of viewerOrders) {
    const info = { id: ord.id, createdAt: ord.createdAt.toISOString() };
    if (!orderByProductId.has(ord.productId)) {
      orderByProductId.set(ord.productId, info);
    }
    if (ord.bundleId) {
      if (!orderByBundleId.has(ord.bundleId)) {
        orderByBundleId.set(ord.bundleId, info);
      }
      for (const pid of bundleProductIdsMap.get(ord.bundleId) ?? []) {
        if (!orderByProductId.has(pid)) {
          orderByProductId.set(pid, info);
        }
      }
    }
  }

  const productById = new Map(products.map((p) => [p.id, p]));

  return {
    creatorHandle: creator.handle,
    creatorDisplayName: creator.displayName,
    creatorPro: creatorPlan.planCode === "CREATOR_PRO",
    hasActivePromoCodes: activePromoCount > 0,
    viewerAuthenticated: Boolean(viewer),
    viewerIsCreator: Boolean(viewer && viewer.id === creator.id),
    platformFeeBps: Number(creatorPlan.commerceFeeBps),
    demoFundingAvailable: isDevelopment() && process.env.ALLOW_DEMO_FUNDING === "true",
    development: isDevelopment(),
    products: products.map((p) => {
      const ownedOrder = orderByProductId.get(p.id);
      const canSeeDelivery = Boolean(ownedOrder) || viewer?.id === creator.id;
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        description: p.description,
        kind: p.kind,
        priceMinor: p.priceMinor.toString(),
        currency: p.currency,
        salesCount: p._count.orders,
        viewerOrderId: ownedOrder?.id ?? null,
        deliveryUrl: canSeeDelivery ? p.deliveryUrl : null,
      };
    }),
    bundles: bundles.map((b) => {
      const ids = bundleProductIdsMap.get(b.id) ?? [];
      const ownedBundle = orderByBundleId.get(b.id);
      const canSeeDelivery = Boolean(ownedBundle) || viewer?.id === creator.id;
      const items = ids
        .map((id) => productById.get(id))
        .filter(Boolean)
        .map((p) => ({
          id: p!.id,
          title: p!.title,
          priceMinor: p!.priceMinor.toString(),
          deliveryUrl: canSeeDelivery ? p!.deliveryUrl : null,
        }));
      const individualTotalMinor = items.reduce((acc, i) => acc + BigInt(i.priceMinor), 0n);
      return {
        id: b.id,
        slug: b.slug,
        title: b.title,
        description: b.description,
        discountPct: b.discountPct,
        individualTotalMinor: individualTotalMinor.toString(),
        bundlePriceMinor: b.bundlePriceMinor.toString(),
        salesCount: b.salesCount,
        viewerOrderId: ownedBundle?.id ?? null,
        items,
      };
    }),
    support: {
      totalTipsCount: totalSupportAgg._count.id,
      totalGrossMinor: (totalSupportAgg._sum.grossMinor ?? 0n).toString(),
      recentPublicTips: publicTips.map((t) => ({
        id: t.id,
        supporterName: t.supporter.displayName,
        supporterHandle: t.supporter.handle,
        grossMinor: t.grossMinor.toString(),
        message: t.message,
        createdAt: t.createdAt.toISOString(),
      })),
    },
  };
}

export async function listCreatorStoreManager(user: User) {
  requireRole(user, "CREATOR");
  const [creatorPlan, products, salesOrders, receivedTips, buyerOrders, sentTips] =
    await Promise.all([
      getActiveCreatorPlanSummary(db, user.id),
      db.creatorStoreProduct.findMany({
        where: { creatorId: user.id },
        orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
        include: { _count: { select: { orders: true } } },
      }),
      db.creatorStoreOrder.findMany({
        where: { creatorId: user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          product: { select: { title: true, kind: true } },
          buyer: { select: { displayName: true, handle: true } },
        },
      }),
      db.creatorSupportTip.findMany({
        where: { creatorId: user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          supporter: { select: { displayName: true, handle: true } },
        },
      }),
      db.creatorStoreOrder.findMany({
        where: { buyerId: user.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          product: { select: { title: true, deliveryUrl: true, kind: true } },
          creator: { select: { displayName: true, handle: true } },
        },
      }),
      db.creatorSupportTip.findMany({
        where: { supporterId: user.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          creator: { select: { displayName: true, handle: true } },
        },
      }),
    ]);

  const totalSalesNetMinor = salesOrders.reduce((acc, o) => acc + o.creatorNetMinor, 0n);
  const totalTipsNetMinor = receivedTips.reduce((acc, t) => acc + t.creatorNetMinor, 0n);

  return {
    creatorPro: creatorPlan.planCode === "CREATOR_PRO",
    maxProducts: creatorPlan.maxStoreProducts,
    platformFeeBps: Number(creatorPlan.commerceFeeBps),
    totals: {
      salesCount: salesOrders.length,
      salesNetMinor: totalSalesNetMinor.toString(),
      tipsCount: receivedTips.length,
      tipsNetMinor: totalTipsNetMinor.toString(),
    },
    products: products.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      kind: p.kind,
      priceMinor: p.priceMinor.toString(),
      currency: p.currency,
      deliveryUrl: p.deliveryUrl,
      active: p.active,
      sortOrder: p.sortOrder,
      salesCount: p._count.orders,
      createdAt: p.createdAt.toISOString(),
    })),
    salesOrders: salesOrders.map((o) => ({
      id: o.id,
      productId: o.productId,
      productTitle: o.product.title,
      productKind: o.product.kind,
      buyerName: o.buyer.displayName,
      buyerHandle: o.buyer.handle,
      discountMinor: o.discountMinor.toString(),
      grossMinor: o.grossMinor.toString(),
      platformFeeBps: o.platformFeeBps,
      platformFeeMinor: o.platformFeeMinor.toString(),
      creatorNetMinor: o.creatorNetMinor.toString(),
      buyerNote: o.buyerNote,
      paymentSource: o.paymentSource,
      ledgerTransactionId: o.ledgerTransactionId,
      createdAt: o.createdAt.toISOString(),
    })),
    receivedTips: receivedTips.map((t) => ({
      id: t.id,
      supporterName: t.supporter.displayName,
      supporterHandle: t.supporter.handle,
      grossMinor: t.grossMinor.toString(),
      platformFeeBps: t.platformFeeBps,
      platformFeeMinor: t.platformFeeMinor.toString(),
      creatorNetMinor: t.creatorNetMinor.toString(),
      message: t.message,
      isPublic: t.isPublic,
      hiddenByCreator: t.hiddenByCreator,
      ledgerTransactionId: t.ledgerTransactionId,
      createdAt: t.createdAt.toISOString(),
    })),
    buyerOrders: buyerOrders.map((o) => ({
      id: o.id,
      productTitle: o.product.title,
      productKind: o.product.kind,
      deliveryUrl: o.product.deliveryUrl,
      creatorName: o.creator.displayName,
      creatorHandle: o.creator.handle,
      grossMinor: o.grossMinor.toString(),
      createdAt: o.createdAt.toISOString(),
    })),
    sentTips: sentTips.map((t) => ({
      id: t.id,
      creatorName: t.creator.displayName,
      creatorHandle: t.creator.handle,
      grossMinor: t.grossMinor.toString(),
      message: t.message,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

export async function createCreatorStoreProduct(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-product-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PRODUCT_CREATE");
  const parsed = createStoreProductSchema.parse(input);
  const safeDeliveryUrl = await assertSafeStoreUrl(parsed.deliveryUrl, user.id);

  const created = await atomic(async (tx) => {
    const creatorPlan = await getActiveCreatorPlanSummary(tx, user.id);
    const maxProducts = Math.max(MAX_CREATOR_STORE_PRODUCTS, creatorPlan.maxStoreProducts);
    const activeCount = await tx.creatorStoreProduct.count({
      where: { creatorId: user.id, active: true },
    });
    assert(
      activeCount < maxProducts,
      "STORE_PRODUCT_LIMIT_REACHED",
      `Maximum of ${maxProducts} active storefront products reached.`,
      400,
    );

    const baseSlug = slugifyStoreProductTitle(parsed.title);
    const collision = await tx.creatorStoreProduct.findUnique({
      where: { creatorId_slug: { creatorId: user.id, slug: baseSlug } },
      select: { id: true },
    });
    const slug = collision ? `${baseSlug}-${randomBytes(2).toString("hex")}` : baseSlug;

    const product = await tx.creatorStoreProduct.create({
      data: {
        creatorId: user.id,
        slug,
        title: parsed.title,
        description: parsed.description,
        kind: parsed.kind,
        priceMinor: BigInt(parsed.priceMinor),
        currency: "EUR",
        deliveryUrl: safeDeliveryUrl,
        active: parsed.active,
        sortOrder: parsed.sortOrder,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_STORE_PRODUCT_CREATED",
        targetId: product.id,
        details: jsonValue({
          slug: product.slug,
          kind: product.kind,
          priceMinor: product.priceMinor.toString(),
        }),
      },
    });

    return product;
  });

  return {
    id: created.id,
    slug: created.slug,
    title: created.title,
    description: created.description,
    kind: created.kind,
    priceMinor: created.priceMinor.toString(),
    currency: created.currency,
    deliveryUrl: created.deliveryUrl,
    active: created.active,
    sortOrder: created.sortOrder,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateCreatorStoreProduct(user: User, productId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-product-mut", user.id, 30, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PRODUCT_UPDATE");
  const parsed = updateStoreProductSchema.parse(input);
  const safeDeliveryUrl =
    parsed.deliveryUrl !== undefined
      ? await assertSafeStoreUrl(parsed.deliveryUrl, user.id)
      : undefined;

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorStoreProduct.findFirst({
      where: { id: productId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Storefront product not found.", 404);

    if (parsed.active === true && !existing.active) {
      const creatorPlan = await getActiveCreatorPlanSummary(tx, user.id);
      const maxProducts = Math.max(MAX_CREATOR_STORE_PRODUCTS, creatorPlan.maxStoreProducts);
      const activeCount = await tx.creatorStoreProduct.count({
        where: { creatorId: user.id, active: true },
      });
      assert(
        activeCount < maxProducts,
        "STORE_PRODUCT_LIMIT_REACHED",
        `Maximum of ${maxProducts} active storefront products reached.`,
        400,
      );
    }

    const row = await tx.creatorStoreProduct.update({
      where: { id: existing.id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.kind !== undefined ? { kind: parsed.kind } : {}),
        ...(parsed.priceMinor !== undefined ? { priceMinor: BigInt(parsed.priceMinor) } : {}),
        ...(safeDeliveryUrl !== undefined ? { deliveryUrl: safeDeliveryUrl } : {}),
        ...(parsed.active !== undefined ? { active: parsed.active } : {}),
        ...(parsed.sortOrder !== undefined ? { sortOrder: parsed.sortOrder } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_STORE_PRODUCT_UPDATED",
        targetId: row.id,
        details: jsonValue({
          active: row.active,
          priceMinor: row.priceMinor.toString(),
        }),
      },
    });

    return row;
  });

  return {
    id: updated.id,
    slug: updated.slug,
    title: updated.title,
    description: updated.description,
    kind: updated.kind,
    priceMinor: updated.priceMinor.toString(),
    currency: updated.currency,
    deliveryUrl: updated.deliveryUrl,
    active: updated.active,
    sortOrder: updated.sortOrder,
  };
}

export async function deleteCreatorStoreProduct(user: User, productId: string) {
  requireRole(user, "CREATOR");
  await limitRate("store-product-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PRODUCT_DELETE");

  return atomic(async (tx) => {
    const existing = await tx.creatorStoreProduct.findFirst({
      where: { id: productId, creatorId: user.id },
      include: { _count: { select: { orders: true } } },
    });
    assert(existing, "NOT_FOUND", "Storefront product not found.", 404);

    if (existing._count.orders > 0) {
      await tx.creatorStoreProduct.update({
        where: { id: existing.id },
        data: { active: false },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "CREATOR_STORE_PRODUCT_ARCHIVED",
          targetId: existing.id,
          details: jsonValue({ ordersCount: existing._count.orders }),
        },
      });
      return { deleted: false, archived: true };
    }

    await tx.creatorStoreProduct.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_STORE_PRODUCT_DELETED",
        targetId: existing.id,
        details: jsonValue({ slug: existing.slug }),
      },
    });
    return { deleted: true, archived: false };
  });
}

export async function purchaseCreatorStoreProduct(buyer: User, productId: string, input: unknown) {
  await limitRate("store-purchase-mut", buyer.id, 20, 600);
  await assertUserNotTravelLocked(buyer.id, "STORE_PRODUCT_PURCHASE");
  const parsed = purchaseStoreProductSchema.parse(input);
  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );

  const dev = isDevelopment();
  if (parsed.paymentSource === "SIMULATED_CLEARING") {
    assert(
      dev && process.env.ALLOW_DEMO_FUNDING === "true",
      "DEMO_FUNDING_DISABLED",
      "Simulated clearing payments are only available in development demo mode.",
      403,
    );
  }

  // Read-only pre-flight price calculation for Commerce Velocity Guard OUTSIDE transaction
  // so 429 security audit persists durably without rollback (ADR-005).
  const preflightProduct = await db.creatorStoreProduct.findUnique({
    where: { id: productId },
    select: { id: true, creatorId: true, priceMinor: true, active: true },
  });
  assert(
    preflightProduct && preflightProduct.active,
    "NOT_FOUND",
    "Storefront product not found.",
    404,
  );
  let preflightGrossMinor = preflightProduct.priceMinor;
  const normalizedPromoCode = parsed.promoCode ? normalizeStorePromoCode(parsed.promoCode) : "";
  if (normalizedPromoCode) {
    const preflightPromo = await db.storePromoCode.findUnique({
      where: {
        creatorId_code: { creatorId: preflightProduct.creatorId, code: normalizedPromoCode },
      },
    });
    if (
      preflightPromo &&
      preflightPromo.active &&
      preflightPromo.usesCount < preflightPromo.maxUses &&
      (!preflightPromo.expiresAt || preflightPromo.expiresAt > new Date())
    ) {
      preflightGrossMinor = applyStorePromoDiscount(preflightProduct.priceMinor, {
        discountType: preflightPromo.discountType as StorePromoDiscountType,
        discountValue: preflightPromo.discountValue,
      }).finalGrossMinor;
    }
  }
  await assertCommerceVelocityAllowed(buyer.id, preflightGrossMinor, "CREATOR_STORE_SALE");

  const result = await atomic(async (tx) => {
    const now = new Date();
    const freshBuyer = await tx.user.findUniqueOrThrow({ where: { id: buyer.id } });
    assert(
      !freshBuyer.suspended && !freshBuyer.economicHold,
      "ACCOUNT_HOLD",
      "Your account cannot complete monetary purchases while on hold.",
      403,
    );

    const product = await tx.creatorStoreProduct.findUnique({
      where: { id: productId },
      include: { creator: true },
    });
    assert(product && product.active, "NOT_FOUND", "Storefront product not found.", 404);
    assert(
      !product.creator.suspended &&
        !product.creator.economicHold &&
        product.creator.roles.includes("CREATOR"),
      "CREATOR_UNAVAILABLE",
      "Creator storefront is currently unavailable.",
      409,
    );
    assert(
      product.creatorId !== buyer.id,
      "SELF_PURCHASE_FORBIDDEN",
      "Creators cannot purchase their own storefront products.",
      400,
    );

    let appliedPromoId: string | null = null;
    let discountMinor = 0n;
    let finalGrossMinor = product.priceMinor;

    if (normalizedPromoCode) {
      const promo = await tx.storePromoCode.findUnique({
        where: { creatorId_code: { creatorId: product.creatorId, code: normalizedPromoCode } },
      });
      assert(
        promo && promo.active && (!promo.expiresAt || promo.expiresAt > now),
        "INVALID_PROMO_CODE",
        "Storefront promo code is invalid or expired.",
        400,
      );
      assert(
        promo.usesCount < promo.maxUses,
        "PROMO_CODE_EXHAUSTED",
        "Storefront promo code has reached its redemption limit.",
        409,
      );
      const updatedPromo = await tx.storePromoCode.updateMany({
        where: { id: promo.id, active: true, usesCount: { lt: promo.maxUses } },
        data: { usesCount: { increment: 1 } },
      });
      assert(
        updatedPromo.count === 1,
        "PROMO_CODE_EXHAUSTED",
        "Storefront promo code has reached its redemption limit.",
        409,
      );
      const discount = applyStorePromoDiscount(product.priceMinor, {
        discountType: promo.discountType as StorePromoDiscountType,
        discountValue: promo.discountValue,
      });
      appliedPromoId = promo.id;
      discountMinor = discount.discountMinor;
      finalGrossMinor = discount.finalGrossMinor;
    }

    const creatorPlan = await getActiveCreatorPlanSummary(tx, product.creatorId, now);
    const split = computeCommerceFeeSplit(finalGrossMinor, creatorPlan.commerceFeeBps);
    const debitAccount =
      parsed.paymentSource === "SIMULATED_CLEARING"
        ? {
            accountId: "platform:cash-clearing",
            kind: "CASH_CLEARING" as const,
            amountMinor: -split.grossMinor,
          }
        : {
            accountId: `user:${buyer.id}`,
            kind: "USER_PAYABLE" as const,
            userId: buyer.id,
            amountMinor: -split.grossMinor,
          };

    const ledgerEntries = [
      debitAccount,
      ...(split.platformFeeMinor > 0n
        ? [
            {
              accountId: "platform:revenue",
              kind: "PLATFORM_REVENUE" as const,
              amountMinor: split.platformFeeMinor,
            },
          ]
        : []),
      {
        accountId: `user:${product.creatorId}`,
        kind: "USER_PAYABLE" as const,
        userId: product.creatorId,
        amountMinor: split.creatorNetMinor,
      },
    ];

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `store-sale:${product.id}:${buyer.id}:${Date.now()}:${randomBytes(4).toString("hex")}`,
      kind: "CREATOR_STORE_SALE",
      referenceId: product.id,
      description: `Storefront sale: ${product.title} (@${product.creator.handle ?? product.creatorId})`,
      isDemo: dev || freshBuyer.isDemo || product.creator.isDemo,
      entries: ledgerEntries,
    });

    const order = await tx.creatorStoreOrder.create({
      data: {
        productId: product.id,
        creatorId: product.creatorId,
        buyerId: buyer.id,
        promoCodeId: appliedPromoId,
        discountMinor,
        grossMinor: split.grossMinor,
        platformFeeBps: Number(creatorPlan.commerceFeeBps),
        platformFeeMinor: split.platformFeeMinor,
        creatorNetMinor: split.creatorNetMinor,
        currency: "EUR",
        paymentSource: parsed.paymentSource,
        buyerNote: parsed.buyerNote,
        status: "COMPLETED",
        ledgerTransactionId: ledgerTx.id,
        isDemo: dev || freshBuyer.isDemo || product.creator.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: buyer.id,
        action: "CREATOR_STORE_ORDER_COMPLETED",
        targetId: order.id,
        details: jsonValue({
          productId: product.id,
          creatorId: product.creatorId,
          promoCodeId: appliedPromoId,
          discountMinor: discountMinor.toString(),
          grossMinor: split.grossMinor.toString(),
          platformFeeBps: Number(creatorPlan.commerceFeeBps),
          platformFeeMinor: split.platformFeeMinor.toString(),
          creatorNetMinor: split.creatorNetMinor.toString(),
          paymentSource: parsed.paymentSource,
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: product.creatorId,
      kind: "CREATOR_STORE_ORDER",
      titleKey: "p28NotifStoreOrderReceived",
      bodyParams: {
        title: product.title,
        netEur: formatEurMinor(split.creatorNetMinor),
      },
      href: "/app/creator",
    });

    await queueSecurityMail(tx, product.creator, "CREATOR_STORE_ORDER", {
      productTitle: product.title,
      grossEur: formatEurMinor(split.grossMinor),
      netEur: formatEurMinor(split.creatorNetMinor),
      url: `${appOrigin()}/app/creator`,
    });

    return { order, product };
  });

  return {
    id: result.order.id,
    productId: result.product.id,
    productTitle: result.product.title,
    deliveryUrl: result.product.deliveryUrl,
    discountMinor: result.order.discountMinor.toString(),
    grossMinor: result.order.grossMinor.toString(),
    platformFeeBps: result.order.platformFeeBps,
    platformFeeMinor: result.order.platformFeeMinor.toString(),
    creatorNetMinor: result.order.creatorNetMinor.toString(),
    paymentSource: result.order.paymentSource,
    ledgerTransactionId: result.order.ledgerTransactionId,
    receiptUrl: `/api/store/orders/${result.order.id}/receipt.json`,
    isDemo: result.order.isDemo,
    createdAt: result.order.createdAt.toISOString(),
  };
}

export async function exportStoreOrderReceipt(user: User, orderId: string) {
  const order = await db.creatorStoreOrder.findUnique({
    where: { id: orderId },
    include: {
      product: { select: { id: true, title: true, kind: true } },
      creator: { select: { id: true, handle: true, displayName: true } },
    },
  });
  assert(
    order &&
      (order.buyerId === user.id || order.creatorId === user.id || user.roles.includes("ADMIN")),
    "NOT_FOUND",
    "Store order not found.",
    404,
  );

  const ledgerTx = await db.ledgerTransaction.findUniqueOrThrow({
    where: { id: order.ledgerTransactionId },
    include: {
      entries: { include: { account: { select: { kind: true } } }, orderBy: { id: "asc" } },
    },
  });

  const payload = {
    schema: "ruvora.commerce_receipt.v1" as const,
    environment: isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    simulatedNotice: isDevelopment()
      ? "Development simulated EUR commerce subledger receipt — not a live payment."
      : null,
    commerceKind: "CREATOR_STORE_SALE" as const,
    orderId: order.id,
    productId: order.product.id,
    productTitle: order.product.title,
    productKind: order.product.kind,
    creatorHandle: order.creator.handle ?? order.creator.id,
    currency: "EUR" as const,
    discountMinor: order.discountMinor.toString(),
    grossMinor: order.grossMinor.toString(),
    platformFeeMinor: order.platformFeeMinor.toString(),
    creatorNetMinor: order.creatorNetMinor.toString(),
    platformFeeBps: order.platformFeeBps,
    zeroRuMinted: true,
    zeroXpMinted: true,
    ledgerTransactionId: ledgerTx.id,
    createdAt: order.createdAt.toISOString(),
    entriesSummary: ledgerTx.entries.map((e, idx) => ({
      index: idx,
      accountKind: e.account.kind,
      signedAmountMinor: e.amountMinor.toString(),
    })),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(user.id, "COMMERCE_RECEIPT_JSON", canonicalPayloadSha256);

  return {
    filename: `ruvora-store-receipt-${order.id}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    watermarkCode: wm.code,
    envelope: {
      schema: "ruvora.commerce_receipt.v1",
      payload,
      canonicalPayloadSha256,
      signature,
      watermarkCode: wm.code,
    },
  };
}

// ============================================================================
// 4. Creator Direct Support / Tips (5% Standard / 3% Creator Pro, 0 RU / 0 XP)
// ============================================================================

export async function sendCreatorSupportTip(supporter: User, handle: string, input: unknown) {
  await limitRate("support-tip-mut", supporter.id, 20, 600);
  await assertUserNotTravelLocked(supporter.id, "CREATOR_SUPPORT_TIP");
  const parsed = createSupportTipSchema.parse(input);
  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );

  const dev = isDevelopment();
  if (parsed.paymentSource === "SIMULATED_CLEARING") {
    assert(
      dev && process.env.ALLOW_DEMO_FUNDING === "true",
      "DEMO_FUNDING_DISABLED",
      "Simulated clearing payments are only available in development demo mode.",
      403,
    );
  }

  await assertCommerceVelocityAllowed(
    supporter.id,
    BigInt(parsed.grossMinor),
    "CREATOR_SUPPORT_TIP",
  );

  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();

  const tip = await atomic(async (tx) => {
    const freshSupporter = await tx.user.findUniqueOrThrow({ where: { id: supporter.id } });
    assert(
      !freshSupporter.suspended && !freshSupporter.economicHold,
      "ACCOUNT_HOLD",
      "Your account cannot send tips while on hold.",
      403,
    );

    const creator = await tx.user.findFirst({
      where: {
        handle: { equals: cleanHandle, mode: "insensitive" },
        suspended: false,
        roles: { has: "CREATOR" },
      },
    });
    assert(creator, "NOT_FOUND", "Creator profile not found.", 404);
    assert(
      !creator.economicHold,
      "CREATOR_UNAVAILABLE",
      "Creator cannot receive direct support right now.",
      409,
    );
    assert(
      creator.id !== supporter.id,
      "SELF_PURCHASE_FORBIDDEN",
      "Creators cannot send direct support tips to themselves.",
      400,
    );

    const creatorPlan = await getActiveCreatorPlanSummary(tx, creator.id);
    const split = computeCommerceFeeSplit(BigInt(parsed.grossMinor), creatorPlan.commerceFeeBps);
    const debitAccount =
      parsed.paymentSource === "SIMULATED_CLEARING"
        ? {
            accountId: "platform:cash-clearing",
            kind: "CASH_CLEARING" as const,
            amountMinor: -split.grossMinor,
          }
        : {
            accountId: `user:${supporter.id}`,
            kind: "USER_PAYABLE" as const,
            userId: supporter.id,
            amountMinor: -split.grossMinor,
          };

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `support-tip:${creator.id}:${supporter.id}:${Date.now()}:${randomBytes(4).toString("hex")}`,
      kind: "CREATOR_SUPPORT_TIP",
      referenceId: creator.id,
      description: `Direct creator support tip to @${creator.handle ?? creator.id}`,
      isDemo: dev || freshSupporter.isDemo || creator.isDemo,
      entries: [
        debitAccount,
        ...(split.platformFeeMinor > 0n
          ? [
              {
                accountId: "platform:revenue",
                kind: "PLATFORM_REVENUE" as const,
                amountMinor: split.platformFeeMinor,
              },
            ]
          : []),
        {
          accountId: `user:${creator.id}`,
          kind: "USER_PAYABLE" as const,
          userId: creator.id,
          amountMinor: split.creatorNetMinor,
        },
      ],
    });

    const created = await tx.creatorSupportTip.create({
      data: {
        creatorId: creator.id,
        supporterId: supporter.id,
        grossMinor: split.grossMinor,
        platformFeeBps: Number(creatorPlan.commerceFeeBps),
        platformFeeMinor: split.platformFeeMinor,
        creatorNetMinor: split.creatorNetMinor,
        currency: "EUR",
        paymentSource: parsed.paymentSource,
        message: parsed.message,
        isPublic: parsed.isPublic,
        hiddenByCreator: false,
        ledgerTransactionId: ledgerTx.id,
        isDemo: dev || freshSupporter.isDemo || creator.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: supporter.id,
        action: "CREATOR_SUPPORT_TIP_SENT",
        targetId: created.id,
        details: jsonValue({
          creatorId: creator.id,
          grossMinor: split.grossMinor.toString(),
          platformFeeBps: Number(creatorPlan.commerceFeeBps),
          platformFeeMinor: split.platformFeeMinor.toString(),
          creatorNetMinor: split.creatorNetMinor.toString(),
          paymentSource: parsed.paymentSource,
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: creator.id,
      kind: "CREATOR_SUPPORT_TIP",
      titleKey: "p28NotifSupportTipReceived",
      bodyParams: {
        supporter: freshSupporter.displayName,
        netEur: formatEurMinor(split.creatorNetMinor),
      },
      href: "/app/creator",
    });

    await queueSecurityMail(tx, creator, "CREATOR_SUPPORT_RECEIVED", {
      supporterName: freshSupporter.displayName,
      grossEur: formatEurMinor(split.grossMinor),
      netEur: formatEurMinor(split.creatorNetMinor),
      url: `${appOrigin()}/app/creator`,
    });

    return created;
  });

  return {
    id: tip.id,
    grossMinor: tip.grossMinor.toString(),
    platformFeeBps: tip.platformFeeBps,
    platformFeeMinor: tip.platformFeeMinor.toString(),
    creatorNetMinor: tip.creatorNetMinor.toString(),
    message: tip.message,
    isPublic: tip.isPublic,
    paymentSource: tip.paymentSource,
    ledgerTransactionId: tip.ledgerTransactionId,
    receiptUrl: `/api/support/tips/${tip.id}/receipt.json`,
    isDemo: tip.isDemo,
    createdAt: tip.createdAt.toISOString(),
  };
}

export async function moderateCreatorSupportTip(user: User, tipId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await assertUserNotTravelLocked(user.id, "SUPPORT_TIP_MODERATE");
  const parsed = moderateSupportTipSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorSupportTip.findFirst({
      where: { id: tipId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Support tip not found.", 404);
    const row = await tx.creatorSupportTip.update({
      where: { id: existing.id },
      data: { hiddenByCreator: parsed.hiddenByCreator },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_SUPPORT_TIP_MODERATED",
        targetId: row.id,
        details: jsonValue({ hiddenByCreator: row.hiddenByCreator }),
      },
    });
    return row;
  });

  return {
    id: updated.id,
    hiddenByCreator: updated.hiddenByCreator,
  };
}

export async function exportSupportTipReceipt(user: User, tipId: string) {
  const tip = await db.creatorSupportTip.findUnique({
    where: { id: tipId },
    include: {
      creator: { select: { id: true, handle: true } },
    },
  });
  assert(
    tip &&
      (tip.supporterId === user.id || tip.creatorId === user.id || user.roles.includes("ADMIN")),
    "NOT_FOUND",
    "Support tip not found.",
    404,
  );

  const ledgerTx = await db.ledgerTransaction.findUniqueOrThrow({
    where: { id: tip.ledgerTransactionId },
    include: {
      entries: { include: { account: { select: { kind: true } } }, orderBy: { id: "asc" } },
    },
  });

  const payload = {
    schema: "ruvora.commerce_receipt.v1" as const,
    environment: isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    simulatedNotice: isDevelopment()
      ? "Development simulated EUR direct support receipt — not a live payment."
      : null,
    commerceKind: "CREATOR_SUPPORT_TIP" as const,
    tipId: tip.id,
    creatorHandle: tip.creator.handle ?? tip.creator.id,
    currency: "EUR" as const,
    grossMinor: tip.grossMinor.toString(),
    platformFeeMinor: tip.platformFeeMinor.toString(),
    creatorNetMinor: tip.creatorNetMinor.toString(),
    platformFeeBps: tip.platformFeeBps,
    zeroRuMinted: true,
    zeroXpMinted: true,
    ledgerTransactionId: ledgerTx.id,
    createdAt: tip.createdAt.toISOString(),
    entriesSummary: ledgerTx.entries.map((e, idx) => ({
      index: idx,
      accountKind: e.account.kind,
      signedAmountMinor: e.amountMinor.toString(),
    })),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(user.id, "COMMERCE_RECEIPT_JSON", canonicalPayloadSha256);

  return {
    filename: `ruvora-support-receipt-${tip.id}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    watermarkCode: wm.code,
    envelope: {
      schema: "ruvora.commerce_receipt.v1",
      payload,
      canonicalPayloadSha256,
      signature,
      watermarkCode: wm.code,
    },
  };
}

// ============================================================================
// 5. Priority Campaign & Event Review Pass (€19, Queue Ordering Only, 0 RU)
// ============================================================================

export async function purchaseCampaignPriorityReview(
  user: User,
  campaignId: string,
  workspaceId?: string,
) {
  await limitRate("priority-review-mut", user.id, 10, 600);
  await assertUserNotTravelLocked(user.id, "CAMPAIGN_PRIORITY_REVIEW");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const now = new Date();
  const dev = isDevelopment();

  const pass = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(!owner.suspended && !owner.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);

    const campaign = await tx.campaign.findFirst({
      where: { id: campaignId, advertiserId: ws.ownerId },
    });
    assert(campaign, "NOT_FOUND", "Campaign not found.", 404);
    assert(
      campaign.state === "PENDING_REVIEW",
      "CAMPAIGN_NOT_PENDING_REVIEW",
      "Priority Review Pass is only available for campaigns pending moderation review.",
      409,
    );
    assert(
      !campaign.priorityReviewAt,
      "PRIORITY_REVIEW_ALREADY_ACTIVE",
      "Priority Review Pass is already active on this campaign.",
      409,
    );

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `priority-review:campaign:${campaign.id}`,
      kind: "PRIORITY_REVIEW_FEE",
      referenceId: campaign.id,
      description: `Priority Review Pass for campaign ${campaign.name}`,
      isDemo: dev || campaign.isDemo,
      entries: [
        {
          accountId: `advertiser:${ws.ownerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: ws.ownerId,
          amountMinor: -PRIORITY_REVIEW_FEE_MINOR,
        },
        {
          accountId: "platform:revenue",
          kind: "PLATFORM_REVENUE",
          amountMinor: PRIORITY_REVIEW_FEE_MINOR,
        },
      ],
    });

    await tx.campaign.update({
      where: { id: campaign.id },
      data: { priorityReviewAt: now },
    });

    const created = await tx.priorityReviewPass.create({
      data: {
        payerId: ws.ownerId,
        targetKind: "CAMPAIGN",
        campaignId: campaign.id,
        feeMinor: PRIORITY_REVIEW_FEE_MINOR,
        currency: "EUR",
        ledgerTransactionId: ledgerTx.id,
        isDemo: dev || campaign.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PRIORITY_REVIEW_PURCHASED",
        targetId: created.id,
        details: jsonValue({
          targetKind: "CAMPAIGN",
          campaignId: campaign.id,
          feeMinor: PRIORITY_REVIEW_FEE_MINOR.toString(),
          ledgerTransactionId: ledgerTx.id,
          moderationRulesUnchanged: true,
          zeroRuMinted: true,
        }),
      },
    });

    return created;
  });

  return {
    id: pass.id,
    targetKind: pass.targetKind,
    campaignId: pass.campaignId,
    feeMinor: pass.feeMinor.toString(),
    priorityReviewAt: now.toISOString(),
    ledgerTransactionId: pass.ledgerTransactionId,
    isDemo: pass.isDemo,
  };
}

export async function purchaseEventPriorityReview(user: User, slug: string) {
  await limitRate("priority-review-mut", user.id, 10, 600);
  await assertUserNotTravelLocked(user.id, "EVENT_PRIORITY_REVIEW");
  const now = new Date();
  const dev = isDevelopment();

  const pass = await atomic(async (tx) => {
    const event = await tx.event.findUnique({ where: { slug } });
    assert(event, "NOT_FOUND", "Event not found.", 404);
    const isAuthorized =
      event.ownerId === user.id || event.sponsorId === user.id || user.roles.includes("ADMIN");
    assert(isAuthorized, "FORBIDDEN", "You cannot manage this event.", 403);
    assert(
      event.state === "PENDING_REVIEW",
      "EVENT_NOT_PENDING_REVIEW",
      "Priority Review Pass is only available for events pending moderation review.",
      409,
    );
    assert(
      !event.priorityReviewAt,
      "PRIORITY_REVIEW_ALREADY_ACTIVE",
      "Priority Review Pass is already active on this event.",
      409,
    );

    const payerId = event.sponsorId ?? event.ownerId ?? user.id;
    const payer = await tx.user.findUniqueOrThrow({ where: { id: payerId } });
    assert(
      !payer.suspended && !payer.economicHold,
      "ACCOUNT_HOLD",
      "Payer account is on hold.",
      403,
    );

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `priority-review:event:${event.id}`,
      kind: "PRIORITY_REVIEW_FEE",
      referenceId: event.id,
      description: `Priority Review Pass for event ${event.title}`,
      isDemo: dev || event.isDemo,
      entries: [
        {
          accountId: `advertiser:${payerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: payerId,
          amountMinor: -PRIORITY_REVIEW_FEE_MINOR,
        },
        {
          accountId: "platform:revenue",
          kind: "PLATFORM_REVENUE",
          amountMinor: PRIORITY_REVIEW_FEE_MINOR,
        },
      ],
    });

    await tx.event.update({
      where: { id: event.id },
      data: { priorityReviewAt: now },
    });

    const created = await tx.priorityReviewPass.create({
      data: {
        payerId,
        targetKind: "EVENT",
        eventId: event.id,
        feeMinor: PRIORITY_REVIEW_FEE_MINOR,
        currency: "EUR",
        ledgerTransactionId: ledgerTx.id,
        isDemo: dev || event.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PRIORITY_REVIEW_PURCHASED",
        targetId: created.id,
        details: jsonValue({
          targetKind: "EVENT",
          eventId: event.id,
          eventSlug: event.slug,
          feeMinor: PRIORITY_REVIEW_FEE_MINOR.toString(),
          ledgerTransactionId: ledgerTx.id,
          moderationRulesUnchanged: true,
          zeroRuMinted: true,
        }),
      },
    });

    return created;
  });

  return {
    id: pass.id,
    targetKind: pass.targetKind,
    eventId: pass.eventId,
    feeMinor: pass.feeMinor.toString(),
    priorityReviewAt: now.toISOString(),
    ledgerTransactionId: pass.ledgerTransactionId,
    isDemo: pass.isDemo,
  };
}

// ============================================================================
// 6. Deal Room Signed Collaboration Agreement (PartnershipAgreement, 0 EUR/RU)
// ============================================================================

export async function getInquiryAgreement(user: User, inquiryId: string) {
  requireRole(user, "CREATOR");
  const inquiry = await db.brandInquiry.findFirst({
    where: { id: inquiryId, creatorId: user.id },
    include: {
      agreement: {
        include: {
          escrow: true,
        },
      },
    },
  });
  assert(inquiry, "NOT_FOUND", "Brand inquiry not found.", 404);
  if (!inquiry.agreement) return { agreement: null, brandName: inquiry.brandName };
  const a = inquiry.agreement;
  const e = a.escrow;
  return {
    brandName: inquiry.brandName,
    agreement: {
      id: a.id,
      inquiryId: a.inquiryId,
      title: a.title,
      deliverablesSummary: a.deliverablesSummary,
      compensationLabel: a.compensationLabel,
      timelineLabel: a.timelineLabel,
      usageRightsLabel: a.usageRightsLabel,
      status: a.status,
      termsHashSha256: a.termsHashSha256,
      creatorSignedAt: a.creatorSignedAt?.toISOString() ?? null,
      brandSignerName: a.brandSignerName,
      brandSignerEmailMask: a.brandSignerEmailMask,
      brandSignedAt: a.brandSignedAt?.toISOString() ?? null,
      updatedAt: a.updatedAt.toISOString(),
      escrow: e
        ? {
            id: e.id,
            status: e.status,
            grossMinor: e.grossMinor.toString(),
            platformFeeBps: e.platformFeeBps,
            platformFeeMinor: e.platformFeeMinor.toString(),
            creatorNetMinor: e.creatorNetMinor.toString(),
            deliverableUrl: e.deliverableUrl,
            deliverablePrecheckScore: e.deliverablePrecheckScore,
            deliverableNote: e.deliverableNote,
            deliverableSubmittedAt: e.deliverableSubmittedAt?.toISOString() ?? null,
            settledAt: e.settledAt?.toISOString() ?? null,
            receiptUrl:
              e.status === "RELEASED" || e.status === "REFUNDED"
                ? `/api/deal-room/escrows/${e.id}/receipt.json`
                : null,
          }
        : null,
    },
  };
}

export async function upsertInquiryAgreement(user: User, inquiryId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("agreement-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "PARTNERSHIP_AGREEMENT_UPSERT");
  const parsed = upsertPartnershipAgreementSchema.parse(input);

  const saved = await atomic(async (tx) => {
    const inquiry = await tx.brandInquiry.findFirst({
      where: { id: inquiryId, creatorId: user.id },
      include: { agreement: true },
    });
    assert(inquiry, "NOT_FOUND", "Brand inquiry not found.", 404);
    assert(
      inquiry.agreement?.status !== "EXECUTED",
      "AGREEMENT_ALREADY_EXECUTED",
      "An executed collaboration agreement is immutable and cannot be modified.",
      409,
    );

    const termsCanonical = buildCanonicalAgreementTermsString({
      inquiryId: inquiry.id,
      creatorHandle: user.handle ?? user.id,
      brandName: inquiry.brandName,
      title: parsed.title,
      deliverablesSummary: parsed.deliverablesSummary,
      compensationLabel: parsed.compensationLabel,
      timelineLabel: parsed.timelineLabel,
      usageRightsLabel: parsed.usageRightsLabel,
    });
    const termsHashSha256 = sha256Hex(termsCanonical);

    const row = await tx.partnershipAgreement.upsert({
      where: { inquiryId: inquiry.id },
      create: {
        inquiryId: inquiry.id,
        creatorId: user.id,
        title: parsed.title,
        deliverablesSummary: parsed.deliverablesSummary,
        compensationLabel: parsed.compensationLabel,
        timelineLabel: parsed.timelineLabel,
        usageRightsLabel: parsed.usageRightsLabel,
        status: "DRAFT",
        termsHashSha256,
      },
      update: {
        title: parsed.title,
        deliverablesSummary: parsed.deliverablesSummary,
        compensationLabel: parsed.compensationLabel,
        timelineLabel: parsed.timelineLabel,
        usageRightsLabel: parsed.usageRightsLabel,
        status: "DRAFT",
        termsHashSha256,
        creatorSignedAt: null,
        brandSignTokenHash: null,
        brandSignerName: "",
        brandSignerEmailMask: "",
        brandSignedAt: null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PARTNERSHIP_AGREEMENT_SAVED",
        targetId: row.id,
        details: jsonValue({
          inquiryId: inquiry.id,
          termsHashSha256,
        }),
      },
    });

    return row;
  });

  return {
    id: saved.id,
    inquiryId: saved.inquiryId,
    title: saved.title,
    deliverablesSummary: saved.deliverablesSummary,
    compensationLabel: saved.compensationLabel,
    timelineLabel: saved.timelineLabel,
    usageRightsLabel: saved.usageRightsLabel,
    status: saved.status,
    termsHashSha256: saved.termsHashSha256,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function creatorSignInquiryAgreement(user: User, inquiryId: string) {
  requireRole(user, "CREATOR");
  await limitRate("agreement-sign", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "PARTNERSHIP_AGREEMENT_SIGN");
  const now = new Date();
  const rawBrandToken = randomBytes(24).toString("hex");
  const tokenHash = sha256Hex(rawBrandToken);

  const updated = await atomic(async (tx) => {
    const inquiry = await tx.brandInquiry.findFirst({
      where: { id: inquiryId, creatorId: user.id },
      include: { agreement: true },
    });
    assert(
      inquiry && inquiry.agreement,
      "NOT_FOUND",
      "Partnership agreement draft not found.",
      404,
    );
    assert(
      inquiry.agreement.status !== "EXECUTED",
      "AGREEMENT_ALREADY_EXECUTED",
      "This agreement has already been counter-signed and executed.",
      409,
    );

    const row = await tx.partnershipAgreement.update({
      where: { id: inquiry.agreement.id },
      data: {
        status: "CREATOR_SIGNED",
        creatorSignedAt: now,
        brandSignTokenHash: tokenHash,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PARTNERSHIP_AGREEMENT_CREATOR_SIGNED",
        targetId: row.id,
        details: jsonValue({
          inquiryId: inquiry.id,
          termsHashSha256: row.termsHashSha256,
        }),
      },
    });

    return row;
  });

  return {
    id: updated.id,
    status: updated.status,
    termsHashSha256: updated.termsHashSha256,
    creatorSignedAt: updated.creatorSignedAt?.toISOString() ?? now.toISOString(),
    brandCounterSignToken: rawBrandToken,
  };
}

export async function brandCounterSignAgreement(input: unknown, ip: string) {
  await limitRate("brand-agreement-sign-ip", ip, 20, 600);
  const parsed = brandCounterSignAgreementSchema.parse(input);
  const tokenHash = sha256Hex(parsed.token);
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const agreement = await tx.partnershipAgreement.findUnique({
      where: { brandSignTokenHash: tokenHash },
      include: { inquiry: true },
    });
    assert(
      agreement && agreement.status === "CREATOR_SIGNED",
      "INVALID_OR_EXPIRED_TOKEN",
      "Counter-signature token is invalid, expired, or already executed.",
      404,
    );

    const maskedEmail = maskEmailForCertificate(parsed.signerEmail);
    const row = await tx.partnershipAgreement.update({
      where: { id: agreement.id },
      data: {
        status: "EXECUTED",
        brandSignerName: parsed.signerName,
        brandSignerEmailMask: maskedEmail,
        brandSignedAt: now,
        brandSignTokenHash: null, // Single-use token burned on execution
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: null,
        action: "PARTNERSHIP_AGREEMENT_EXECUTED",
        targetId: row.id,
        details: jsonValue({
          inquiryId: agreement.inquiryId,
          brandName: agreement.inquiry.brandName,
          brandSignerEmailMask: maskedEmail,
          termsHashSha256: row.termsHashSha256,
        }),
      },
    });

    await notifyUser(tx, {
      userId: agreement.creatorId,
      kind: "PARTNERSHIP_AGREEMENT_EXECUTED",
      titleKey: "p28NotifAgreementExecuted",
      bodyParams: {
        brand: agreement.inquiry.brandName,
        title: row.title,
      },
      href: "/app/creator",
    });

    return row;
  });

  return {
    id: updated.id,
    status: updated.status,
    title: updated.title,
    termsHashSha256: updated.termsHashSha256,
    brandSignerName: updated.brandSignerName,
    brandSignerEmailMask: updated.brandSignerEmailMask,
    brandSignedAt: updated.brandSignedAt?.toISOString() ?? now.toISOString(),
  };
}

export async function exportInquiryAgreementJson(user: User, inquiryId: string) {
  const inquiry = await db.brandInquiry.findFirst({
    where: {
      id: inquiryId,
      ...(user.roles.includes("ADMIN") ? {} : { creatorId: user.id }),
    },
    include: {
      agreement: true,
      creator: { select: { id: true, handle: true, displayName: true } },
    },
  });
  assert(inquiry && inquiry.agreement, "NOT_FOUND", "Partnership agreement not found.", 404);
  const a = inquiry.agreement;

  const payload = {
    schema: "ruvora.partnership_agreement.v1" as const,
    environment: isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    agreementId: a.id,
    inquiryId: inquiry.id,
    creatorHandle: inquiry.creator.handle ?? inquiry.creator.id,
    creatorDisplayName: inquiry.creator.displayName,
    brandName: inquiry.brandName,
    title: a.title,
    deliverablesSummary: a.deliverablesSummary,
    compensationLabel: a.compensationLabel,
    timelineLabel: a.timelineLabel,
    usageRightsLabel: a.usageRightsLabel,
    status: a.status,
    termsHashSha256: a.termsHashSha256,
    creatorSignedAt: a.creatorSignedAt?.toISOString() ?? null,
    brandSignerName: a.brandSignerName || null,
    brandSignerEmailMask: a.brandSignerEmailMask || null,
    brandSignedAt: a.brandSignedAt?.toISOString() ?? null,
    zeroPlatformCustodyNotice:
      "Commercial collaboration record only. Does not directly mutate Ruvora ledger balances, RU, XP, or Event Points.",
    exportedAt: new Date().toISOString(),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(
    user.id,
    "PARTNERSHIP_AGREEMENT_JSON",
    canonicalPayloadSha256,
  );

  return {
    filename: `ruvora-agreement-${a.id}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    watermarkCode: wm.code,
    envelope: {
      schema: "ruvora.partnership_agreement.v1",
      payload,
      canonicalPayloadSha256,
      signature,
      watermarkCode: wm.code,
    },
  };
}

export async function generateInquiryAgreementPdf(user: User, inquiryId: string) {
  const exported = await exportInquiryAgreementJson(user, inquiryId);
  const p = exported.envelope.payload;

  const lines: PdfLine[] = [
    { text: "DEAL ROOM COLLABORATION AGREEMENT CERTIFICATE", size: 13, bold: true },
    { text: `Status: ${p.status}  |  Agreement ID: ${p.agreementId}`, bold: true, gapBefore: 6 },
    { text: `Title: ${p.title}`, size: 11, bold: true, gapBefore: 10 },
    { text: `Creator: ${p.creatorDisplayName} (@${p.creatorHandle})`, gapBefore: 6 },
    { text: `Brand / Partner: ${p.brandName}` },
    { text: `Compensation: ${p.compensationLabel}`, gapBefore: 8 },
    { text: `Timeline: ${p.timelineLabel}` },
    { text: `Usage Rights: ${p.usageRightsLabel}` },
    { text: "Deliverables Scope:", bold: true, gapBefore: 10 },
    { text: p.deliverablesSummary.slice(0, 92) },
    ...(p.deliverablesSummary.length > 92 ? [{ text: p.deliverablesSummary.slice(92, 184) }] : []),
    ...(p.deliverablesSummary.length > 184
      ? [{ text: p.deliverablesSummary.slice(184, 276) }]
      : []),
    { text: "Cryptographic Signature & Execution Trail:", bold: true, gapBefore: 12 },
    { text: `Terms SHA-256: ${p.termsHashSha256}`, size: 8 },
    { text: `Creator Signed At: ${p.creatorSignedAt ?? "Pending"}` },
    {
      text: `Brand Counter-Signer: ${p.brandSignerName ? `${p.brandSignerName} (${p.brandSignerEmailMask})` : "Pending"}`,
    },
    { text: `Brand Signed At: ${p.brandSignedAt ?? "Pending"}` },
    { text: `Ed25519 Key ID: ${exported.envelope.signature.keyId}`, size: 8, gapBefore: 8 },
    { text: `Forensic Watermark: ${exported.watermarkCode}`, size: 8 },
    {
      text: "Verify offline JSON certificate on /verify-receipt or via pnpm ledger:verify-receipt --pin.",
      size: 8,
      gapBefore: 8,
    },
  ];

  const buffer = buildPdfDocument(`Deal Room Agreement - ${p.brandName}`, lines);
  const sha256 = sha256Hex(buffer);

  return {
    buffer,
    sha256,
    watermarkCode: exported.watermarkCode,
    filename: `ruvora-deal-agreement-${p.agreementId}.pdf`,
  };
}

// ============================================================================
// 7. Automated UGC Deliverable Proof Pre-Check (0 DB Writes, Static Zero-SSRF)
// ============================================================================

export async function precheckUgcDeliverable(user: User, input: unknown) {
  await limitRate("ugc-precheck", user.id, 60, 60);
  const parsed = ugcPrecheckRequestSchema.parse(input);
  const blockedRows = await db.blockedDomain.findMany({
    select: { domain: true },
    take: 500,
  });
  return evaluateUgcDeliverablePrecheck({
    url: parsed.url,
    captionText: parsed.captionText,
    expectedPromoCode: parsed.expectedPromoCode,
    expectedTrackingSlug: parsed.expectedTrackingSlug,
    expectedCreatorHandle: parsed.expectedCreatorHandle,
    blockedDomains: blockedRows.map((b) => b.domain),
  });
}

// ============================================================================
// 8. Admin Revenue & Margin P&L Console by Origin (Admin MFA + Watermark)
// ============================================================================

export async function getAdminRevenuePnlReport(
  user: User,
  sessionToken: string | undefined,
  format: "json" | "signed" | "csv" | "svg" = "json",
) {
  requireRole(user, "ADMIN");
  if (!isDevelopment() || format !== "json") {
    await requireFreshMfa(user, sessionToken);
  }

  const [revenueEntries, distPoolAgg] = await Promise.all([
    db.ledgerEntry.findMany({
      where: { accountId: "platform:revenue" },
      select: {
        amountMinor: true,
        transaction: { select: { kind: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
    }),
    db.ledgerEntry.aggregate({
      where: { accountId: "platform:distribution-pool" },
      _sum: { amountMinor: true },
    }),
  ]);

  const summary = buildRevenuePnlSummary({
    revenueEntries: revenueEntries.map((r) => ({
      kind: r.transaction.kind,
      amountMinor: r.amountMinor,
    })),
    distributionPoolMinor: distPoolAgg._sum.amountMinor ?? 0n,
  });

  const payload = {
    schema: "ruvora.revenue_pnl_report.v1" as const,
    environment: isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    simulatedNotice: isDevelopment()
      ? "Development simulated EUR revenue P&L report — isolated from production."
      : null,
    currency: "EUR" as const,
    generatedAt: new Date().toISOString(),
    ...summary,
  };

  if (format === "svg") {
    const svg = buildRevenuePnlStackedSvg({
      title: "Ruvora Platform Revenue P&L Breakdown",
      subtitle: isDevelopment()
        ? `Simulated Dev Accounting · ${payload.generatedAt.slice(0, 10)} · Separate from Distribution Pool`
        : `Official Subledger · ${payload.generatedAt.slice(0, 10)} · Separate from Distribution Pool`,
      totalEurFormatted: formatEurMinor(BigInt(summary.totalPlatformRevenueMinor)),
      origins: summary.origins.map((o) => ({
        label: o.kind,
        amountMinor: o.amountMinor,
        shareBps: o.shareBps,
      })),
    });
    const sha256 = sha256Hex(svg);
    const wm = await stampForensicWatermark(user.id, "ADMIN_REVENUE_PNL_SVG", sha256);
    return {
      format: "svg" as const,
      svg,
      sha256,
      watermarkCode: wm.code,
      filename: `ruvora-revenue-pnl-${new Date().toISOString().slice(0, 10)}.svg`,
    };
  }

  if (format === "csv") {
    const header = ["origin_kind", "transactions_count", "amount_minor_eur", "share_bps"];
    const lines = [
      header.join(","),
      ...summary.origins.map((row) =>
        [csvSafeCell(row.kind), String(row.txCount), row.amountMinor, String(row.shareBps)].join(
          ",",
        ),
      ),
      [
        csvSafeCell("TOTAL_PLATFORM_REVENUE"),
        String(summary.totalEntriesCount),
        summary.totalPlatformRevenueMinor,
        "10000",
      ].join(","),
      [
        csvSafeCell("GLOBAL_DISTRIBUTION_POOL_SEPARATE"),
        "-",
        summary.distributionPoolMinor,
        "-",
      ].join(","),
    ];
    const csv = lines.join("\n") + "\n";
    const sha256 = sha256Hex(csv);
    const wm = await stampForensicWatermark(user.id, "ADMIN_REVENUE_PNL_CSV", sha256);
    return {
      format: "csv" as const,
      csv,
      sha256,
      watermarkCode: wm.code,
      filename: `ruvora-revenue-pnl-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  }

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  if (format === "signed") {
    const wm = await stampForensicWatermark(
      user.id,
      "ADMIN_REVENUE_PNL_JSON",
      canonicalPayloadSha256,
    );
    return {
      format: "signed" as const,
      filename: `ruvora-revenue-pnl-${new Date().toISOString().slice(0, 10)}.json`,
      canonicalPayloadSha256,
      ed25519Signature: signature.signatureBase64Url,
      watermarkCode: wm.code,
      envelope: {
        schema: "ruvora.revenue_pnl_report.v1",
        payload,
        canonicalPayloadSha256,
        signature,
        watermarkCode: wm.code,
      },
    };
  }

  return {
    format: "json" as const,
    summary,
    payload,
    canonicalPayloadSha256,
    ed25519KeyId: signature.keyId,
  };
}

// ============================================================================
// 9. Recurring Weekly Brief & Agency Digest Scheduling (Worker Batch)
// ============================================================================

export async function getPersonalDigestSchedule(user: User) {
  const row = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      weeklyBriefDigestEnabled: true,
      lastWeeklyBriefSentAt: true,
    },
  });
  return {
    enabled: row.weeklyBriefDigestEnabled,
    lastSentAt: row.lastWeeklyBriefSentAt?.toISOString() ?? null,
  };
}

export async function updatePersonalDigestSchedule(user: User, input: unknown) {
  await assertUserNotTravelLocked(user.id, "DIGEST_SCHEDULE_UPDATE");
  const parsed = digestScheduleSchema.parse(input);
  const updated = await atomic(async (tx) => {
    const row = await tx.user.update({
      where: { id: user.id },
      data: { weeklyBriefDigestEnabled: parsed.enabled },
      select: { weeklyBriefDigestEnabled: true, lastWeeklyBriefSentAt: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WEEKLY_BRIEF_SCHEDULE_UPDATED",
        targetId: user.id,
        details: jsonValue({ enabled: row.weeklyBriefDigestEnabled }),
      },
    });
    return row;
  });
  return {
    enabled: updated.weeklyBriefDigestEnabled,
    lastSentAt: updated.lastWeeklyBriefSentAt?.toISOString() ?? null,
  };
}

export async function updateWorkspaceDigestSchedule(
  user: User,
  workspaceId: string | undefined,
  input: unknown,
) {
  await assertUserNotTravelLocked(user.id, "WORKSPACE_DIGEST_SCHEDULE_UPDATE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const parsed = digestScheduleSchema.parse(input);
  const updated = await atomic(async (tx) => {
    const row = await tx.user.update({
      where: { id: ws.ownerId },
      data: { workspaceWeeklyDigestEnabled: parsed.enabled },
      select: { workspaceWeeklyDigestEnabled: true, lastWorkspaceDigestSentAt: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WORKSPACE_DIGEST_SCHEDULE_UPDATED",
        targetId: ws.ownerId,
        details: jsonValue({ enabled: row.workspaceWeeklyDigestEnabled }),
      },
    });
    return row;
  });
  return {
    ownerId: ws.ownerId,
    enabled: updated.workspaceWeeklyDigestEnabled,
    lastSentAt: updated.lastWorkspaceDigestSentAt?.toISOString() ?? null,
  };
}

/**
 * Worker batch: dispatches encrypted WEEKLY_DIGEST_READY emails at most once per 7 days
 * for members and advertiser workspaces that explicitly opted in.
 */
export async function dispatchScheduledDigestsBatch(now: Date = new Date()): Promise<{
  personalDispatched: number;
  workspaceDispatched: number;
}> {
  const candidates = await db.user.findMany({
    where: {
      suspended: false,
      OR: [{ weeklyBriefDigestEnabled: true }, { workspaceWeeklyDigestEnabled: true }],
    },
    select: {
      id: true,
      email: true,
      locale: true,
      displayName: true,
      antiPhishingCiphertext: true,
      weeklyBriefDigestEnabled: true,
      lastWeeklyBriefSentAt: true,
      workspaceWeeklyDigestEnabled: true,
      lastWorkspaceDigestSentAt: true,
    },
    take: 200,
  });

  let personalDispatched = 0;
  let workspaceDispatched = 0;

  for (const u of candidates) {
    if (u.weeklyBriefDigestEnabled && isDigestDue(u.lastWeeklyBriefSentAt, now)) {
      await atomic(async (tx) => {
        await tx.user.update({
          where: { id: u.id },
          data: { lastWeeklyBriefSentAt: now },
        });
        await queueSecurityMail(tx, u, "WEEKLY_DIGEST_READY", {
          scope: "PERSONAL",
          displayName: u.displayName,
          url: `${appOrigin()}/app`,
        });
      });
      personalDispatched += 1;
    }

    if (u.workspaceWeeklyDigestEnabled && isDigestDue(u.lastWorkspaceDigestSentAt, now)) {
      await atomic(async (tx) => {
        await tx.user.update({
          where: { id: u.id },
          data: { lastWorkspaceDigestSentAt: now },
        });
        await queueSecurityMail(tx, u, "WEEKLY_DIGEST_READY", {
          scope: "WORKSPACE",
          displayName: u.displayName,
          url: `${appOrigin()}/app/advertiser?tab=ops`,
        });
      });
      workspaceDispatched += 1;
    }
  }

  return { personalDispatched, workspaceDispatched };
}

// ============================================================================
// 10. Alert Rules V2 Read-Only Dry-Run Evaluator (0 DB Writes, Zero Cooldown Mutation)
// ============================================================================

export async function dryRunUserAlertRule(user: User, ruleId: string, now: Date = new Date()) {
  const rule = await db.userAlertRule.findFirst({
    where: { id: ruleId, userId: user.id },
  });
  assert(rule, "NOT_FOUND", "Alert rule not found.", 404);

  const metric = rule.metric as UserAlertMetric;
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  let currentValue: number | null = null;

  if (metric === "CAMPAIGN_BUDGET_LOW") {
    const campaigns = await db.campaign.findMany({
      where: { advertiserId: user.id, state: "ACTIVE" },
      select: { id: true, budgetMinor: true },
    });
    if (campaigns.length > 0) {
      const spentGroups = await db.activity.groupBy({
        by: ["campaignId"],
        where: { campaignId: { in: campaigns.map((c) => c.id) }, state: "VALIDATED" },
        _sum: { billableMinor: true },
      });
      const spentMap = new Map(spentGroups.map((g) => [g.campaignId, g._sum.billableMinor ?? 0n]));
      let minPct = 100;
      for (const c of campaigns) {
        if (c.budgetMinor <= 0n) continue;
        const spent = spentMap.get(c.id) ?? 0n;
        const remaining = c.budgetMinor > spent ? c.budgetMinor - spent : 0n;
        const pct = Number((remaining * 100n) / c.budgetMinor);
        if (pct < minPct) minPct = pct;
      }
      currentValue = minPct;
    }
  } else if (metric === "CLICKS_7D_THRESHOLD") {
    const links = await db.shareLink.findMany({
      where: { ownerId: user.id },
      select: { id: true },
    });
    currentValue =
      links.length > 0
        ? await db.attributionContext.count({
            where: {
              shareLinkId: { in: links.map((l) => l.id) },
              firstTouchAt: { gte: since7d },
            },
          })
        : 0;
  } else if (metric === "CONVERSIONS_7D_THRESHOLD") {
    currentValue = await db.activity.count({
      where: {
        OR: [{ userId: user.id }, { creatorId: user.id }],
        state: "VALIDATED",
        createdAt: { gte: since7d },
      },
    });
  } else if (metric === "EVENT_ENDING_SOON") {
    const activeEvents = await db.event.findMany({
      where: {
        state: "ACTIVE",
        endAt: { gt: now },
        OR: [{ sponsorId: user.id }, { points: { some: { userId: user.id } } }],
      },
      select: { endAt: true },
    });
    if (activeEvents.length > 0) {
      currentValue = Math.min(
        ...activeEvents.map((e) => Math.ceil((e.endAt.getTime() - now.getTime()) / 3_600_000)),
      );
    }
  }

  const thresholdMatched = doesAlertRuleTrigger({
    metric,
    thresholdValue: rule.thresholdValue,
    currentValue,
    lastTriggeredAt: null,
    now,
  });

  const wouldTriggerNow = doesAlertRuleTrigger({
    metric,
    thresholdValue: rule.thresholdValue,
    currentValue,
    lastTriggeredAt: rule.lastTriggeredAt,
    now,
  });

  const cooldownActive = thresholdMatched && !wouldTriggerNow;

  return {
    dryRun: true,
    dbWrites: 0,
    ruleId: rule.id,
    name: rule.name,
    metric: rule.metric,
    thresholdValue: rule.thresholdValue,
    currentValue,
    thresholdMatched,
    wouldTriggerNow,
    cooldownActive,
    triggerCount: rule.triggerCount,
    lastTriggeredAt: rule.lastTriggeredAt?.toISOString() ?? null,
    evaluatedAt: now.toISOString(),
  };
}
