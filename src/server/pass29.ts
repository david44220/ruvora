import { createHash, randomBytes } from "node:crypto";
import type { AccountKind, Prisma, User } from "@prisma/client";
import { atomic, db, jsonValue, type Tx } from "./db";
import { assert, AppError } from "./errors";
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
import {
  evaluateUgcDeliverablePrecheck,
  FEATURED_BOOST_PACKAGES,
  MAX_CONCURRENT_FEATURED_BOOSTS,
  PRIORITY_REVIEW_FEE_MINOR,
  SAAS_PLANS,
} from "../lib/pass28";
import {
  applyStorePromoDiscount,
  applyWorkspaceVerifiedBadgeSchema,
  COMMERCE_VELOCITY_MAX_DAILY_MINOR,
  COMMERCE_VELOCITY_MAX_HOURLY_TX,
  computeDealEscrowSplit,
  CREATOR_PLANS,
  CREATOR_SPOTLIGHT_PACKAGES,
  createCreatorSpotlightBoostSchema,
  createStorePromoCodeSchema,
  DEAL_ESCROW_PLATFORM_FEE_BPS,
  evaluateCommerceVelocity,
  fundPartnershipEscrowSchema,
  getBillingCyclePeriodBounds,
  getCreatorPlanConfig,
  getCreatorPlanFeeMinor,
  inviteEventCoHostSchema,
  KYB_VERIFICATION_FEE_MINOR,
  MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
  MAX_EVENT_COHOSTS,
  MAX_STORE_PROMO_CODES,
  normalizeStorePromoCode,
  normalizeWhiteLabelTheme,
  respondEventCoHostSchema,
  reviewWorkspaceVerifiedBadgeSchema,
  settlePartnershipEscrowSchema,
  submitEscrowDeliverableSchema,
  updateCreatorSubscriptionSchema,
  updateStorePromoCodeSchema,
  WORKSPACE_ANNUAL_FEES_MINOR,
  type BillingCycle,
  type CreatorPlanCode,
  type StorePromoDiscountType,
  type WhiteLabelTheme,
} from "../lib/pass29";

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

async function assertSafePublicUrl(url: string, actorId: string): Promise<string> {
  const precheck = evaluateUgcDeliverablePrecheck({ url });
  assert(
    precheck.valid && precheck.normalizedUrl,
    "INVALID_URL",
    "URL must be a valid public HTTPS URL without private hosts or IDN homoglyphs.",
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
// 1. Commerce Velocity Guard (Anti-Abuse & AML Ceiling + Durable Audit)
// ============================================================================

/**
 * Enforces sliding 24h volume (€2,000) & 1h count (15 tx) ceilings per buyer/supporter.
 * On block, writes a durable AuditLog OUTSIDE any rolled-back transaction (ADR-005)
 * so Admin Threat Radar always surfaces velocity blocks.
 */
export async function assertCommerceVelocityAllowed(
  userId: string,
  incomingMinor: bigint,
  contextKind:
    | "CREATOR_STORE_SALE"
    | "CREATOR_SUPPORT_TIP"
    | "CREATOR_MEMBERSHIP_FEE"
    | "UGC_USAGE_LICENSE_FEE",
): Promise<void> {
  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60_000);
  const since1h = new Date(now.getTime() - 60 * 60_000);

  const [orders24h, tips24h, clubs24h, ugc24h, orders1h, tips1h, clubs1h, ugc1h] =
    await Promise.all([
      db.creatorStoreOrder.aggregate({
        where: { buyerId: userId, createdAt: { gte: since24h } },
        _sum: { grossMinor: true },
      }),
      db.creatorSupportTip.aggregate({
        where: { supporterId: userId, createdAt: { gte: since24h } },
        _sum: { grossMinor: true },
      }),
      db.creatorMembershipSubscription.aggregate({
        where: { memberId: userId, createdAt: { gte: since24h } },
        _sum: { monthlyGrossMinor: true },
      }),
      db.ugcUsageRightsLicense.aggregate({
        where: { brandUserId: userId, createdAt: { gte: since24h } },
        _sum: { grossMinor: true },
      }),
      db.creatorStoreOrder.count({
        where: { buyerId: userId, createdAt: { gte: since1h } },
      }),
      db.creatorSupportTip.count({
        where: { supporterId: userId, createdAt: { gte: since1h } },
      }),
      db.creatorMembershipSubscription.count({
        where: { memberId: userId, createdAt: { gte: since1h } },
      }),
      db.ugcUsageRightsLicense.count({
        where: { brandUserId: userId, createdAt: { gte: since1h } },
      }),
    ]);

  const last24hMinor =
    (orders24h._sum.grossMinor ?? 0n) +
    (tips24h._sum.grossMinor ?? 0n) +
    (clubs24h._sum.monthlyGrossMinor ?? 0n) +
    (ugc24h._sum.grossMinor ?? 0n);
  const last1hCount = orders1h + tips1h + clubs1h + ugc1h;

  const verdict = evaluateCommerceVelocity({
    last24hMinor,
    last1hCount,
    incomingMinor,
  });

  if (!verdict.allowed) {
    // Durable security audit recorded OUTSIDE any rolled-back transaction
    await db.auditLog.create({
      data: {
        actorId: userId,
        action: "COMMERCE_VELOCITY_BLOCKED",
        targetId: userId,
        details: jsonValue({
          contextKind,
          reasonCode: verdict.reasonCode,
          incomingMinor: incomingMinor.toString(),
          projected24hMinor: verdict.projected24hMinor.toString(),
          dailyLimitMinor: verdict.dailyLimitMinor.toString(),
          projected1hCount: verdict.projected1hCount,
          hourlyCountLimit: verdict.hourlyCountLimit,
        }),
      },
    });
    throw new AppError(
      "COMMERCE_VELOCITY_BLOCKED",
      verdict.reasonCode === "HOURLY_COUNT_LIMIT"
        ? `Hourly commerce transaction limit (${COMMERCE_VELOCITY_MAX_HOURLY_TX}/h) exceeded. Please wait before submitting another purchase or tip.`
        : `Rolling 24h commerce volume ceiling (${formatEurMinor(COMMERCE_VELOCITY_MAX_DAILY_MINOR)}) exceeded.`,
      429,
    );
  }
}

// ============================================================================
// 2. Creator Pro Membership (CreatorSubscription — 97/3 Split, 0 RU / 0 XP)
// ============================================================================

export interface ActiveCreatorPlanSummary {
  planCode: CreatorPlanCode;
  billingCycle: BillingCycle;
  commerceFeeBps: bigint;
  maxStoreProducts: number;
  maxAlertRules: number;
  whiteLabelMediaKit: boolean;
  mediaKitTheme: WhiteLabelTheme;
  hideRuvoraFooter: boolean;
}

export async function getActiveCreatorPlanSummary(
  client: Prisma.TransactionClient | typeof db,
  userId: string,
  now: Date = new Date(),
): Promise<ActiveCreatorPlanSummary> {
  const sub = await client.creatorSubscription.findUnique({ where: { userId } });
  const isPro = Boolean(
    sub && sub.planCode === "CREATOR_PRO" && sub.status === "ACTIVE" && sub.currentPeriodEnd > now,
  );
  const cfg = getCreatorPlanConfig(isPro ? "CREATOR_PRO" : "FREE");
  return {
    planCode: cfg.code,
    billingCycle: (sub?.billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY") as BillingCycle,
    commerceFeeBps: cfg.commerceFeeBps,
    maxStoreProducts: cfg.maxStoreProducts,
    maxAlertRules: cfg.maxAlertRules,
    whiteLabelMediaKit: cfg.whiteLabelMediaKit,
    mediaKitTheme: isPro ? normalizeWhiteLabelTheme(sub?.mediaKitTheme) : "obsidian_gold",
    hideRuvoraFooter: isPro ? Boolean(sub?.hideRuvoraFooter) : false,
  };
}

export async function getCreatorSubscription(user: User) {
  requireRole(user, "CREATOR");
  const now = new Date();
  const [sub, storeProductsUsed, alertRulesUsed, walletAgg] = await Promise.all([
    db.creatorSubscription.findUnique({ where: { userId: user.id } }),
    db.creatorStoreProduct.count({ where: { creatorId: user.id, active: true } }),
    db.userAlertRule.count({ where: { userId: user.id } }),
    db.ledgerEntry.aggregate({
      where: { accountId: `user:${user.id}` },
      _sum: { amountMinor: true },
    }),
  ]);

  const activeCycle: BillingCycle = sub?.billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY";
  const period = getBillingCyclePeriodBounds(activeCycle, now);
  const isPro = Boolean(
    sub && sub.planCode === "CREATOR_PRO" && sub.status === "ACTIVE" && sub.currentPeriodEnd > now,
  );
  const plan = getCreatorPlanConfig(isPro ? "CREATOR_PRO" : "FREE");

  return {
    planCode: plan.code,
    billingCycle: activeCycle,
    status: sub?.status ?? "ACTIVE",
    feeMinor: (isPro ? (sub?.feeMinor ?? plan.monthlyFeeMinor) : 0n).toString(),
    commerceFeeBps: Number(plan.commerceFeeBps),
    currentPeriodKey: sub?.currentPeriodKey ?? period.periodKey,
    currentPeriodStart: (sub?.currentPeriodStart ?? period.start).toISOString(),
    currentPeriodEnd: (sub?.currentPeriodEnd ?? period.end).toISOString(),
    mediaKitTheme: isPro ? normalizeWhiteLabelTheme(sub?.mediaKitTheme) : "obsidian_gold",
    hideRuvoraFooter: isPro ? Boolean(sub?.hideRuvoraFooter) : false,
    lastLedgerTransactionId: sub?.lastLedgerTransactionId ?? null,
    quotas: {
      maxStoreProducts: plan.maxStoreProducts,
      maxAlertRules: plan.maxAlertRules,
      whiteLabelMediaKit: plan.whiteLabelMediaKit,
    },
    usage: {
      storeProductsUsed,
      alertRulesUsed,
    },
    userAvailableMinor: (walletAgg._sum.amountMinor ?? 0n).toString(),
    demoFundingAvailable: isDevelopment() && process.env.ALLOW_DEMO_FUNDING === "true",
    plansCatalog: Object.values(CREATOR_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: p.annualFeeMinor.toString(),
      commerceFeeBps: Number(p.commerceFeeBps),
      maxStoreProducts: p.maxStoreProducts,
      maxAlertRules: p.maxAlertRules,
      whiteLabelMediaKit: p.whiteLabelMediaKit,
    })),
    development: isDevelopment(),
    isDemo: Boolean(sub?.isDemo || user.isDemo || isDevelopment()),
  };
}

export async function updateCreatorSubscription(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("creator-sub-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "CREATOR_SUBSCRIPTION_UPDATE");
  const parsed = updateCreatorSubscriptionSchema.parse(input);
  const targetPlan = CREATOR_PLANS[parsed.planCode];
  const targetCycle: BillingCycle = parsed.billingCycle;
  const targetFeeMinor = getCreatorPlanFeeMinor(targetPlan.code, targetCycle);
  const now = new Date();
  const period = getBillingCyclePeriodBounds(targetCycle, now);
  const dev = isDevelopment();

  if (targetFeeMinor > 0n) {
    const breaker = await getWithdrawalsCircuitBreakerState();
    assert(
      !breaker.active,
      "COMMERCE_PAUSED",
      "Monetary transfers are temporarily paused by platform security.",
      503,
    );
  }
  if (parsed.paymentSource === "SIMULATED_CLEARING") {
    assert(
      dev && process.env.ALLOW_DEMO_FUNDING === "true",
      "DEMO_FUNDING_DISABLED",
      "Simulated clearing payments are only available in development demo mode.",
      403,
    );
  }

  const result = await atomic(async (tx) => {
    const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    assert(
      !fresh.suspended && !fresh.economicHold,
      "ACCOUNT_HOLD",
      "Account is on hold or suspended.",
      403,
    );

    const existing = await tx.creatorSubscription.findUnique({ where: { userId: user.id } });

    // Prevent double-charging within the same billing period or active annual window
    const sameActivePeriod = Boolean(
      existing &&
      existing.status === "ACTIVE" &&
      existing.currentPeriodEnd > now &&
      (existing.currentPeriodKey === period.periodKey ||
        (existing.billingCycle === "ANNUAL" && targetCycle === "MONTHLY")),
    );
    const alreadyPaidMinor = sameActivePeriod ? (existing?.feeMinor ?? 0n) : 0n;
    const chargeMinor = targetFeeMinor > alreadyPaidMinor ? targetFeeMinor - alreadyPaidMinor : 0n;

    let ledgerTxId: string | null = existing?.lastLedgerTransactionId ?? null;
    if (chargeMinor > 0n) {
      const debitEntry =
        parsed.paymentSource === "SIMULATED_CLEARING"
          ? {
              accountId: "platform:cash-clearing",
              kind: "CASH_CLEARING" as const,
              amountMinor: -chargeMinor,
            }
          : {
              accountId: `user:${user.id}`,
              kind: "USER_PAYABLE" as const,
              userId: user.id,
              amountMinor: -chargeMinor,
            };

      const txRec = await postZeroSumTransfer(tx, {
        key: `creator-pro:${user.id}:${period.periodKey}:${targetPlan.code}:${targetCycle}`,
        kind: "CREATOR_PRO_SUBSCRIPTION_FEE",
        referenceId: `creator:${user.id}:${period.periodKey}`,
        description: `Ruvora ${targetPlan.code} (${targetCycle}) membership (${period.periodKey})`,
        isDemo: dev || fresh.isDemo,
        entries: [
          debitEntry,
          {
            accountId: "platform:revenue",
            kind: "PLATFORM_REVENUE",
            amountMinor: chargeMinor,
          },
        ],
      });
      ledgerTxId = txRec.id;
    }

    const effectiveTheme: WhiteLabelTheme = targetPlan.whiteLabelMediaKit
      ? normalizeWhiteLabelTheme(parsed.mediaKitTheme)
      : "obsidian_gold";
    const effectiveHideFooter = targetPlan.whiteLabelMediaKit
      ? Boolean(parsed.hideRuvoraFooter)
      : false;
    const effectiveFeeMinor = sameActivePeriod
      ? targetFeeMinor > alreadyPaidMinor
        ? targetFeeMinor
        : alreadyPaidMinor
      : targetFeeMinor;

    const saved = await tx.creatorSubscription.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        planCode: targetPlan.code,
        billingCycle: targetCycle,
        status: "ACTIVE",
        feeMinor: effectiveFeeMinor,
        currentPeriodKey: period.periodKey,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        mediaKitTheme: effectiveTheme,
        hideRuvoraFooter: effectiveHideFooter,
        lastLedgerTransactionId: ledgerTxId,
        isDemo: dev || fresh.isDemo,
      },
      update: {
        planCode: targetPlan.code,
        billingCycle:
          existing &&
          existing.billingCycle === "ANNUAL" &&
          existing.currentPeriodEnd > now &&
          targetPlan.code === "CREATOR_PRO"
            ? "ANNUAL"
            : targetCycle,
        status: "ACTIVE",
        feeMinor: effectiveFeeMinor,
        currentPeriodKey:
          existing &&
          existing.billingCycle === "ANNUAL" &&
          existing.currentPeriodEnd > now &&
          targetPlan.code === "CREATOR_PRO"
            ? existing.currentPeriodKey
            : period.periodKey,
        currentPeriodStart:
          existing &&
          existing.billingCycle === "ANNUAL" &&
          existing.currentPeriodEnd > now &&
          targetPlan.code === "CREATOR_PRO"
            ? existing.currentPeriodStart
            : period.start,
        currentPeriodEnd:
          existing &&
          existing.billingCycle === "ANNUAL" &&
          existing.currentPeriodEnd > now &&
          targetPlan.code === "CREATOR_PRO"
            ? existing.currentPeriodEnd
            : period.end,
        mediaKitTheme: effectiveTheme,
        hideRuvoraFooter: effectiveHideFooter,
        lastLedgerTransactionId: ledgerTxId,
        isDemo: dev || fresh.isDemo,
      },
    });

    if (chargeMinor > 0n) {
      await tx.termsConsentRecord.create({
        data: {
          userId: user.id,
          contextKind: "CREATOR_PRO",
          termsVersion: "2027.01.v1",
          termsHashSha256: sha256Hex(
            `CREATOR_PRO:2027.01.v1:${saved.planCode}:${saved.billingCycle}`,
          ),
          referenceId: saved.id,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_SUBSCRIPTION_UPDATED",
        targetId: saved.id,
        details: jsonValue({
          planCode: saved.planCode,
          billingCycle: saved.billingCycle,
          periodKey: saved.currentPeriodKey,
          chargedMinor: chargeMinor.toString(),
          commerceFeeBps: Number(targetPlan.commerceFeeBps),
          mediaKitTheme: saved.mediaKitTheme,
          hideRuvoraFooter: saved.hideRuvoraFooter,
          ledgerTransactionId: ledgerTxId,
          zeroRuMinted: true,
        }),
      },
    });

    return { saved, chargeMinor };
  });

  const view = await getCreatorSubscription(user);
  return {
    ...view,
    chargedMinor: result.chargeMinor.toString(),
  };
}

export async function generateCreatorSubscriptionInvoicePdf(user: User) {
  const sub = await getCreatorSubscription(user);
  const dev = isDevelopment();
  const lines: PdfLine[] = [
    { text: "CREATOR PRO MEMBERSHIP INVOICE", size: 13, bold: true },
    {
      text: dev
        ? "DEVELOPMENT / SIMULATED ACCOUNTING STATEMENT - NOT A LIVE PAYMENT RECEIPT"
        : "OFFICIAL APPEND-ONLY SUBLEDGER CREATOR MEMBERSHIP INVOICE",
      size: 9,
      bold: true,
      gapBefore: 4,
    },
    { text: `Creator: ${user.displayName} (@${user.handle ?? user.id})`, gapBefore: 12 },
    {
      text: `Billing Cycle: ${sub.billingCycle}  |  Period: ${sub.currentPeriodKey} (${sub.currentPeriodStart.slice(0, 10)} to ${sub.currentPeriodEnd.slice(0, 10)})`,
    },
    { text: `Active Plan Tier: ${sub.planCode}`, bold: true, gapBefore: 8 },
    { text: `Period Plan Fee: ${formatEurMinor(BigInt(sub.feeMinor))}`, bold: true },
    {
      text: `Ledger Transaction ID: ${sub.lastLedgerTransactionId ?? "FREE TIER (0.00 EUR)"}`,
      gapBefore: 6,
    },
    { text: "Included Creator Capacities:", bold: true, gapBefore: 12 },
    {
      text: `- Storefront & Direct Tip Platform Fee: ${(sub.commerceFeeBps / 100).toFixed(2)}% (Creator receives ${((10000 - sub.commerceFeeBps) / 100).toFixed(2)}%)`,
    },
    {
      text: `- Active Storefront Products: ${sub.usage.storeProductsUsed} / ${sub.quotas.maxStoreProducts}`,
    },
    {
      text: `- Custom Alert Rules: ${sub.usage.alertRulesUsed} / ${sub.quotas.maxAlertRules}`,
    },
    {
      text: `- Media Kit Luxury Theme: ${sub.mediaKitTheme}  |  Hide Footer: ${sub.hideRuvoraFooter ? "Enabled" : "Disabled"}`,
    },
    {
      text: "Economic Separation Notice: Creator Pro fees credit PLATFORM_REVENUE exclusively and mint 0 RU, 0 XP, and 0 Event Points.",
      size: 8,
      gapBefore: 16,
    },
  ];

  const buffer = buildPdfDocument(`Creator Pro Invoice - ${sub.currentPeriodKey}`, lines);
  const sha256 = sha256Hex(buffer);
  const wm = await stampForensicWatermark(user.id, "CREATOR_PRO_INVOICE_PDF", sha256);

  return {
    buffer,
    sha256,
    watermarkCode: wm.code,
    filename: `ruvora-creator-pro-invoice-${sub.currentPeriodKey}.pdf`,
  };
}

// ============================================================================
// 3. Deal Room Partnership Escrow (92% Creator / 8% Platform, 23rd Schema)
// ============================================================================

function serializeEscrow(row: {
  id: string;
  agreementId: string;
  creatorId: string;
  brandOwnerId: string;
  grossMinor: bigint;
  platformFeeBps: number;
  platformFeeMinor: bigint;
  creatorNetMinor: bigint;
  currency: string;
  status: string;
  deliverableUrl: string | null;
  deliverablePrecheckScore: number | null;
  deliverableNote: string;
  deliverableSubmittedAt: Date | null;
  fundLedgerTransactionId: string;
  settlementLedgerTransactionId: string | null;
  settledAt: Date | null;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
  agreement?: {
    id: string;
    inquiryId: string;
    title: string;
    compensationLabel: string;
    timelineLabel: string;
    status: string;
    termsHashSha256: string;
  };
  creator?: { handle: string | null; displayName: string };
  brandOwner?: { displayName: string };
  milestones?: {
    id: string;
    sequence: number;
    title: string;
    amountMinor: bigint;
    status: string;
    deliverableUrl: string | null;
    deliverableNote: string;
    ugcPrecheckScore: number | null;
    deliverableSubmittedAt: Date | null;
    creatorNetMinor: bigint;
    platformFeeMinor: bigint;
    settledAt: Date | null;
  }[];
  dispute?: {
    id: string;
    status: string;
    openedByRole: string;
    reason: string;
    resolutionMode: string | null;
    creatorShareBps: number | null;
    resolvedAt: Date | null;
    createdAt: Date;
  } | null;
}) {
  return {
    id: row.id,
    agreementId: row.agreementId,
    inquiryId: row.agreement?.inquiryId ?? null,
    agreementTitle: row.agreement?.title ?? "",
    compensationLabel: row.agreement?.compensationLabel ?? "",
    timelineLabel: row.agreement?.timelineLabel ?? "",
    agreementTermsHashSha256: row.agreement?.termsHashSha256 ?? "",
    creatorHandle: row.creator?.handle ?? null,
    creatorDisplayName: row.creator?.displayName ?? "",
    brandDisplayName: row.brandOwner?.displayName ?? "",
    grossMinor: row.grossMinor.toString(),
    platformFeeBps: row.platformFeeBps,
    platformFeeMinor: row.platformFeeMinor.toString(),
    creatorNetMinor: row.creatorNetMinor.toString(),
    currency: row.currency,
    status: row.status,
    deliverableUrl: row.deliverableUrl,
    deliverablePrecheckScore: row.deliverablePrecheckScore,
    deliverableNote: row.deliverableNote,
    deliverableSubmittedAt: row.deliverableSubmittedAt?.toISOString() ?? null,
    fundLedgerTransactionId: row.fundLedgerTransactionId,
    settlementLedgerTransactionId: row.settlementLedgerTransactionId,
    settledAt: row.settledAt?.toISOString() ?? null,
    receiptUrl:
      row.status === "RELEASED" || row.status === "REFUNDED"
        ? `/api/deal-room/escrows/${row.id}/receipt.json`
        : null,
    milestones: (row.milestones ?? [])
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .map((m) => ({
        id: m.id,
        sequence: m.sequence,
        title: m.title,
        amountMinor: m.amountMinor.toString(),
        status: m.status,
        deliverableUrl: m.deliverableUrl,
        deliverableNote: m.deliverableNote,
        ugcPrecheckScore: m.ugcPrecheckScore,
        deliverableSubmittedAt: m.deliverableSubmittedAt?.toISOString() ?? null,
        creatorNetMinor: m.creatorNetMinor.toString(),
        platformFeeMinor: m.platformFeeMinor.toString(),
        settledAt: m.settledAt?.toISOString() ?? null,
      })),
    dispute: row.dispute
      ? {
          id: row.dispute.id,
          status: row.dispute.status,
          openedByRole: row.dispute.openedByRole,
          reason: row.dispute.reason,
          resolutionMode: row.dispute.resolutionMode,
          creatorShareBps: row.dispute.creatorShareBps,
          resolvedAt: row.dispute.resolvedAt?.toISOString() ?? null,
          createdAt: row.dispute.createdAt.toISOString(),
        }
      : null,
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDealEscrows(
  user: User,
  scope: "brand" | "creator" = "brand",
  workspaceId?: string,
) {
  if (scope === "creator") {
    requireRole(user, "CREATOR");
    const rows = await db.partnershipEscrow.findMany({
      where: { creatorId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: { select: { handle: true, displayName: true } },
        brandOwner: { select: { displayName: true } },
        milestones: { orderBy: { sequence: "asc" } },
        dispute: true,
      },
    });
    return {
      scope: "creator" as const,
      platformFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
      escrows: rows.map(serializeEscrow),
    };
  }

  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const [rows, balanceAgg] = await Promise.all([
    db.partnershipEscrow.findMany({
      where: { brandOwnerId: ws.ownerId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: { select: { handle: true, displayName: true } },
        brandOwner: { select: { displayName: true } },
        milestones: { orderBy: { sequence: "asc" } },
        dispute: true,
      },
    }),
    db.ledgerEntry.aggregate({
      where: { accountId: `advertiser:${ws.ownerId}` },
      _sum: { amountMinor: true },
    }),
  ]);

  return {
    scope: "brand" as const,
    ownerId: ws.ownerId,
    role: ws.role,
    platformFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
    advertiserAvailableMinor: (balanceAgg._sum.amountMinor ?? 0n).toString(),
    escrows: rows.map(serializeEscrow),
  };
}

export async function fundPartnershipEscrow(
  user: User,
  agreementId: string,
  input: unknown,
  workspaceId?: string,
) {
  await limitRate("deal-escrow-fund", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "DEAL_ESCROW_FUND");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = fundPartnershipEscrowSchema.parse(input);
  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );
  const dev = isDevelopment();

  const created = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(!owner.suspended && !owner.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);

    const agreement = await tx.partnershipAgreement.findUnique({
      where: { id: agreementId },
      include: {
        escrow: true,
        inquiry: { select: { brandName: true } },
        creator: {
          select: {
            id: true,
            email: true,
            locale: true,
            handle: true,
            displayName: true,
            suspended: true,
            economicHold: true,
            isDemo: true,
          },
        },
      },
    });
    assert(agreement, "NOT_FOUND", "Partnership agreement not found.", 404);
    assert(
      agreement.status === "EXECUTED",
      "AGREEMENT_NOT_EXECUTED",
      "Only fully counter-signed (EXECUTED) partnership agreements can be funded into escrow.",
      400,
    );
    assert(
      !agreement.escrow,
      "ESCROW_ALREADY_EXISTS",
      "An escrow is already funded for this partnership agreement.",
      409,
    );
    assert(
      agreement.creatorId !== ws.ownerId,
      "SELF_ESCROW_FORBIDDEN",
      "An advertiser workspace cannot fund a Deal Room escrow with itself.",
      400,
    );
    assert(
      !agreement.creator.suspended && !agreement.creator.economicHold,
      "CREATOR_UNAVAILABLE",
      "Creator account cannot currently receive partnership escrow.",
      409,
    );

    const split = computeDealEscrowSplit(BigInt(parsed.grossMinor));
    const escrowAccountId = `escrow:deal:${agreement.id}`;
    const isDemo = dev || owner.isDemo || agreement.creator.isDemo;

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `deal-escrow-fund:${agreement.id}`,
      kind: "DEAL_ESCROW_FUND",
      referenceId: agreement.id,
      description: `Deal Room escrow funded for agreement ${agreement.title} (@${agreement.creator.handle ?? agreement.creatorId})`,
      isDemo,
      entries: [
        {
          accountId: `advertiser:${ws.ownerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: ws.ownerId,
          amountMinor: -split.grossMinor,
        },
        {
          accountId: escrowAccountId,
          kind: "CAMPAIGN_ESCROW",
          amountMinor: split.grossMinor,
        },
      ],
    });

    const row = await tx.partnershipEscrow.create({
      data: {
        agreementId: agreement.id,
        creatorId: agreement.creatorId,
        brandOwnerId: ws.ownerId,
        grossMinor: split.grossMinor,
        platformFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
        platformFeeMinor: split.platformFeeMinor,
        creatorNetMinor: split.creatorNetMinor,
        currency: "EUR",
        status: "FUNDED",
        fundLedgerTransactionId: ledgerTx.id,
        isDemo,
      },
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: { select: { handle: true, displayName: true } },
        brandOwner: { select: { displayName: true } },
      },
    });

    await tx.termsConsentRecord.create({
      data: {
        userId: user.id,
        contextKind: "DEAL_ESCROW",
        termsVersion: "2027.01.v1",
        termsHashSha256: sha256Hex(`DEAL_ESCROW:2027.01.v1:${agreement.id}`),
        referenceId: row.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_FUNDED",
        targetId: row.id,
        details: jsonValue({
          agreementId: agreement.id,
          brandOwnerId: ws.ownerId,
          creatorId: agreement.creatorId,
          grossMinor: split.grossMinor.toString(),
          platformFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: agreement.creatorId,
      kind: "DEAL_ESCROW_FUNDED",
      titleKey: "p29NotifEscrowFunded",
      bodyParams: {
        title: agreement.title,
        grossEur: formatEurMinor(split.grossMinor),
      },
      href: "/app/creator",
    });

    await queueSecurityMail(tx, agreement.creator, "DEAL_ESCROW_EVENT", {
      eventType: "FUNDED",
      title: agreement.title,
      amountEur: formatEurMinor(split.grossMinor),
      url: `${appOrigin()}/app/creator`,
    });

    return row;
  });

  return serializeEscrow(created);
}

export async function submitEscrowDeliverable(user: User, escrowId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("deal-escrow-deliv", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "DEAL_ESCROW_DELIVERABLE");
  const parsed = submitEscrowDeliverableSchema.parse(input);
  const safeUrl = await assertSafePublicUrl(parsed.deliverableUrl, user.id);

  const blockedRows = await db.blockedDomain.findMany({ select: { domain: true }, take: 500 });
  const precheck = evaluateUgcDeliverablePrecheck({
    url: safeUrl,
    captionText: parsed.captionText,
    expectedCreatorHandle: user.handle ?? undefined,
    blockedDomains: blockedRows.map((b) => b.domain),
  });
  assert(precheck.valid, "INVALID_URL", "Deliverable proof URL failed safety pre-check.", 422);

  const updated = await atomic(async (tx) => {
    const existing = await tx.partnershipEscrow.findFirst({
      where: { id: escrowId, creatorId: user.id },
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        brandOwner: {
          select: { id: true, email: true, locale: true, displayName: true },
        },
        creator: { select: { handle: true, displayName: true } },
      },
    });
    assert(existing, "NOT_FOUND", "Partnership escrow not found.", 404);
    assert(
      existing.status === "FUNDED" || existing.status === "DELIVERABLE_SUBMITTED",
      "ESCROW_INVALID_STATE",
      "Deliverables can only be submitted on an open funded escrow.",
      409,
    );

    const now = new Date();
    const row = await tx.partnershipEscrow.update({
      where: { id: existing.id },
      data: {
        deliverableUrl: safeUrl,
        deliverablePrecheckScore: precheck.score,
        deliverableNote: parsed.deliverableNote,
        deliverableSubmittedAt: now,
        status: "DELIVERABLE_SUBMITTED",
      },
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: { select: { handle: true, displayName: true } },
        brandOwner: { select: { displayName: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_DELIVERABLE_SUBMITTED",
        targetId: row.id,
        details: jsonValue({
          agreementId: existing.agreementId,
          precheckScore: precheck.score,
          platform: precheck.detectedPlatform,
        }),
      },
    });

    await notifyUser(tx, {
      userId: existing.brandOwner.id,
      kind: "DEAL_ESCROW_DELIVERABLE",
      titleKey: "p29NotifEscrowDeliverable",
      bodyParams: {
        title: existing.agreement.title,
        creator: user.displayName,
      },
      href: "/app/advertiser?tab=ops",
    });

    return row;
  });

  return {
    escrow: serializeEscrow(updated),
    precheck,
  };
}

export async function settlePartnershipEscrow(
  user: User,
  escrowId: string,
  input: unknown,
  workspaceId?: string,
) {
  await limitRate("deal-escrow-settle", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "DEAL_ESCROW_SETTLE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = settlePartnershipEscrowSchema.parse(input);
  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const existing = await tx.partnershipEscrow.findFirst({
      where: { id: escrowId, brandOwnerId: ws.ownerId },
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: {
          select: {
            id: true,
            email: true,
            locale: true,
            handle: true,
            displayName: true,
          },
        },
        brandOwner: { select: { displayName: true } },
        milestones: { select: { id: true } },
        dispute: { select: { id: true, status: true } },
      },
    });
    assert(existing, "NOT_FOUND", "Partnership escrow not found.", 404);
    assert(
      existing.status === "FUNDED" || existing.status === "DELIVERABLE_SUBMITTED",
      "ESCROW_ALREADY_SETTLED",
      "This partnership escrow has already been settled.",
      409,
    );
    assert(
      !existing.dispute || existing.dispute.status === "RESOLVED",
      "ESCROW_UNDER_DISPUTE",
      "Escrow settlement is frozen while an active dispute is under 4-Eyes review.",
      409,
    );
    assert(
      existing.milestones.length === 0,
      "ESCROW_HAS_MILESTONES",
      "This escrow uses milestones. Settle each milestone individually.",
      409,
    );

    const escrowAccountId = `escrow:deal:${existing.agreementId}`;

    if (parsed.action === "RELEASE") {
      assert(
        existing.status === "DELIVERABLE_SUBMITTED" && Boolean(existing.deliverableUrl),
        "DELIVERABLE_REQUIRED",
        "Creator deliverable proof must be submitted before releasing Deal Room escrow.",
        409,
      );

      const ledgerTx = await postZeroSumTransfer(tx, {
        key: `deal-escrow-release:${existing.id}`,
        kind: "DEAL_ESCROW_FEE",
        referenceId: existing.id,
        description: `Deal Room escrow released 92/8 for ${existing.agreement.title}`,
        isDemo: existing.isDemo,
        entries: [
          {
            accountId: escrowAccountId,
            kind: "CAMPAIGN_ESCROW",
            amountMinor: -existing.grossMinor,
          },
          {
            accountId: "platform:revenue",
            kind: "PLATFORM_REVENUE",
            amountMinor: existing.platformFeeMinor,
          },
          {
            accountId: `user:${existing.creatorId}`,
            kind: "USER_PAYABLE",
            userId: existing.creatorId,
            amountMinor: existing.creatorNetMinor,
          },
        ],
      });

      const row = await tx.partnershipEscrow.update({
        where: { id: existing.id },
        data: {
          status: "RELEASED",
          settlementLedgerTransactionId: ledgerTx.id,
          settledAt: now,
        },
        include: {
          agreement: {
            select: {
              id: true,
              inquiryId: true,
              title: true,
              compensationLabel: true,
              timelineLabel: true,
              status: true,
              termsHashSha256: true,
            },
          },
          creator: { select: { handle: true, displayName: true } },
          brandOwner: { select: { displayName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "DEAL_ESCROW_RELEASED",
          targetId: row.id,
          details: jsonValue({
            agreementId: existing.agreementId,
            grossMinor: existing.grossMinor.toString(),
            platformFeeMinor: existing.platformFeeMinor.toString(),
            creatorNetMinor: existing.creatorNetMinor.toString(),
            ledgerTransactionId: ledgerTx.id,
            reason: parsed.reason,
            zeroRuMinted: true,
          }),
        },
      });

      await notifyUser(tx, {
        userId: existing.creatorId,
        kind: "DEAL_ESCROW_RELEASED",
        titleKey: "p29NotifEscrowReleased",
        bodyParams: {
          title: existing.agreement.title,
          netEur: formatEurMinor(existing.creatorNetMinor),
        },
        href: "/app/wallet",
      });

      await queueSecurityMail(tx, existing.creator, "DEAL_ESCROW_EVENT", {
        eventType: "RELEASED",
        title: existing.agreement.title,
        amountEur: formatEurMinor(existing.creatorNetMinor),
        url: `${appOrigin()}/app/wallet`,
      });

      return row;
    }

    // REFUND 100% back to advertiser available balance
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `deal-escrow-refund:${existing.id}`,
      kind: "DEAL_ESCROW_REFUND",
      referenceId: existing.id,
      description: `Deal Room escrow refunded 100% for ${existing.agreement.title}`,
      isDemo: existing.isDemo,
      entries: [
        {
          accountId: escrowAccountId,
          kind: "CAMPAIGN_ESCROW",
          amountMinor: -existing.grossMinor,
        },
        {
          accountId: `advertiser:${existing.brandOwnerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: existing.brandOwnerId,
          amountMinor: existing.grossMinor,
        },
      ],
    });

    const row = await tx.partnershipEscrow.update({
      where: { id: existing.id },
      data: {
        status: "REFUNDED",
        settlementLedgerTransactionId: ledgerTx.id,
        settledAt: now,
      },
      include: {
        agreement: {
          select: {
            id: true,
            inquiryId: true,
            title: true,
            compensationLabel: true,
            timelineLabel: true,
            status: true,
            termsHashSha256: true,
          },
        },
        creator: { select: { handle: true, displayName: true } },
        brandOwner: { select: { displayName: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_REFUNDED",
        targetId: row.id,
        details: jsonValue({
          agreementId: existing.agreementId,
          grossMinor: existing.grossMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          reason: parsed.reason,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: existing.creatorId,
      kind: "DEAL_ESCROW_REFUNDED",
      titleKey: "p29NotifEscrowRefunded",
      bodyParams: {
        title: existing.agreement.title,
      },
      href: "/app/creator",
    });

    return row;
  });

  return serializeEscrow(updated);
}

/**
 * 23rd offline-verifiable Ed25519 receipt schema: `ruvora.deal_escrow_settlement.v1`.
 */
export async function exportDealEscrowReceipt(user: User, escrowId: string) {
  const escrow = await db.partnershipEscrow.findUnique({
    where: { id: escrowId },
    include: {
      agreement: { select: { id: true, title: true, termsHashSha256: true } },
      creator: { select: { id: true, handle: true } },
      brandOwner: { select: { id: true, displayName: true } },
    },
  });
  assert(
    escrow &&
      (escrow.creatorId === user.id ||
        escrow.brandOwnerId === user.id ||
        user.roles.includes("ADMIN")),
    "NOT_FOUND",
    "Partnership escrow not found.",
    404,
  );
  assert(
    (escrow.status === "RELEASED" || escrow.status === "REFUNDED") &&
      escrow.settlementLedgerTransactionId,
    "ESCROW_NOT_SETTLED",
    "Settlement receipt is available once the escrow is released or refunded.",
    409,
  );

  const ledgerTx = await db.ledgerTransaction.findUniqueOrThrow({
    where: { id: escrow.settlementLedgerTransactionId },
    include: {
      entries: { include: { account: { select: { kind: true } } }, orderBy: { id: "asc" } },
    },
  });

  const payload = {
    schema: "ruvora.deal_escrow_settlement.v1" as const,
    environment: isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    simulatedNotice: isDevelopment()
      ? "Development simulated EUR Deal Room escrow settlement receipt — not a live payment."
      : null,
    escrowId: escrow.id,
    agreementId: escrow.agreement.id,
    agreementTitle: escrow.agreement.title,
    agreementTermsHashSha256: escrow.agreement.termsHashSha256,
    creatorHandle: escrow.creator.handle ?? escrow.creator.id,
    brandDisplayName: escrow.brandOwner.displayName,
    settlementStatus: escrow.status as "RELEASED" | "REFUNDED",
    currency: "EUR" as const,
    grossMinor: escrow.grossMinor.toString(),
    platformFeeBps: escrow.status === "RELEASED" ? escrow.platformFeeBps : 0,
    platformFeeMinor: escrow.status === "RELEASED" ? escrow.platformFeeMinor.toString() : "0",
    creatorNetMinor: escrow.status === "RELEASED" ? escrow.creatorNetMinor.toString() : "0",
    zeroRuMinted: true,
    zeroXpMinted: true,
    fundLedgerTransactionId: escrow.fundLedgerTransactionId,
    settlementLedgerTransactionId: ledgerTx.id,
    settledAt: (escrow.settledAt ?? escrow.updatedAt).toISOString(),
    entriesSummary: ledgerTx.entries.map((e, idx) => ({
      index: idx,
      accountKind: e.account.kind,
      signedAmountMinor: e.amountMinor.toString(),
    })),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(
    user.id,
    "DEAL_ESCROW_SETTLEMENT_JSON",
    canonicalPayloadSha256,
  );

  return {
    filename: `ruvora-deal-escrow-${escrow.id}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    watermarkCode: wm.code,
    envelope: {
      schema: "ruvora.deal_escrow_settlement.v1",
      payload,
      canonicalPayloadSha256,
      signature,
      watermarkCode: wm.code,
    },
  };
}

// ============================================================================
// 4. Creator Spotlight Boost on /creators (Capped at 6 Platform-Wide, 0 RU)
// ============================================================================

export async function getCreatorSpotlightStatus(user: User) {
  requireRole(user, "CREATOR");
  const now = new Date();
  await db.creatorSpotlightBoost.updateMany({
    where: { status: "ACTIVE", endsAt: { lte: now } },
    data: { status: "EXPIRED" },
  });

  const [myActive, activeCount, freshUser] = await Promise.all([
    db.creatorSpotlightBoost.findFirst({
      where: { creatorId: user.id, status: "ACTIVE", endsAt: { gt: now } },
      orderBy: { endsAt: "desc" },
    }),
    db.creatorSpotlightBoost.count({
      where: { status: "ACTIVE", endsAt: { gt: now } },
    }),
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { handle: true, directoryOptIn: true, onboarded: true },
    }),
  ]);

  return {
    profilePublished: Boolean(freshUser.handle && freshUser.directoryOptIn && freshUser.onboarded),
    slotsUsed: activeCount,
    slotsMax: MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
    slotsRemaining: Math.max(0, MAX_CONCURRENT_CREATOR_SPOTLIGHTS - activeCount),
    activeBoost: myActive
      ? {
          id: myActive.id,
          durationDays: myActive.durationDays,
          feeMinor: myActive.feeMinor.toString(),
          startsAt: myActive.startsAt.toISOString(),
          endsAt: myActive.endsAt.toISOString(),
          ledgerTransactionId: myActive.ledgerTransactionId,
        }
      : null,
    packages: Object.values(CREATOR_SPOTLIGHT_PACKAGES).map((p) => ({
      durationDays: p.durationDays,
      feeMinor: p.feeMinor.toString(),
    })),
    demoFundingAvailable: isDevelopment() && process.env.ALLOW_DEMO_FUNDING === "true",
    development: isDevelopment(),
  };
}

export async function purchaseCreatorSpotlightBoost(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("creator-spotlight-mut", user.id, 10, 600);
  await assertUserNotTravelLocked(user.id, "CREATOR_SPOTLIGHT_PURCHASE");
  const parsed = createCreatorSpotlightBoostSchema.parse(input);
  const pkg = CREATOR_SPOTLIGHT_PACKAGES[parsed.durationDays];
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

  const now = new Date();
  const endsAt = new Date(now.getTime() + pkg.durationDays * 86_400_000);

  const created = await atomic(async (tx) => {
    const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    assert(!fresh.suspended && !fresh.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);
    assert(
      Boolean(fresh.handle && fresh.directoryOptIn && fresh.onboarded),
      "PROFILE_NOT_PUBLISHED",
      "Publish your creator profile in the public directory before purchasing a Spotlight Boost.",
      400,
    );

    await tx.creatorSpotlightBoost.updateMany({
      where: { status: "ACTIVE", endsAt: { lte: now } },
      data: { status: "EXPIRED" },
    });

    const existingMine = await tx.creatorSpotlightBoost.findFirst({
      where: { creatorId: user.id, status: "ACTIVE", endsAt: { gt: now } },
    });
    assert(
      !existingMine,
      "SPOTLIGHT_ALREADY_ACTIVE",
      "Your profile already has an active Spotlight Boost on /creators.",
      409,
    );

    const activeCount = await tx.creatorSpotlightBoost.count({
      where: { status: "ACTIVE", endsAt: { gt: now } },
    });
    assert(
      activeCount < MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
      "SPOTLIGHT_SLOTS_FULL",
      `All ${MAX_CONCURRENT_CREATOR_SPOTLIGHTS} creator spotlight slots are currently occupied.`,
      409,
    );

    const debitEntry =
      parsed.paymentSource === "SIMULATED_CLEARING"
        ? {
            accountId: "platform:cash-clearing",
            kind: "CASH_CLEARING" as const,
            amountMinor: -pkg.feeMinor,
          }
        : {
            accountId: `user:${user.id}`,
            kind: "USER_PAYABLE" as const,
            userId: user.id,
            amountMinor: -pkg.feeMinor,
          };

    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `creator-spotlight:${user.id}:${Math.floor(now.getTime() / 1000)}:${randomBytes(4).toString("hex")}`,
      kind: "CREATOR_SPOTLIGHT_FEE",
      referenceId: user.id,
      description: `Creator Directory Spotlight (${pkg.durationDays}d) for @${fresh.handle}`,
      isDemo: dev || fresh.isDemo,
      entries: [
        debitEntry,
        {
          accountId: "platform:revenue",
          kind: "PLATFORM_REVENUE",
          amountMinor: pkg.feeMinor,
        },
      ],
    });

    const row = await tx.creatorSpotlightBoost.create({
      data: {
        creatorId: user.id,
        durationDays: pkg.durationDays,
        feeMinor: pkg.feeMinor,
        status: "ACTIVE",
        startsAt: now,
        endsAt,
        ledgerTransactionId: ledgerTx.id,
        isDemo: dev || fresh.isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_SPOTLIGHT_PURCHASED",
        targetId: row.id,
        details: jsonValue({
          durationDays: pkg.durationDays,
          feeMinor: pkg.feeMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    return row;
  });

  return {
    id: created.id,
    durationDays: created.durationDays,
    feeMinor: created.feeMinor.toString(),
    startsAt: created.startsAt.toISOString(),
    endsAt: created.endsAt.toISOString(),
    ledgerTransactionId: created.ledgerTransactionId,
    isDemo: created.isDemo,
  };
}

// ============================================================================
// 5. Verified Brand / Agency KYB Seal (€99/yr, 4-Eyes MFA, Auto-Refund Reject)
// ============================================================================

export async function getWorkspaceVerifiedBadge(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const now = new Date();
  const badge = await db.workspaceVerifiedBadge.findUnique({ where: { ownerId: ws.ownerId } });

  const isActive = Boolean(
    badge && badge.status === "APPROVED" && badge.expiresAt && badge.expiresAt > now,
  );

  return {
    ownerId: ws.ownerId,
    role: ws.role,
    feeMinor: KYB_VERIFICATION_FEE_MINOR.toString(),
    isActive,
    badge: badge
      ? {
          id: badge.id,
          legalName: badge.legalName,
          registrationRef: badge.registrationRef,
          websiteUrl: badge.websiteUrl,
          status: badge.status,
          feeMinor: badge.feeMinor.toString(),
          approvalsCount: badge.secondApproverId ? 2 : badge.firstApproverId ? 1 : 0,
          firstApprovedAt: badge.firstApprovedAt?.toISOString() ?? null,
          verifiedAt: badge.verifiedAt?.toISOString() ?? null,
          expiresAt: badge.expiresAt?.toISOString() ?? null,
          reviewNote: badge.reviewNote,
          feeLedgerTransactionId: badge.feeLedgerTransactionId,
          refundLedgerTransactionId: badge.refundLedgerTransactionId,
          isDemo: badge.isDemo,
          updatedAt: badge.updatedAt.toISOString(),
        }
      : null,
  };
}

export async function applyWorkspaceVerifiedBadge(
  user: User,
  workspaceId: string | undefined,
  input: unknown,
) {
  await limitRate("kyb-apply-mut", user.id, 8, 600);
  await assertUserNotTravelLocked(user.id, "KYB_VERIFICATION_APPLY");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = applyWorkspaceVerifiedBadgeSchema.parse(input);
  const safeWebsite = await assertSafePublicUrl(parsed.websiteUrl, user.id);

  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );
  const now = new Date();
  const dev = isDevelopment();

  const saved = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(!owner.suspended && !owner.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);

    const existing = await tx.workspaceVerifiedBadge.findUnique({
      where: { ownerId: ws.ownerId },
    });
    assert(
      !(
        existing &&
        (existing.status === "PENDING_REVIEW" ||
          (existing.status === "APPROVED" && existing.expiresAt && existing.expiresAt > now))
      ),
      "KYB_ALREADY_ACTIVE_OR_PENDING",
      "A KYB verification application is already pending or currently active for this workspace.",
      409,
    );

    const kybEscrowAccountId = `escrow:kyb:${ws.ownerId}`;
    const isDemo = dev || owner.isDemo;
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `kyb-escrow:${ws.ownerId}:${Math.floor(now.getTime() / 1000)}:${randomBytes(4).toString("hex")}`,
      kind: "KYB_VERIFICATION_ESCROW_FUND",
      referenceId: `workspace:${ws.ownerId}`,
      description: `Verified Brand KYB review escrow (${parsed.legalName})`,
      isDemo,
      entries: [
        {
          accountId: `advertiser:${ws.ownerId}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: ws.ownerId,
          amountMinor: -KYB_VERIFICATION_FEE_MINOR,
        },
        {
          accountId: kybEscrowAccountId,
          kind: "CAMPAIGN_ESCROW",
          amountMinor: KYB_VERIFICATION_FEE_MINOR,
        },
      ],
    });

    const row = await tx.workspaceVerifiedBadge.upsert({
      where: { ownerId: ws.ownerId },
      create: {
        ownerId: ws.ownerId,
        legalName: parsed.legalName,
        registrationRef: parsed.registrationRef,
        websiteUrl: safeWebsite,
        status: "PENDING_REVIEW",
        feeMinor: KYB_VERIFICATION_FEE_MINOR,
        feeLedgerTransactionId: ledgerTx.id,
        isDemo,
      },
      update: {
        legalName: parsed.legalName,
        registrationRef: parsed.registrationRef,
        websiteUrl: safeWebsite,
        status: "PENDING_REVIEW",
        feeMinor: KYB_VERIFICATION_FEE_MINOR,
        feeLedgerTransactionId: ledgerTx.id,
        refundLedgerTransactionId: null,
        firstApproverId: null,
        firstApprovedAt: null,
        secondApproverId: null,
        verifiedAt: null,
        expiresAt: null,
        reviewNote: "",
        isDemo,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "KYB_VERIFICATION_APPLIED",
        targetId: row.id,
        details: jsonValue({
          ownerId: ws.ownerId,
          legalName: parsed.legalName,
          feeMinor: KYB_VERIFICATION_FEE_MINOR.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    return row;
  });

  return {
    id: saved.id,
    status: saved.status,
    feeMinor: saved.feeMinor.toString(),
    feeLedgerTransactionId: saved.feeLedgerTransactionId,
    legalName: saved.legalName,
    registrationRef: saved.registrationRef,
    websiteUrl: saved.websiteUrl,
  };
}

export async function listAdminPendingVerifiedBadges(
  admin: User,
  sessionToken: string | undefined,
) {
  requireRole(admin, "ADMIN");
  if (!isDevelopment()) {
    await requireFreshMfa(admin, sessionToken);
  }
  const rows = await db.workspaceVerifiedBadge.findMany({
    orderBy: [{ updatedAt: "desc" }],
    take: 50,
    include: {
      owner: { select: { id: true, displayName: true, handle: true } },
      firstApprover: { select: { id: true, displayName: true } },
      secondApprover: { select: { id: true, displayName: true } },
    },
  });

  // Sort PENDING_REVIEW first
  rows.sort((a, b) => {
    const aPend = a.status === "PENDING_REVIEW" ? 0 : 1;
    const bPend = b.status === "PENDING_REVIEW" ? 0 : 1;
    return aPend - bPend;
  });

  return {
    items: rows.map((b) => ({
      id: b.id,
      ownerId: b.ownerId,
      ownerDisplayName: b.owner.displayName,
      ownerHandle: b.owner.handle,
      legalName: b.legalName,
      registrationRef: b.registrationRef,
      websiteUrl: b.websiteUrl,
      status: b.status,
      feeMinor: b.feeMinor.toString(),
      approvalsCount: b.secondApproverId ? 2 : b.firstApproverId ? 1 : 0,
      firstApproverName: b.firstApprover?.displayName ?? null,
      firstApprovedAt: b.firstApprovedAt?.toISOString() ?? null,
      secondApproverName: b.secondApprover?.displayName ?? null,
      verifiedAt: b.verifiedAt?.toISOString() ?? null,
      expiresAt: b.expiresAt?.toISOString() ?? null,
      reviewNote: b.reviewNote,
      canActorApprove:
        b.status === "PENDING_REVIEW" && b.ownerId !== admin.id && b.firstApproverId !== admin.id,
      isDemo: b.isDemo,
      createdAt: b.createdAt.toISOString(),
    })),
  };
}

export async function reviewWorkspaceVerifiedBadge(
  admin: User,
  sessionToken: string | undefined,
  badgeId: string,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  const parsed = reviewWorkspaceVerifiedBadgeSchema.parse(input);
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const badge = await tx.workspaceVerifiedBadge.findUnique({
      where: { id: badgeId },
      include: {
        owner: { select: { id: true, email: true, locale: true, displayName: true } },
      },
    });
    assert(badge, "NOT_FOUND", "KYB verification application not found.", 404);
    assert(
      badge.ownerId !== admin.id,
      "KYB_SELF_APPROVAL_FORBIDDEN",
      "Administrators cannot review their own workspace KYB verification.",
      403,
    );

    const kybEscrowAccountId = `escrow:kyb:${badge.ownerId}`;

    if (parsed.decision === "APPROVE") {
      assert(
        badge.status === "PENDING_REVIEW",
        "KYB_INVALID_STATE",
        "Only pending KYB applications can be approved.",
        409,
      );

      // Step 1 of 4-Eyes MFA
      if (!badge.firstApproverId) {
        const row = await tx.workspaceVerifiedBadge.update({
          where: { id: badge.id },
          data: {
            firstApproverId: admin.id,
            firstApprovedAt: now,
            reviewNote: parsed.reviewNote,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: admin.id,
            action: "KYB_BADGE_FIRST_APPROVAL",
            targetId: badge.id,
            details: jsonValue({
              ownerId: badge.ownerId,
              reviewNote: parsed.reviewNote,
              requiresSecondAdmin: true,
            }),
          },
        });
        return { row, stage: "FIRST_APPROVAL" as const };
      }

      // Step 2 of 4-Eyes MFA — MUST be an independent second admin
      assert(
        badge.firstApproverId !== admin.id,
        "KYB_SELF_APPROVAL_FORBIDDEN",
        "4-Eyes rule requires a second independent administrator to finalize KYB approval.",
        403,
      );

      const expiresAt = new Date(now.getTime() + 365 * 86_400_000);
      const ledgerTx = await postZeroSumTransfer(tx, {
        key: `kyb-fee-recognize:${badge.id}:${badge.feeLedgerTransactionId}`,
        kind: "KYB_VERIFICATION_FEE",
        referenceId: badge.id,
        description: `Verified Brand KYB annual fee recognized (${badge.legalName})`,
        isDemo: badge.isDemo,
        entries: [
          {
            accountId: kybEscrowAccountId,
            kind: "CAMPAIGN_ESCROW",
            amountMinor: -badge.feeMinor,
          },
          {
            accountId: "platform:revenue",
            kind: "PLATFORM_REVENUE",
            amountMinor: badge.feeMinor,
          },
        ],
      });

      const row = await tx.workspaceVerifiedBadge.update({
        where: { id: badge.id },
        data: {
          status: "APPROVED",
          secondApproverId: admin.id,
          verifiedAt: now,
          expiresAt,
          reviewNote: parsed.reviewNote,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: "KYB_BADGE_APPROVED",
          targetId: badge.id,
          details: jsonValue({
            ownerId: badge.ownerId,
            firstApproverId: badge.firstApproverId,
            secondApproverId: admin.id,
            ledgerTransactionId: ledgerTx.id,
            expiresAt: expiresAt.toISOString(),
            zeroRuMinted: true,
          }),
        },
      });

      await notifyUser(tx, {
        userId: badge.ownerId,
        kind: "KYB_BADGE_APPROVED",
        titleKey: "p29NotifKybApproved",
        bodyParams: { legalName: badge.legalName },
        href: "/app/advertiser?tab=ops",
      });

      await queueSecurityMail(tx, badge.owner, "KYB_BADGE_STATUS", {
        status: "APPROVED",
        legalName: badge.legalName,
        url: `${appOrigin()}/app/advertiser?tab=ops`,
      });

      return { row, stage: "APPROVED" as const };
    }

    if (parsed.decision === "REJECT") {
      assert(
        badge.status === "PENDING_REVIEW",
        "KYB_INVALID_STATE",
        "Only pending KYB applications can be rejected and refunded.",
        409,
      );

      const refundTx = await postZeroSumTransfer(tx, {
        key: `kyb-refund:${badge.id}:${badge.feeLedgerTransactionId}`,
        kind: "KYB_VERIFICATION_REFUND",
        referenceId: badge.id,
        description: `Verified Brand KYB fee 100% refunded (${badge.legalName})`,
        isDemo: badge.isDemo,
        entries: [
          {
            accountId: kybEscrowAccountId,
            kind: "CAMPAIGN_ESCROW",
            amountMinor: -badge.feeMinor,
          },
          {
            accountId: `advertiser:${badge.ownerId}`,
            kind: "ADVERTISER_AVAILABLE",
            userId: badge.ownerId,
            amountMinor: badge.feeMinor,
          },
        ],
      });

      const row = await tx.workspaceVerifiedBadge.update({
        where: { id: badge.id },
        data: {
          status: "REJECTED",
          refundLedgerTransactionId: refundTx.id,
          reviewNote: parsed.reviewNote,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: "KYB_BADGE_REJECTED_REFUNDED",
          targetId: badge.id,
          details: jsonValue({
            ownerId: badge.ownerId,
            refundLedgerTransactionId: refundTx.id,
            reviewNote: parsed.reviewNote,
          }),
        },
      });

      await notifyUser(tx, {
        userId: badge.ownerId,
        kind: "KYB_BADGE_REJECTED",
        titleKey: "p29NotifKybRejected",
        bodyParams: { legalName: badge.legalName },
        href: "/app/advertiser?tab=ops",
      });

      await queueSecurityMail(tx, badge.owner, "KYB_BADGE_STATUS", {
        status: "REJECTED_REFUNDED",
        legalName: badge.legalName,
        url: `${appOrigin()}/app/advertiser?tab=ops`,
      });

      return { row, stage: "REJECTED" as const };
    }

    // REVOKE active approved badge (append-only: never rewrites finalized fee ledger)
    assert(
      badge.status === "APPROVED",
      "KYB_INVALID_STATE",
      "Only currently approved KYB badges can be revoked.",
      409,
    );

    const row = await tx.workspaceVerifiedBadge.update({
      where: { id: badge.id },
      data: {
        status: "REVOKED",
        reviewNote: parsed.reviewNote,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "KYB_BADGE_REVOKED",
        targetId: badge.id,
        details: jsonValue({
          ownerId: badge.ownerId,
          reviewNote: parsed.reviewNote,
          ledgerPreserved: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: badge.ownerId,
      kind: "KYB_BADGE_REVOKED",
      titleKey: "p29NotifKybRevoked",
      bodyParams: { legalName: badge.legalName },
      href: "/app/advertiser?tab=ops",
    });

    return { row, stage: "REVOKED" as const };
  });

  return {
    id: updated.row.id,
    status: updated.row.status,
    stage: updated.stage,
    approvalsCount: updated.row.secondApproverId ? 2 : updated.row.firstApproverId ? 1 : 0,
    verifiedAt: updated.row.verifiedAt?.toISOString() ?? null,
    expiresAt: updated.row.expiresAt?.toISOString() ?? null,
    refundLedgerTransactionId: updated.row.refundLedgerTransactionId,
    reviewNote: updated.row.reviewNote,
  };
}

// ============================================================================
// 6. Storefront Promo Codes (Exact BigInt Discount + Atomic Quota)
// ============================================================================

export async function listCreatorStorePromoCodes(user: User) {
  requireRole(user, "CREATOR");
  const rows = await db.storePromoCode.findMany({
    where: { creatorId: user.id },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    take: MAX_STORE_PROMO_CODES,
  });
  return {
    maxCodes: MAX_STORE_PROMO_CODES,
    items: rows.map((p) => ({
      id: p.id,
      code: p.code,
      discountType: p.discountType as StorePromoDiscountType,
      discountValue: p.discountValue,
      maxUses: p.maxUses,
      usesCount: p.usesCount,
      active: p.active,
      expiresAt: p.expiresAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function createCreatorStorePromoCode(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-promo-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PROMO_CREATE");
  const parsed = createStorePromoCodeSchema.parse(input);
  const expiresAt = parsed.expiresAt ? new Date(parsed.expiresAt) : null;
  if (expiresAt) {
    assert(
      expiresAt.getTime() > Date.now(),
      "INVALID_EXPIRY",
      "Promo code expiration must be in the future.",
      400,
    );
  }

  const created = await atomic(async (tx) => {
    const count = await tx.storePromoCode.count({ where: { creatorId: user.id } });
    assert(
      count < MAX_STORE_PROMO_CODES,
      "STORE_PROMO_LIMIT_REACHED",
      `Maximum of ${MAX_STORE_PROMO_CODES} storefront promo codes reached.`,
      400,
    );

    const dup = await tx.storePromoCode.findUnique({
      where: { creatorId_code: { creatorId: user.id, code: parsed.code } },
      select: { id: true },
    });
    assert(
      !dup,
      "STORE_PROMO_DUPLICATE",
      "A storefront promo code with this code already exists.",
      409,
    );

    const row = await tx.storePromoCode.create({
      data: {
        creatorId: user.id,
        code: parsed.code,
        discountType: parsed.discountType,
        discountValue: parsed.discountValue,
        maxUses: parsed.maxUses,
        expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "STORE_PROMO_CREATED",
        targetId: row.id,
        details: jsonValue({
          code: row.code,
          discountType: row.discountType,
          discountValue: row.discountValue,
          maxUses: row.maxUses,
        }),
      },
    });

    return row;
  });

  return {
    id: created.id,
    code: created.code,
    discountType: created.discountType,
    discountValue: created.discountValue,
    maxUses: created.maxUses,
    usesCount: created.usesCount,
    active: created.active,
    expiresAt: created.expiresAt?.toISOString() ?? null,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateCreatorStorePromoCode(user: User, promoId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-promo-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PROMO_UPDATE");
  const parsed = updateStorePromoCodeSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.storePromoCode.findFirst({
      where: { id: promoId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Storefront promo code not found.", 404);
    if (parsed.maxUses !== undefined) {
      assert(
        parsed.maxUses >= existing.usesCount,
        "INVALID_MAX_USES",
        "Max uses cannot be lower than current redemptions.",
        400,
      );
    }

    const row = await tx.storePromoCode.update({
      where: { id: existing.id },
      data: {
        ...(parsed.active !== undefined ? { active: parsed.active } : {}),
        ...(parsed.maxUses !== undefined ? { maxUses: parsed.maxUses } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "STORE_PROMO_UPDATED",
        targetId: row.id,
        details: jsonValue({ active: row.active, maxUses: row.maxUses }),
      },
    });

    return row;
  });

  return {
    id: updated.id,
    code: updated.code,
    active: updated.active,
    maxUses: updated.maxUses,
    usesCount: updated.usesCount,
  };
}

export async function deleteCreatorStorePromoCode(user: User, promoId: string) {
  requireRole(user, "CREATOR");
  await limitRate("store-promo-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "STORE_PROMO_DELETE");

  return atomic(async (tx) => {
    const existing = await tx.storePromoCode.findFirst({
      where: { id: promoId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Storefront promo code not found.", 404);

    if (existing.usesCount > 0) {
      await tx.storePromoCode.update({
        where: { id: existing.id },
        data: { active: false },
      });
      return { deleted: false, archived: true };
    }
    await tx.storePromoCode.delete({ where: { id: existing.id } });
    return { deleted: true, archived: false };
  });
}

export async function validatePublicStorePromoCode(
  handle: string,
  productId: string,
  rawCode: string,
) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const normalizedCode = normalizeStorePromoCode(rawCode);
  if (!normalizedCode || normalizedCode.length < 3) {
    return { valid: false as const, reason: "INVALID_CODE" };
  }

  const creator = await db.user.findFirst({
    where: {
      handle: { equals: cleanHandle, mode: "insensitive" },
      suspended: false,
      roles: { has: "CREATOR" },
    },
    select: { id: true },
  });
  assert(creator, "NOT_FOUND", "Creator profile not found.", 404);

  const [product, promo] = await Promise.all([
    db.creatorStoreProduct.findFirst({
      where: { id: productId, creatorId: creator.id, active: true },
      select: { id: true, priceMinor: true },
    }),
    db.storePromoCode.findUnique({
      where: { creatorId_code: { creatorId: creator.id, code: normalizedCode } },
    }),
  ]);
  assert(product, "NOT_FOUND", "Storefront product not found.", 404);

  const now = new Date();
  if (
    !promo ||
    !promo.active ||
    promo.usesCount >= promo.maxUses ||
    (promo.expiresAt && promo.expiresAt <= now)
  ) {
    return { valid: false as const, reason: "PROMO_UNAVAILABLE" };
  }

  const calc = applyStorePromoDiscount(product.priceMinor, {
    discountType: promo.discountType as StorePromoDiscountType,
    discountValue: promo.discountValue,
  });

  return {
    valid: true as const,
    code: promo.code,
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    listPriceMinor: calc.listPriceMinor.toString(),
    discountMinor: calc.discountMinor.toString(),
    finalGrossMinor: calc.finalGrossMinor.toString(),
    remainingUses: Math.max(0, promo.maxUses - promo.usesCount),
  };
}

// ============================================================================
// 7. Sponsored Event Co-Hosting (EventCoHost — P1 Roadmap, 0 Auto-Payout)
// ============================================================================

export async function listEventCoHosts(user: User, slug: string) {
  const event = await db.event.findUnique({
    where: { slug },
    include: {
      coHosts: {
        orderBy: { createdAt: "desc" },
        include: {
          creator: {
            select: { id: true, handle: true, displayName: true, audienceStatus: true },
          },
        },
      },
    },
  });
  assert(event, "EVENT_NOT_FOUND", "Event not found.", 404);
  const authorized =
    event.ownerId === user.id || event.sponsorId === user.id || user.roles.includes("ADMIN");
  assert(authorized, "FORBIDDEN", "You cannot manage co-hosts for this event.", 403);

  return {
    eventSlug: event.slug,
    eventTitle: event.title,
    maxCoHosts: MAX_EVENT_COHOSTS,
    items: event.coHosts.map((c) => ({
      id: c.id,
      creatorId: c.creatorId,
      creatorHandle: c.creator.handle,
      creatorDisplayName: c.creator.displayName,
      audienceStatus: c.creator.audienceStatus,
      role: c.role,
      status: c.status,
      note: c.note,
      respondedAt: c.respondedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function inviteEventCoHost(user: User, slug: string, input: unknown) {
  await limitRate("event-cohost-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "EVENT_COHOST_INVITE");
  const parsed = inviteEventCoHostSchema.parse(input);

  const created = await atomic(async (tx) => {
    const event = await tx.event.findUnique({ where: { slug } });
    assert(event, "EVENT_NOT_FOUND", "Event not found.", 404);
    const authorized =
      event.ownerId === user.id || event.sponsorId === user.id || user.roles.includes("ADMIN");
    assert(authorized, "FORBIDDEN", "You cannot invite co-hosts to this event.", 403);

    const target = await tx.user.findFirst({
      where: {
        handle: { equals: parsed.creatorHandle, mode: "insensitive" },
        suspended: false,
        roles: { has: "CREATOR" },
      },
      select: {
        id: true,
        email: true,
        locale: true,
        handle: true,
        displayName: true,
        audienceStatus: true,
      },
    });
    assert(target, "CREATOR_NOT_FOUND", "Eligible creator handle not found.", 404);
    assert(
      target.id !== user.id,
      "SELF_COHOST_FORBIDDEN",
      "You cannot invite yourself as an event co-host.",
      400,
    );

    const activeCoHostsCount = await tx.eventCoHost.count({
      where: {
        eventId: event.id,
        status: { in: ["INVITED", "ACCEPTED"] },
      },
    });
    const existing = await tx.eventCoHost.findUnique({
      where: { eventId_creatorId: { eventId: event.id, creatorId: target.id } },
    });
    if (!existing || existing.status === "DECLINED" || existing.status === "REVOKED") {
      assert(
        activeCoHostsCount < MAX_EVENT_COHOSTS,
        "EVENT_COHOST_LIMIT_REACHED",
        `Maximum of ${MAX_EVENT_COHOSTS} active or invited co-hosts per event reached.`,
        400,
      );
    }

    const row = await tx.eventCoHost.upsert({
      where: { eventId_creatorId: { eventId: event.id, creatorId: target.id } },
      create: {
        eventId: event.id,
        creatorId: target.id,
        invitedById: user.id,
        role: parsed.role,
        status: "INVITED",
        note: parsed.note,
      },
      update: {
        invitedById: user.id,
        role: parsed.role,
        status: "INVITED",
        note: parsed.note,
        respondedAt: null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "EVENT_COHOST_INVITED",
        targetId: row.id,
        details: jsonValue({
          eventId: event.id,
          eventSlug: event.slug,
          creatorId: target.id,
          role: parsed.role,
        }),
      },
    });

    await notifyUser(tx, {
      userId: target.id,
      kind: "EVENT_COHOST_INVITE",
      titleKey: "p29NotifEventCoHostInvite",
      bodyParams: {
        eventTitle: event.title,
        role: parsed.role,
      },
      href: "/app/creator",
    });

    await queueSecurityMail(tx, target, "EVENT_COHOST_INVITE", {
      eventTitle: event.title,
      role: parsed.role,
      url: `${appOrigin()}/app/creator`,
    });

    return { row, target };
  });

  return {
    id: created.row.id,
    creatorId: created.row.creatorId,
    creatorHandle: created.target.handle,
    creatorDisplayName: created.target.displayName,
    role: created.row.role,
    status: created.row.status,
    note: created.row.note,
    createdAt: created.row.createdAt.toISOString(),
  };
}

export async function listMyEventCoHostInvites(user: User) {
  requireRole(user, "CREATOR");
  const rows = await db.eventCoHost.findMany({
    where: { creatorId: user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      event: {
        select: {
          id: true,
          slug: true,
          title: true,
          sponsor: true,
          state: true,
          startAt: true,
          endAt: true,
        },
      },
    },
  });

  return {
    items: rows.map((r) => ({
      id: r.id,
      role: r.role,
      status: r.status,
      note: r.note,
      respondedAt: r.respondedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      event: {
        id: r.event.id,
        slug: r.event.slug,
        title: r.event.title,
        sponsor: r.event.sponsor,
        state: r.event.state,
        startAt: r.event.startAt.toISOString(),
        endAt: r.event.endAt.toISOString(),
      },
    })),
  };
}

export async function respondEventCoHostInvite(user: User, coHostId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("event-cohost-resp", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "EVENT_COHOST_RESPOND");
  const parsed = respondEventCoHostSchema.parse(input);
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const existing = await tx.eventCoHost.findFirst({
      where: { id: coHostId, creatorId: user.id },
      include: { event: { select: { id: true, slug: true, title: true, ownerId: true } } },
    });
    assert(existing, "NOT_FOUND", "Event co-host invitation not found.", 404);
    assert(
      existing.status === "INVITED",
      "COHOST_ALREADY_RESPONDED",
      "This co-host invitation has already been processed.",
      409,
    );

    const nextStatus = parsed.decision === "ACCEPT" ? "ACCEPTED" : "DECLINED";
    const row = await tx.eventCoHost.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        respondedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "EVENT_COHOST_RESPONDED",
        targetId: row.id,
        details: jsonValue({
          eventId: existing.event.id,
          eventSlug: existing.event.slug,
          status: nextStatus,
        }),
      },
    });

    if (existing.event.ownerId) {
      await notifyUser(tx, {
        userId: existing.event.ownerId,
        kind: "EVENT_COHOST_RESPONSE",
        titleKey: nextStatus === "ACCEPTED" ? "p29NotifCoHostAccepted" : "p29NotifCoHostDeclined",
        bodyParams: {
          creator: user.displayName,
          eventTitle: existing.event.title,
        },
        href: "/app/events",
      });
    }

    return row;
  });

  return {
    id: updated.id,
    status: updated.status,
    respondedAt: updated.respondedAt?.toISOString() ?? now.toISOString(),
  };
}

export async function revokeEventCoHost(user: User, slug: string, coHostId: string) {
  await limitRate("event-cohost-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "EVENT_COHOST_REVOKE");

  return atomic(async (tx) => {
    const event = await tx.event.findUnique({ where: { slug } });
    assert(event, "EVENT_NOT_FOUND", "Event not found.", 404);
    const authorized =
      event.ownerId === user.id || event.sponsorId === user.id || user.roles.includes("ADMIN");
    assert(authorized, "FORBIDDEN", "You cannot manage co-hosts for this event.", 403);

    const existing = await tx.eventCoHost.findFirst({
      where: { id: coHostId, eventId: event.id },
    });
    assert(existing, "NOT_FOUND", "Co-host entry not found.", 404);

    await tx.eventCoHost.update({
      where: { id: existing.id },
      data: { status: "REVOKED" },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "EVENT_COHOST_REVOKED",
        targetId: existing.id,
        details: jsonValue({ eventId: event.id, creatorId: existing.creatorId }),
      },
    });

    return { revoked: true, id: existing.id };
  });
}

// ============================================================================
// 8. Public Zero-PII Pricing & Fee Schedule Catalog (/pricing)
// ============================================================================

export async function getPublicPricingOverview() {
  const now = new Date();
  const [featuredUsed, spotlightUsed] = await Promise.all([
    db.campaignFeaturedBoost.count({ where: { status: "ACTIVE", endsAt: { gt: now } } }),
    db.creatorSpotlightBoost.count({ where: { status: "ACTIVE", endsAt: { gt: now } } }),
  ]);

  return {
    currency: "EUR" as const,
    development: isDevelopment(),
    annualDiscountPct: 17,
    creatorPlans: Object.values(CREATOR_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: p.annualFeeMinor.toString(),
      commerceFeeBps: Number(p.commerceFeeBps),
      maxStoreProducts: p.maxStoreProducts,
      maxAlertRules: p.maxAlertRules,
      whiteLabelMediaKit: p.whiteLabelMediaKit,
    })),
    workspacePlans: Object.values(SAAS_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: WORKSPACE_ANNUAL_FEES_MINOR[p.code].toString(),
      maxWorkspaceSeats: p.maxWorkspaceSeats,
      maxAlertRules: p.maxAlertRules,
      maxShortlists: p.maxShortlists,
      whiteLabelEnabled: p.whiteLabelEnabled,
    })),
    addOns: {
      dealEscrowFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
      priorityReviewFeeMinor: PRIORITY_REVIEW_FEE_MINOR.toString(),
      kybVerificationFeeMinor: KYB_VERIFICATION_FEE_MINOR.toString(),
      featuredPlacementPackages: Object.values(FEATURED_BOOST_PACKAGES).map((p) => ({
        durationDays: p.durationDays,
        feeMinor: p.feeMinor.toString(),
      })),
      creatorSpotlightPackages: Object.values(CREATOR_SPOTLIGHT_PACKAGES).map((p) => ({
        durationDays: p.durationDays,
        feeMinor: p.feeMinor.toString(),
      })),
    },
    availability: {
      featuredSlotsUsed: featuredUsed,
      featuredSlotsMax: MAX_CONCURRENT_FEATURED_BOOSTS,
      spotlightSlotsUsed: spotlightUsed,
      spotlightSlotsMax: MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
    },
  };
}
