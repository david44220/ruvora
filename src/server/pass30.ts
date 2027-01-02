import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { AccountKind, Prisma, User } from "@prisma/client";
import { atomic, db, jsonValue, type Tx } from "./db";
import { assert, AppError } from "./errors";
import { limitRate, requireRole, tokenDigest } from "./auth";
import { appOrigin, isDevelopment } from "./environment";
import { account as ensureLedgerAccount, balance as ledgerBalance, postLedger } from "./ledger";
import { notifyUser } from "./notifications";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { buildCsv } from "./export";
import { queueSecurityMail } from "./security/email";
import { requireFreshMfa } from "./security/mfa";
import { verifyPassword } from "./security/password";
import { sealSecret, validateEncryptionKey } from "./security/crypto";
import { signCanonicalPayload } from "./security/ed25519";
import { stampForensicWatermark } from "./security/pass23-primitives";
import {
  assertNotTravelLocked,
  assertUrlNotBlockedOrHomoglyph,
} from "./security/pass25-primitives";
import { getWithdrawalsCircuitBreakerState } from "./pass21";
import { assertCommerceVelocityAllowed, getActiveCreatorPlanSummary } from "./pass29";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { canonicalizeJson } from "../lib/pass18";
import { ipMatchesAnyCidr, parseCidr } from "../lib/pass23";
import { buildZipArchive } from "../lib/zip";
import {
  computeCommerceFeeSplit,
  evaluateUgcDeliverablePrecheck,
  slugifyStoreProductTitle,
} from "../lib/pass28";
import {
  applyStorePromoDiscount,
  computeDealEscrowSplit,
  normalizeStorePromoCode,
  type StorePromoDiscountType,
} from "../lib/pass29";
import {
  COMMERCIAL_TERMS_CATALOG,
  computeEscrowDisputeSplit,
  computeStoreBundlePrice,
  computeUgcLicenseSplit,
  configureEscrowMilestonesSchema,
  createBookingSlotSchema,
  createClubTierSchema,
  createMediaKitLinkSchema,
  createStoreBundleSchema,
  createUgcUsageLicenseSchema,
  createWorkspaceApiKeySchema,
  MAX_ACTIVE_CLUB_TIERS,
  MAX_ACTIVE_MEDIA_KIT_LINKS,
  MAX_ACTIVE_WORKSPACE_API_KEYS,
  MAX_CREATOR_STORE_BUNDLES,
  MAX_OPEN_BOOKING_SLOTS,
  openEscrowDisputeSchema,
  purchaseStoreBundleSchema,
  requestBookingSlotSchema,
  requestEmailChangeSchema,
  reviewEscrowDisputeSchema,
  settleMilestoneSchema,
  slugifyClubTierName,
  submitMilestoneDeliverableSchema,
  subscribeClubTierSchema,
  toggleClubTierSchema,
  toggleStoreBundleSchema,
  UGC_LICENSE_PLATFORM_FEE_BPS,
  unlockMediaKitLinkSchema,
  updateBookingSlotSchema,
  validateEscrowMilestones,
  type TermsContextKind,
  type WorkspaceApiKeyScope,
} from "../lib/pass30";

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

function hashIpSubnet(ip: string): string {
  const clean = ip.trim().replace(/^::ffff:/i, "") || "unknown";
  const prefix = clean.includes(".")
    ? clean.split(".").slice(0, 3).join(".")
    : clean.split(":").slice(0, 4).join(":");
  return sha256Hex(`ruvora:subnet:${prefix}`).slice(0, 24);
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

function getCurrentMonthPeriodBounds(now: Date = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  return {
    periodKey: `${year}-${String(month + 1).padStart(2, "0")}`,
    start,
    end,
  };
}

// ============================================================================
// 0. Immutable Versioned Commercial Terms Consent Ledger
// ============================================================================

export async function recordTermsConsent(
  client: Prisma.TransactionClient | typeof db,
  input: {
    userId: string;
    contextKind: TermsContextKind;
    referenceId?: string | null;
    ip?: string;
  },
) {
  const def = COMMERCIAL_TERMS_CATALOG[input.contextKind];
  const termsHashSha256 = sha256Hex(
    canonicalizeJson({
      contextKind: def.contextKind,
      version: def.version,
      summaryEn: def.summaryEn,
      summaryFr: def.summaryFr,
    }),
  );
  return client.termsConsentRecord.create({
    data: {
      userId: input.userId,
      contextKind: def.contextKind,
      termsVersion: def.version,
      termsHashSha256,
      referenceId: input.referenceId ?? null,
      ipSubnetHash: input.ip ? hashIpSubnet(input.ip) : "",
    },
  });
}

export async function listUserTermsConsents(user: User) {
  const rows = await db.termsConsentRecord.findMany({
    where: { userId: user.id },
    orderBy: { acceptedAt: "desc" },
    take: 60,
  });
  return {
    records: rows.map((r) => ({
      id: r.id,
      contextKind: r.contextKind,
      termsVersion: r.termsVersion,
      termsHashSha256: r.termsHashSha256,
      referenceId: r.referenceId,
      acceptedAt: r.acceptedAt.toISOString(),
    })),
  };
}

// ============================================================================
// 1. Creator Private Club / Monthly Memberships (95/5 Std, 97/3 Pro, 0 RU/XP)
// ============================================================================

export async function listCreatorClubManager(user: User) {
  requireRole(user, "CREATOR");
  const [creatorPlan, tiers, receivedSubs, mySubs] = await Promise.all([
    getActiveCreatorPlanSummary(db, user.id),
    db.creatorMembershipTier.findMany({
      where: { creatorId: user.id },
      orderBy: [{ isActive: "desc" }, { monthlyPriceMinor: "asc" }],
      include: {
        _count: {
          select: {
            subscriptions: { where: { status: "ACTIVE" } },
          },
        },
      },
    }),
    db.creatorMembershipSubscription.findMany({
      where: { creatorId: user.id },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        tier: { select: { name: true, slug: true } },
        member: { select: { displayName: true, handle: true } },
      },
    }),
    db.creatorMembershipSubscription.findMany({
      where: { memberId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        tier: { select: { name: true, exclusiveResourceUrl: true } },
        creator: { select: { displayName: true, handle: true } },
      },
    }),
  ]);

  const activeMembersCount = receivedSubs.filter((s) => s.status === "ACTIVE").length;
  const totalNetMinor = receivedSubs.reduce((acc, s) => acc + s.creatorNetMinor, 0n);

  return {
    creatorPro: creatorPlan.planCode === "CREATOR_PRO",
    platformFeeBps: Number(creatorPlan.commerceFeeBps),
    maxActiveTiers: MAX_ACTIVE_CLUB_TIERS,
    totals: {
      activeMembersCount,
      totalSubscriptionsCount: receivedSubs.length,
      totalNetMinor: totalNetMinor.toString(),
    },
    tiers: tiers.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      description: t.description,
      monthlyPriceMinor: t.monthlyPriceMinor.toString(),
      perks: Array.isArray(t.perksJson) ? (t.perksJson as string[]) : [],
      exclusiveResourceUrl: t.exclusiveResourceUrl,
      isActive: t.isActive,
      activeMembersCount: t._count.subscriptions,
      createdAt: t.createdAt.toISOString(),
    })),
    subscribers: receivedSubs.map((s) => ({
      id: s.id,
      tierId: s.tierId,
      tierName: s.tier.name,
      memberName: s.member.displayName,
      memberHandle: s.member.handle,
      status: s.status,
      monthlyGrossMinor: s.monthlyGrossMinor.toString(),
      platformFeeBps: s.platformFeeBps,
      platformFeeMinor: s.platformFeeMinor.toString(),
      creatorNetMinor: s.creatorNetMinor.toString(),
      currentPeriodEnd: s.currentPeriodEnd.toISOString(),
      createdAt: s.createdAt.toISOString(),
    })),
    mySubscriptions: mySubs.map((s) => ({
      id: s.id,
      tierId: s.tierId,
      tierName: s.tier.name,
      creatorName: s.creator.displayName,
      creatorHandle: s.creator.handle,
      status: s.status,
      monthlyGrossMinor: s.monthlyGrossMinor.toString(),
      exclusiveResourceUrl: s.status === "ACTIVE" ? s.tier.exclusiveResourceUrl : null,
      currentPeriodEnd: s.currentPeriodEnd.toISOString(),
      receiptUrl: `/api/creator/club/subscriptions/${s.id}/receipt.json`,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

export async function getPublicCreatorClub(handle: string, viewer: User | null) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const creator = await db.user.findFirst({
    where: {
      handle: { equals: cleanHandle, mode: "insensitive" },
      suspended: false,
      roles: { has: "CREATOR" },
    },
    select: { id: true, handle: true, displayName: true, isDemo: true },
  });
  assert(creator, "NOT_FOUND", "Creator profile not found.", 404);

  const [creatorPlan, tiers, viewerSubs] = await Promise.all([
    getActiveCreatorPlanSummary(db, creator.id),
    db.creatorMembershipTier.findMany({
      where: { creatorId: creator.id, isActive: true },
      orderBy: { monthlyPriceMinor: "asc" },
      take: MAX_ACTIVE_CLUB_TIERS,
      include: {
        _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } },
      },
    }),
    viewer
      ? db.creatorMembershipSubscription.findMany({
          where: { memberId: viewer.id, creatorId: creator.id },
          select: { id: true, tierId: true, status: true, currentPeriodEnd: true },
        })
      : Promise.resolve([]),
  ]);

  const subByTierId = new Map(viewerSubs.map((s) => [s.tierId, s]));

  return {
    creatorHandle: creator.handle,
    creatorDisplayName: creator.displayName,
    creatorPro: creatorPlan.planCode === "CREATOR_PRO",
    platformFeeBps: Number(creatorPlan.commerceFeeBps),
    viewerAuthenticated: Boolean(viewer),
    viewerIsCreator: Boolean(viewer && viewer.id === creator.id),
    demoFundingAvailable: isDevelopment() && process.env.ALLOW_DEMO_FUNDING === "true",
    development: isDevelopment(),
    tiers: tiers.map((t) => {
      const sub = subByTierId.get(t.id);
      const isMember = Boolean(sub && sub.status === "ACTIVE");
      const canSeeResource = isMember || viewer?.id === creator.id;
      return {
        id: t.id,
        slug: t.slug,
        name: t.name,
        description: t.description,
        monthlyPriceMinor: t.monthlyPriceMinor.toString(),
        perks: Array.isArray(t.perksJson) ? (t.perksJson as string[]) : [],
        activeMembersCount: t._count.subscriptions,
        viewerSubscriptionId: sub && sub.status === "ACTIVE" ? sub.id : null,
        viewerSubscribed: isMember,
        exclusiveResourceUrl: canSeeResource ? t.exclusiveResourceUrl : null,
        receiptUrl:
          sub && sub.status === "ACTIVE"
            ? `/api/creator/club/subscriptions/${sub.id}/receipt.json`
            : null,
      };
    }),
  };
}

export async function createCreatorClubTier(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("club-tier-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "CLUB_TIER_CREATE");
  const parsed = createClubTierSchema.parse(input);
  const safeResourceUrl = parsed.exclusiveResourceUrl
    ? await assertSafePublicUrl(parsed.exclusiveResourceUrl, user.id)
    : null;

  const created = await atomic(async (tx) => {
    const activeCount = await tx.creatorMembershipTier.count({
      where: { creatorId: user.id, isActive: true },
    });
    assert(
      activeCount < MAX_ACTIVE_CLUB_TIERS,
      "CLUB_TIER_LIMIT_REACHED",
      `Maximum of ${MAX_ACTIVE_CLUB_TIERS} active Private Club tiers reached.`,
      400,
    );

    const baseSlug = slugifyClubTierName(parsed.name);
    const collision = await tx.creatorMembershipTier.findUnique({
      where: { creatorId_slug: { creatorId: user.id, slug: baseSlug } },
      select: { id: true },
    });
    const slug = collision ? `${baseSlug}-${randomBytes(2).toString("hex")}` : baseSlug;

    const row = await tx.creatorMembershipTier.create({
      data: {
        creatorId: user.id,
        slug,
        name: parsed.name,
        description: parsed.description,
        monthlyPriceMinor: BigInt(parsed.monthlyPriceMinor),
        perksJson: jsonValue(parsed.perks),
        exclusiveResourceUrl: safeResourceUrl,
        isActive: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_CLUB_TIER_CREATED",
        targetId: row.id,
        details: jsonValue({
          slug: row.slug,
          monthlyPriceMinor: row.monthlyPriceMinor.toString(),
        }),
      },
    });

    return row;
  });

  return {
    id: created.id,
    slug: created.slug,
    name: created.name,
    description: created.description,
    monthlyPriceMinor: created.monthlyPriceMinor.toString(),
    perks: Array.isArray(created.perksJson) ? (created.perksJson as string[]) : [],
    exclusiveResourceUrl: created.exclusiveResourceUrl,
    isActive: created.isActive,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function toggleCreatorClubTier(user: User, tierId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("club-tier-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "CLUB_TIER_TOGGLE");
  const parsed = toggleClubTierSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorMembershipTier.findFirst({
      where: { id: tierId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Club tier not found.", 404);
    if (parsed.isActive && !existing.isActive) {
      const activeCount = await tx.creatorMembershipTier.count({
        where: { creatorId: user.id, isActive: true },
      });
      assert(
        activeCount < MAX_ACTIVE_CLUB_TIERS,
        "CLUB_TIER_LIMIT_REACHED",
        `Maximum of ${MAX_ACTIVE_CLUB_TIERS} active Private Club tiers reached.`,
        400,
      );
    }
    const row = await tx.creatorMembershipTier.update({
      where: { id: existing.id },
      data: { isActive: parsed.isActive },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_CLUB_TIER_TOGGLED",
        targetId: row.id,
        details: jsonValue({ isActive: row.isActive }),
      },
    });
    return row;
  });

  return { id: updated.id, isActive: updated.isActive };
}

export async function subscribeToCreatorClubTier(
  member: User,
  tierId: string,
  input: unknown,
  ip: string,
) {
  await limitRate("club-subscribe-mut", member.id, 15, 600);
  await assertUserNotTravelLocked(member.id, "CLUB_SUBSCRIBE");
  const parsed = subscribeClubTierSchema.parse(input);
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

  const preflight = await db.creatorMembershipTier.findUnique({
    where: { id: tierId },
    select: { id: true, creatorId: true, monthlyPriceMinor: true, isActive: true },
  });
  assert(preflight && preflight.isActive, "NOT_FOUND", "Club tier not found.", 404);
  assert(
    preflight.creatorId !== member.id,
    "SELF_SUBSCRIBE_FORBIDDEN",
    "Creators cannot subscribe to their own Private Club tier.",
    400,
  );
  await assertCommerceVelocityAllowed(
    member.id,
    preflight.monthlyPriceMinor,
    "CREATOR_MEMBERSHIP_FEE",
  );

  const now = new Date();
  const period = getCurrentMonthPeriodBounds(now);

  const created = await atomic(async (tx) => {
    const freshMember = await tx.user.findUniqueOrThrow({ where: { id: member.id } });
    assert(
      !freshMember.suspended && !freshMember.economicHold,
      "ACCOUNT_HOLD",
      "Your account cannot complete monetary subscriptions while on hold.",
      403,
    );

    const tier = await tx.creatorMembershipTier.findUnique({
      where: { id: tierId },
      include: { creator: true },
    });
    assert(tier && tier.isActive, "NOT_FOUND", "Club tier not found.", 404);
    assert(
      tier.creatorId !== member.id,
      "SELF_SUBSCRIBE_FORBIDDEN",
      "Creators cannot subscribe to their own Private Club tier.",
      400,
    );
    assert(
      !tier.creator.suspended &&
        !tier.creator.economicHold &&
        tier.creator.roles.includes("CREATOR"),
      "CREATOR_UNAVAILABLE",
      "Creator Private Club is currently unavailable.",
      409,
    );

    const existingSub = await tx.creatorMembershipSubscription.findUnique({
      where: { tierId_memberId: { tierId: tier.id, memberId: member.id } },
    });
    assert(
      !existingSub || existingSub.status !== "ACTIVE",
      "CLUB_ALREADY_SUBSCRIBED",
      "You already have an active subscription to this Private Club tier.",
      409,
    );

    const creatorPlan = await getActiveCreatorPlanSummary(tx, tier.creatorId, now);
    const split = computeCommerceFeeSplit(tier.monthlyPriceMinor, creatorPlan.commerceFeeBps);
    const debitAccount =
      parsed.paymentSource === "SIMULATED_CLEARING"
        ? {
            accountId: "platform:cash-clearing",
            kind: "CASH_CLEARING" as const,
            amountMinor: -split.grossMinor,
          }
        : {
            accountId: `user:${member.id}`,
            kind: "USER_PAYABLE" as const,
            userId: member.id,
            amountMinor: -split.grossMinor,
          };

    const subRef = randomUUID();
    const isDemo = dev || freshMember.isDemo || tier.creator.isDemo;
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `creator-club:${tier.id}:${member.id}:${subRef}`,
      kind: "CREATOR_MEMBERSHIP_FEE",
      referenceId: subRef,
      description: `Creator Private Club (${tier.name}) for @${tier.creator.handle ?? tier.creatorId}`,
      isDemo,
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
          accountId: `user:${tier.creatorId}`,
          kind: "USER_PAYABLE" as const,
          userId: tier.creatorId,
          amountMinor: split.creatorNetMinor,
        },
      ],
    });

    const sub = existingSub
      ? await tx.creatorMembershipSubscription.update({
          where: { id: existingSub.id },
          data: {
            status: "ACTIVE",
            currentPeriodKey: period.periodKey,
            monthlyGrossMinor: split.grossMinor,
            platformFeeBps: Number(split.feeBps),
            platformFeeMinor: split.platformFeeMinor,
            creatorNetMinor: split.creatorNetMinor,
            paymentSource: parsed.paymentSource,
            ledgerTransactionId: ledgerTx.id,
            isDemo,
            startedAt: now,
            currentPeriodEnd: period.end,
            canceledAt: null,
          },
        })
      : await tx.creatorMembershipSubscription.create({
          data: {
            tierId: tier.id,
            creatorId: tier.creatorId,
            memberId: member.id,
            status: "ACTIVE",
            currentPeriodKey: period.periodKey,
            monthlyGrossMinor: split.grossMinor,
            platformFeeBps: Number(split.feeBps),
            platformFeeMinor: split.platformFeeMinor,
            creatorNetMinor: split.creatorNetMinor,
            currency: "EUR",
            paymentSource: parsed.paymentSource,
            ledgerTransactionId: ledgerTx.id,
            isDemo,
            startedAt: now,
            currentPeriodEnd: period.end,
          },
        });

    await recordTermsConsent(tx, {
      userId: member.id,
      contextKind: "CREATOR_CLUB",
      referenceId: sub.id,
      ip,
    });

    await tx.auditLog.create({
      data: {
        actorId: member.id,
        action: "CREATOR_CLUB_SUBSCRIBED",
        targetId: sub.id,
        details: jsonValue({
          tierId: tier.id,
          creatorId: tier.creatorId,
          monthlyGrossMinor: split.grossMinor.toString(),
          platformFeeBps: Number(split.feeBps),
          platformFeeMinor: split.platformFeeMinor.toString(),
          creatorNetMinor: split.creatorNetMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: tier.creatorId,
      kind: "CREATOR_CLUB_SUBSCRIBED",
      titleKey: "clubTitle",
      bodyParams: {
        tier: tier.name,
        netEur: formatEurMinor(split.creatorNetMinor),
      },
      href: "/app/creator",
    });

    return { sub, tier };
  });

  return {
    id: created.sub.id,
    tierId: created.tier.id,
    tierName: created.tier.name,
    status: created.sub.status,
    monthlyGrossMinor: created.sub.monthlyGrossMinor.toString(),
    platformFeeBps: created.sub.platformFeeBps,
    platformFeeMinor: created.sub.platformFeeMinor.toString(),
    creatorNetMinor: created.sub.creatorNetMinor.toString(),
    exclusiveResourceUrl: created.tier.exclusiveResourceUrl,
    ledgerTransactionId: created.sub.ledgerTransactionId,
    receiptUrl: `/api/creator/club/subscriptions/${created.sub.id}/receipt.json`,
    currentPeriodEnd: created.sub.currentPeriodEnd.toISOString(),
  };
}

export async function cancelCreatorClubSubscription(member: User, subscriptionId: string) {
  await limitRate("club-cancel-mut", member.id, 20, 600);
  await assertUserNotTravelLocked(member.id, "CLUB_CANCEL");
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorMembershipSubscription.findFirst({
      where: { id: subscriptionId, memberId: member.id },
    });
    assert(existing, "NOT_FOUND", "Club subscription not found.", 404);
    const row = await tx.creatorMembershipSubscription.update({
      where: { id: existing.id },
      data: { status: "CANCELED", canceledAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId: member.id,
        action: "CREATOR_CLUB_CANCELED",
        targetId: row.id,
        details: jsonValue({ tierId: row.tierId, creatorId: row.creatorId }),
      },
    });
    return row;
  });

  return {
    id: updated.id,
    status: updated.status,
    canceledAt: updated.canceledAt?.toISOString() ?? now.toISOString(),
  };
}

export async function exportClubSubscriptionReceiptJson(user: User, subscriptionId: string) {
  const sub = await db.creatorMembershipSubscription.findUnique({
    where: { id: subscriptionId },
    include: {
      tier: { select: { name: true } },
      creator: { select: { handle: true, displayName: true } },
    },
  });
  assert(sub, "NOT_FOUND", "Club subscription not found.", 404);
  const authorized =
    sub.memberId === user.id || sub.creatorId === user.id || user.roles.includes("ADMIN");
  assert(authorized, "FORBIDDEN", "You cannot access this club receipt.", 403);

  const txEntries = await db.ledgerEntry.findMany({
    where: { transactionId: sub.ledgerTransactionId },
    include: { account: { select: { kind: true } } },
    orderBy: { id: "asc" },
  });

  const payload = {
    schema: "ruvora.commerce_receipt.v1" as const,
    environment:
      sub.isDemo || isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    commerceKind: "CREATOR_CLUB_MEMBERSHIP" as const,
    recordId: sub.id,
    ledgerTransactionId: sub.ledgerTransactionId,
    creatorHandle: sub.creator.handle ?? sub.creatorId,
    creatorDisplayName: sub.creator.displayName,
    itemTitle: sub.tier.name,
    currency: "EUR" as const,
    grossMinor: sub.monthlyGrossMinor.toString(),
    platformFeeBps: sub.platformFeeBps,
    platformFeeMinor: sub.platformFeeMinor.toString(),
    creatorNetMinor: sub.creatorNetMinor.toString(),
    paymentSource: sub.paymentSource,
    zeroRuMinted: true as const,
    zeroXpMinted: true as const,
    entriesSummary: txEntries.map((e, idx) => ({
      index: idx,
      accountKind: e.account.kind,
      signedAmountMinor: e.amountMinor.toString(),
    })),
    createdAt: sub.createdAt.toISOString(),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(user.id, "CLUB_RECEIPT_JSON", canonicalPayloadSha256);

  return {
    filename: `ruvora-club-receipt-${sub.id}.json`,
    canonicalPayloadSha256,
    watermarkCode: wm.code,
    body: JSON.stringify(
      {
        schema: "ruvora.commerce_receipt.v1",
        payload,
        canonicalPayloadSha256,
        signature,
        forensicWatermarkCode: wm.code,
      },
      null,
      2,
    ),
  };
}

// ============================================================================
// 2. Creator Storefront Bundles (2-5 Products, 15%-40% Discount, Atomic EUR)
// ============================================================================

export async function listCreatorStoreBundles(user: User) {
  requireRole(user, "CREATOR");
  const [bundles, products] = await Promise.all([
    db.creatorStoreBundle.findMany({
      where: { creatorId: user.id },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    }),
    db.creatorStoreProduct.findMany({
      where: { creatorId: user.id },
      select: { id: true, title: true, priceMinor: true, active: true },
    }),
  ]);
  const prodMap = new Map(products.map((p) => [p.id, p]));

  return {
    maxBundles: MAX_CREATOR_STORE_BUNDLES,
    bundles: bundles.map((b) => {
      const ids = Array.isArray(b.productIdsJson) ? (b.productIdsJson as string[]) : [];
      const items = ids
        .map((id) => prodMap.get(id))
        .filter(Boolean)
        .map((p) => ({
          id: p!.id,
          title: p!.title,
          priceMinor: p!.priceMinor.toString(),
          active: p!.active,
        }));
      const individualTotalMinor = items.reduce((acc, i) => acc + BigInt(i.priceMinor), 0n);
      return {
        id: b.id,
        slug: b.slug,
        title: b.title,
        description: b.description,
        productIds: ids,
        products: items,
        discountPct: b.discountPct,
        individualTotalMinor: individualTotalMinor.toString(),
        bundlePriceMinor: b.bundlePriceMinor.toString(),
        isActive: b.isActive,
        salesCount: b.salesCount,
        createdAt: b.createdAt.toISOString(),
      };
    }),
  };
}

export async function createCreatorStoreBundle(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-bundle-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "STORE_BUNDLE_CREATE");
  const parsed = createStoreBundleSchema.parse(input);
  const distinctIds = Array.from(new Set(parsed.productIds));
  assert(
    distinctIds.length >= 2 && distinctIds.length <= 5,
    "BUNDLE_PRODUCTS_INVALID",
    "Select between 2 and 5 distinct active storefront products.",
    400,
  );

  const created = await atomic(async (tx) => {
    const count = await tx.creatorStoreBundle.count({ where: { creatorId: user.id } });
    assert(
      count < MAX_CREATOR_STORE_BUNDLES,
      "BUNDLE_LIMIT_REACHED",
      `Maximum of ${MAX_CREATOR_STORE_BUNDLES} storefront bundles reached.`,
      400,
    );

    const ownedProducts = await tx.creatorStoreProduct.findMany({
      where: { creatorId: user.id, id: { in: distinctIds }, active: true },
      select: { id: true, priceMinor: true },
    });
    assert(
      ownedProducts.length === distinctIds.length,
      "BUNDLE_PRODUCTS_INVALID",
      "All selected products must be active items belonging to your storefront.",
      400,
    );

    const pricing = computeStoreBundlePrice(
      ownedProducts.map((p) => p.priceMinor),
      parsed.discountPct,
    );

    const baseSlug = slugifyStoreProductTitle(parsed.title);
    const collision = await tx.creatorStoreBundle.findUnique({
      where: { creatorId_slug: { creatorId: user.id, slug: baseSlug } },
      select: { id: true },
    });
    const slug = collision ? `${baseSlug}-${randomBytes(2).toString("hex")}` : baseSlug;

    const row = await tx.creatorStoreBundle.create({
      data: {
        creatorId: user.id,
        slug,
        title: parsed.title,
        description: parsed.description,
        productIdsJson: jsonValue(distinctIds),
        discountPct: pricing.discountPct,
        bundlePriceMinor: pricing.bundlePriceMinor,
        isActive: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_STORE_BUNDLE_CREATED",
        targetId: row.id,
        details: jsonValue({
          productIds: distinctIds,
          discountPct: pricing.discountPct,
          bundlePriceMinor: pricing.bundlePriceMinor.toString(),
        }),
      },
    });

    return { row, pricing };
  });

  return {
    id: created.row.id,
    slug: created.row.slug,
    title: created.row.title,
    description: created.row.description,
    productIds: distinctIds,
    discountPct: created.row.discountPct,
    individualTotalMinor: created.pricing.individualTotalMinor.toString(),
    bundlePriceMinor: created.row.bundlePriceMinor.toString(),
    isActive: created.row.isActive,
    salesCount: created.row.salesCount,
    createdAt: created.row.createdAt.toISOString(),
  };
}

export async function toggleCreatorStoreBundle(user: User, bundleId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("store-bundle-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "STORE_BUNDLE_TOGGLE");
  const parsed = toggleStoreBundleSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorStoreBundle.findFirst({
      where: { id: bundleId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Storefront bundle not found.", 404);
    const row = await tx.creatorStoreBundle.update({
      where: { id: existing.id },
      data: { isActive: parsed.isActive },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CREATOR_STORE_BUNDLE_TOGGLED",
        targetId: row.id,
        details: jsonValue({ isActive: row.isActive }),
      },
    });
    return row;
  });

  return { id: updated.id, isActive: updated.isActive };
}

export async function purchaseCreatorStoreBundle(
  buyer: User,
  bundleId: string,
  input: unknown,
  ip: string,
) {
  await limitRate("store-purchase-mut", buyer.id, 20, 600);
  await assertUserNotTravelLocked(buyer.id, "STORE_BUNDLE_PURCHASE");
  const parsed = purchaseStoreBundleSchema.parse(input);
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

  const preflight = await db.creatorStoreBundle.findUnique({
    where: { id: bundleId },
    select: { id: true, creatorId: true, bundlePriceMinor: true, isActive: true },
  });
  assert(preflight && preflight.isActive, "NOT_FOUND", "Storefront bundle not found.", 404);
  assert(
    preflight.creatorId !== buyer.id,
    "SELF_PURCHASE_FORBIDDEN",
    "Creators cannot purchase their own storefront bundles.",
    400,
  );

  let preflightGrossMinor = preflight.bundlePriceMinor;
  const normalizedPromoCode = parsed.promoCode ? normalizeStorePromoCode(parsed.promoCode) : "";
  if (normalizedPromoCode) {
    const preflightPromo = await db.storePromoCode.findUnique({
      where: {
        creatorId_code: { creatorId: preflight.creatorId, code: normalizedPromoCode },
      },
    });
    if (
      preflightPromo &&
      preflightPromo.active &&
      preflightPromo.usesCount < preflightPromo.maxUses &&
      (!preflightPromo.expiresAt || preflightPromo.expiresAt > new Date())
    ) {
      preflightGrossMinor = applyStorePromoDiscount(preflight.bundlePriceMinor, {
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

    const bundle = await tx.creatorStoreBundle.findUnique({
      where: { id: bundleId },
      include: { creator: true },
    });
    assert(bundle && bundle.isActive, "NOT_FOUND", "Storefront bundle not found.", 404);
    assert(
      bundle.creatorId !== buyer.id,
      "SELF_PURCHASE_FORBIDDEN",
      "Creators cannot purchase their own storefront bundles.",
      400,
    );
    assert(
      !bundle.creator.suspended &&
        !bundle.creator.economicHold &&
        bundle.creator.roles.includes("CREATOR"),
      "CREATOR_UNAVAILABLE",
      "Creator storefront is currently unavailable.",
      409,
    );

    const productIds = Array.isArray(bundle.productIdsJson)
      ? (bundle.productIdsJson as string[])
      : [];
    const includedProducts = await tx.creatorStoreProduct.findMany({
      where: { creatorId: bundle.creatorId, id: { in: productIds } },
      select: { id: true, title: true, deliveryUrl: true, kind: true },
    });
    assert(
      includedProducts.length >= 2,
      "BUNDLE_PRODUCTS_INVALID",
      "Included bundle products are no longer available.",
      409,
    );

    let appliedPromoId: string | null = null;
    let discountMinor = 0n;
    let finalGrossMinor = bundle.bundlePriceMinor;

    if (normalizedPromoCode) {
      const promo = await tx.storePromoCode.findUnique({
        where: { creatorId_code: { creatorId: bundle.creatorId, code: normalizedPromoCode } },
      });
      assert(
        promo && promo.active && (!promo.expiresAt || promo.expiresAt > now),
        "STORE_PROMO_INVALID",
        "Storefront promo code is invalid or expired.",
        400,
      );
      const updatedPromo = await tx.storePromoCode.updateMany({
        where: { id: promo.id, active: true, usesCount: { lt: promo.maxUses } },
        data: { usesCount: { increment: 1 } },
      });
      assert(
        updatedPromo.count === 1,
        "STORE_PROMO_INVALID",
        "Storefront promo code has reached its redemption limit.",
        409,
      );
      const discount = applyStorePromoDiscount(bundle.bundlePriceMinor, {
        discountType: promo.discountType as StorePromoDiscountType,
        discountValue: promo.discountValue,
      });
      appliedPromoId = promo.id;
      discountMinor = discount.discountMinor;
      finalGrossMinor = discount.finalGrossMinor;
    }

    const creatorPlan = await getActiveCreatorPlanSummary(tx, bundle.creatorId, now);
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

    const orderRef = randomUUID();
    const isDemo = dev || freshBuyer.isDemo || bundle.creator.isDemo;
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `store-bundle:${bundle.id}:${buyer.id}:${orderRef}`,
      kind: "CREATOR_STORE_SALE",
      referenceId: orderRef,
      description: `Storefront bundle (${bundle.title}) from @${bundle.creator.handle ?? bundle.creatorId}`,
      isDemo,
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
          accountId: `user:${bundle.creatorId}`,
          kind: "USER_PAYABLE" as const,
          userId: bundle.creatorId,
          amountMinor: split.creatorNetMinor,
        },
      ],
    });

    const primaryProduct = includedProducts[0]!;
    const order = await tx.creatorStoreOrder.create({
      data: {
        productId: primaryProduct.id,
        bundleId: bundle.id,
        creatorId: bundle.creatorId,
        buyerId: buyer.id,
        promoCodeId: appliedPromoId,
        discountMinor,
        grossMinor: split.grossMinor,
        platformFeeBps: Number(split.feeBps),
        platformFeeMinor: split.platformFeeMinor,
        creatorNetMinor: split.creatorNetMinor,
        currency: "EUR",
        paymentSource: parsed.paymentSource,
        buyerNote: parsed.buyerNote,
        ledgerTransactionId: ledgerTx.id,
        isDemo,
      },
    });

    await tx.creatorStoreBundle.update({
      where: { id: bundle.id },
      data: { salesCount: { increment: 1 } },
    });

    await recordTermsConsent(tx, {
      userId: buyer.id,
      contextKind: "STORE_BUNDLE",
      referenceId: order.id,
      ip,
    });

    await tx.auditLog.create({
      data: {
        actorId: buyer.id,
        action: "CREATOR_STORE_BUNDLE_PURCHASED",
        targetId: order.id,
        details: jsonValue({
          bundleId: bundle.id,
          creatorId: bundle.creatorId,
          includedProductIds: productIds,
          discountMinor: discountMinor.toString(),
          grossMinor: split.grossMinor.toString(),
          platformFeeBps: Number(split.feeBps),
          platformFeeMinor: split.platformFeeMinor.toString(),
          creatorNetMinor: split.creatorNetMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    return { order, bundle, includedProducts };
  });

  return {
    orderId: result.order.id,
    bundleId: result.bundle.id,
    bundleTitle: result.bundle.title,
    discountMinor: result.order.discountMinor.toString(),
    grossMinor: result.order.grossMinor.toString(),
    platformFeeBps: result.order.platformFeeBps,
    platformFeeMinor: result.order.platformFeeMinor.toString(),
    creatorNetMinor: result.order.creatorNetMinor.toString(),
    ledgerTransactionId: result.order.ledgerTransactionId,
    receiptUrl: `/api/store/orders/${result.order.id}/receipt.json`,
    unlockedProducts: result.includedProducts.map((p) => ({
      id: p.id,
      title: p.title,
      kind: p.kind,
      deliveryUrl: p.deliveryUrl,
    })),
  };
}

// ============================================================================
// 3. Multi-Milestone Deal Room Escrow (2-4 Milestones, Exact BigInt Sum)
// ============================================================================

export async function configureEscrowMilestones(
  user: User,
  escrowId: string,
  input: unknown,
  workspaceId?: string,
) {
  await limitRate("escrow-milestone-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "ESCROW_MILESTONE_CONFIGURE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = configureEscrowMilestonesSchema.parse(input);

  const created = await atomic(async (tx) => {
    const escrow = await tx.partnershipEscrow.findFirst({
      where: { id: escrowId, brandOwnerId: ws.ownerId },
      include: { milestones: true, dispute: true },
    });
    assert(escrow, "NOT_FOUND", "Partnership escrow not found.", 404);
    assert(
      escrow.status === "FUNDED",
      "ESCROW_ALREADY_SETTLED",
      "Milestones can only be configured on a newly funded escrow.",
      409,
    );
    assert(
      escrow.milestones.length === 0,
      "MILESTONES_ALREADY_CONFIGURED",
      "Milestones are already configured for this escrow.",
      409,
    );
    assert(
      !escrow.dispute || escrow.dispute.status === "RESOLVED",
      "ESCROW_UNDER_DISPUTE",
      "Cannot modify milestones while escrow is under dispute.",
      409,
    );

    let validated;
    try {
      validated = validateEscrowMilestones(
        escrow.grossMinor,
        parsed.milestones.map((m) => ({
          title: m.title,
          amountMinor: BigInt(m.amountMinor),
        })),
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : "VALIDATION_ERROR";
      throw new AppError(
        code === "MILESTONE_SUM_MISMATCH" ? "MILESTONE_SUM_MISMATCH" : "VALIDATION_ERROR",
        "Sum of milestones must equal the exact funded escrow amount.",
        400,
      );
    }

    const rows = [];
    for (const m of validated) {
      const row = await tx.partnershipEscrowMilestone.create({
        data: {
          escrowId: escrow.id,
          sequence: m.sequence,
          title: m.title,
          amountMinor: m.amountMinor,
          status: "PENDING",
        },
      });
      rows.push(row);
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_MILESTONES_CONFIGURED",
        targetId: escrow.id,
        details: jsonValue({
          milestonesCount: rows.length,
          grossMinor: escrow.grossMinor.toString(),
        }),
      },
    });

    return rows;
  });

  return {
    escrowId,
    milestones: created.map((m) => ({
      id: m.id,
      sequence: m.sequence,
      title: m.title,
      amountMinor: m.amountMinor.toString(),
      status: m.status,
    })),
  };
}

export async function submitMilestoneDeliverable(user: User, milestoneId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("escrow-milestone-deliv", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "ESCROW_MILESTONE_DELIVERABLE");
  const parsed = submitMilestoneDeliverableSchema.parse(input);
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
    const ms = await tx.partnershipEscrowMilestone.findUnique({
      where: { id: milestoneId },
      include: {
        escrow: {
          include: { dispute: true, agreement: { select: { title: true } } },
        },
      },
    });
    assert(ms && ms.escrow.creatorId === user.id, "NOT_FOUND", "Escrow milestone not found.", 404);
    assert(
      ms.status === "PENDING" || ms.status === "DELIVERABLE_SUBMITTED",
      "ESCROW_ALREADY_SETTLED",
      "This milestone has already been settled.",
      409,
    );
    assert(
      !ms.escrow.dispute || ms.escrow.dispute.status === "RESOLVED",
      "ESCROW_UNDER_DISPUTE",
      "Escrow is frozen under an active dispute.",
      409,
    );

    const now = new Date();
    const row = await tx.partnershipEscrowMilestone.update({
      where: { id: ms.id },
      data: {
        status: "DELIVERABLE_SUBMITTED",
        deliverableUrl: safeUrl,
        deliverableNote: parsed.deliverableNote,
        ugcPrecheckScore: precheck.score,
        deliverableSubmittedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_MILESTONE_DELIVERABLE_SUBMITTED",
        targetId: row.id,
        details: jsonValue({
          escrowId: ms.escrowId,
          sequence: ms.sequence,
          precheckScore: precheck.score,
        }),
      },
    });

    return row;
  });

  return {
    id: updated.id,
    escrowId: updated.escrowId,
    sequence: updated.sequence,
    status: updated.status,
    deliverableUrl: updated.deliverableUrl,
    ugcPrecheckScore: updated.ugcPrecheckScore,
    precheck,
  };
}

export async function settleEscrowMilestone(
  user: User,
  milestoneId: string,
  input: unknown,
  workspaceId?: string,
) {
  await limitRate("escrow-milestone-settle", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "ESCROW_MILESTONE_SETTLE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = settleMilestoneSchema.parse(input);
  const breaker = await getWithdrawalsCircuitBreakerState();
  assert(
    !breaker.active,
    "COMMERCE_PAUSED",
    "Monetary transfers are temporarily paused by platform security.",
    503,
  );
  const now = new Date();

  const result = await atomic(async (tx) => {
    const ms = await tx.partnershipEscrowMilestone.findUnique({
      where: { id: milestoneId },
      include: {
        escrow: {
          include: {
            dispute: true,
            agreement: { select: { title: true } },
            milestones: true,
          },
        },
      },
    });
    assert(
      ms && ms.escrow.brandOwnerId === ws.ownerId,
      "NOT_FOUND",
      "Escrow milestone not found.",
      404,
    );
    assert(
      ms.status === "PENDING" || ms.status === "DELIVERABLE_SUBMITTED",
      "ESCROW_ALREADY_SETTLED",
      "This milestone has already been settled.",
      409,
    );
    assert(
      !ms.escrow.dispute || ms.escrow.dispute.status === "RESOLVED",
      "ESCROW_UNDER_DISPUTE",
      "Escrow settlement is frozen while a dispute is open.",
      409,
    );

    const escrowAccountId = `escrow:deal:${ms.escrow.agreementId}`;
    let updatedMs;
    let settledLedgerId: string;

    if (parsed.action === "RELEASE") {
      assert(
        ms.status === "DELIVERABLE_SUBMITTED" && Boolean(ms.deliverableUrl),
        "DELIVERABLE_REQUIRED",
        "Submit milestone deliverable proof before releasing funds.",
        409,
      );
      const split = computeDealEscrowSplit(ms.amountMinor);
      const ledgerTx = await postZeroSumTransfer(tx, {
        key: `deal-milestone-release:${ms.id}`,
        kind: "DEAL_ESCROW_FEE",
        referenceId: ms.id,
        description: `Deal Escrow Milestone #${ms.sequence} (${ms.title}) released 92/8`,
        isDemo: ms.escrow.isDemo,
        entries: [
          {
            accountId: escrowAccountId,
            kind: "CAMPAIGN_ESCROW",
            amountMinor: -split.grossMinor,
          },
          {
            accountId: "platform:revenue",
            kind: "PLATFORM_REVENUE",
            amountMinor: split.platformFeeMinor,
          },
          {
            accountId: `user:${ms.escrow.creatorId}`,
            kind: "USER_PAYABLE",
            userId: ms.escrow.creatorId,
            amountMinor: split.creatorNetMinor,
          },
        ],
      });
      settledLedgerId = ledgerTx.id;
      updatedMs = await tx.partnershipEscrowMilestone.update({
        where: { id: ms.id },
        data: {
          status: "RELEASED",
          releaseLedgerTxId: ledgerTx.id,
          creatorNetMinor: split.creatorNetMinor,
          platformFeeMinor: split.platformFeeMinor,
          settledAt: now,
        },
      });
    } else {
      const ledgerTx = await postZeroSumTransfer(tx, {
        key: `deal-milestone-refund:${ms.id}`,
        kind: "DEAL_ESCROW_REFUND",
        referenceId: ms.id,
        description: `Deal Escrow Milestone #${ms.sequence} (${ms.title}) refunded 100%`,
        isDemo: ms.escrow.isDemo,
        entries: [
          {
            accountId: escrowAccountId,
            kind: "CAMPAIGN_ESCROW",
            amountMinor: -ms.amountMinor,
          },
          {
            accountId: `advertiser:${ms.escrow.brandOwnerId}`,
            kind: "ADVERTISER_AVAILABLE",
            userId: ms.escrow.brandOwnerId,
            amountMinor: ms.amountMinor,
          },
        ],
      });
      settledLedgerId = ledgerTx.id;
      updatedMs = await tx.partnershipEscrowMilestone.update({
        where: { id: ms.id },
        data: {
          status: "REFUNDED",
          refundLedgerTxId: ledgerTx.id,
          settledAt: now,
        },
      });
    }

    // Check if all milestones on parent escrow are now terminal
    const allMilestones = await tx.partnershipEscrowMilestone.findMany({
      where: { escrowId: ms.escrowId },
    });
    const allTerminal = allMilestones.every(
      (item) => item.status === "RELEASED" || item.status === "REFUNDED",
    );
    let parentStatus = ms.escrow.status;
    if (allTerminal) {
      const anyReleased = allMilestones.some((item) => item.status === "RELEASED");
      parentStatus = anyReleased ? "RELEASED" : "REFUNDED";
      await tx.partnershipEscrow.update({
        where: { id: ms.escrowId },
        data: {
          status: parentStatus,
          settlementLedgerTransactionId: settledLedgerId,
          settledAt: now,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action:
          parsed.action === "RELEASE"
            ? "DEAL_ESCROW_MILESTONE_RELEASED"
            : "DEAL_ESCROW_MILESTONE_REFUNDED",
        targetId: ms.id,
        details: jsonValue({
          escrowId: ms.escrowId,
          sequence: ms.sequence,
          amountMinor: ms.amountMinor.toString(),
          ledgerTransactionId: settledLedgerId,
          parentStatus,
          zeroRuMinted: true,
        }),
      },
    });

    return { updatedMs, parentStatus };
  });

  return {
    id: result.updatedMs.id,
    escrowId: result.updatedMs.escrowId,
    status: result.updatedMs.status,
    creatorNetMinor: result.updatedMs.creatorNetMinor.toString(),
    platformFeeMinor: result.updatedMs.platformFeeMinor.toString(),
    parentEscrowStatus: result.parentStatus,
  };
}

// ============================================================================
// 4. UGC Paid-Media / Whitelisting Usage Rights Licenses (24th Schema)
// ============================================================================

export async function listUgcUsageLicenses(
  user: User,
  scope: "brand" | "creator" = "brand",
  workspaceId?: string,
) {
  if (scope === "creator") {
    requireRole(user, "CREATOR");
    const rows = await db.ugcUsageRightsLicense.findMany({
      where: { creatorId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        creator: { select: { handle: true, displayName: true } },
        workspaceOwner: { select: { displayName: true } },
      },
    });
    return {
      scope: "creator" as const,
      platformFeeBps: Number(UGC_LICENSE_PLATFORM_FEE_BPS),
      licenses: rows.map(serializeUgcLicense),
    };
  }

  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const rows = await db.ugcUsageRightsLicense.findMany({
    where: { workspaceOwnerId: ws.ownerId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      creator: { select: { handle: true, displayName: true } },
      workspaceOwner: { select: { displayName: true } },
    },
  });
  return {
    scope: "brand" as const,
    ownerId: ws.ownerId,
    platformFeeBps: Number(UGC_LICENSE_PLATFORM_FEE_BPS),
    licenses: rows.map(serializeUgcLicense),
  };
}

function serializeUgcLicense(r: {
  id: string;
  agreementId: string | null;
  assetTitle: string;
  assetUrl: string;
  durationDays: number;
  territory: string;
  channelsJson: Prisma.JsonValue;
  grossMinor: bigint;
  platformFeeBps: number;
  platformFeeMinor: bigint;
  creatorNetMinor: bigint;
  currency: string;
  status: string;
  paymentSource: string;
  ledgerTransactionId: string;
  isDemo: boolean;
  startsAt: Date;
  endsAt: Date;
  createdAt: Date;
  creator?: { handle: string | null; displayName: string };
  workspaceOwner?: { displayName: string };
}) {
  return {
    id: r.id,
    agreementId: r.agreementId,
    creatorHandle: r.creator?.handle ?? null,
    creatorDisplayName: r.creator?.displayName ?? "",
    brandDisplayName: r.workspaceOwner?.displayName ?? "",
    assetTitle: r.assetTitle,
    assetUrl: r.assetUrl,
    durationDays: r.durationDays,
    territory: r.territory,
    channels: Array.isArray(r.channelsJson) ? (r.channelsJson as string[]) : [],
    grossMinor: r.grossMinor.toString(),
    platformFeeBps: r.platformFeeBps,
    platformFeeMinor: r.platformFeeMinor.toString(),
    creatorNetMinor: r.creatorNetMinor.toString(),
    currency: r.currency,
    status: r.status,
    paymentSource: r.paymentSource,
    ledgerTransactionId: r.ledgerTransactionId,
    isDemo: r.isDemo,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    jsonUrl: `/api/deal-room/ugc-licenses/${r.id}/certificate.json`,
    pdfUrl: `/api/deal-room/ugc-licenses/${r.id}/certificate.pdf`,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function createUgcUsageLicense(
  user: User,
  input: unknown,
  ip: string,
  workspaceId?: string,
) {
  await limitRate("ugc-license-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "UGC_LICENSE_PURCHASE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const parsed = createUgcUsageLicenseSchema.parse(input);
  const safeAssetUrl = await assertSafePublicUrl(parsed.assetUrl, user.id);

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

  const split = computeUgcLicenseSplit(BigInt(parsed.grossMinor));
  await assertCommerceVelocityAllowed(user.id, split.grossMinor, "UGC_USAGE_LICENSE_FEE");

  const now = new Date();
  const endsAt = new Date(now.getTime() + parsed.durationDays * 24 * 60 * 60_000);

  const created = await atomic(async (tx) => {
    const owner = await tx.user.findUniqueOrThrow({ where: { id: ws.ownerId } });
    assert(!owner.suspended && !owner.economicHold, "ACCOUNT_HOLD", "Account is on hold.", 403);

    let creatorId: string | null = null;
    let linkedAgreementId: string | null = null;

    if (parsed.agreementId) {
      const ag = await tx.partnershipAgreement.findUnique({
        where: { id: parsed.agreementId },
        select: { id: true, creatorId: true },
      });
      assert(ag, "NOT_FOUND", "Partnership agreement not found.", 404);
      creatorId = ag.creatorId;
      linkedAgreementId = ag.id;
    } else if (parsed.creatorHandle) {
      const clean = parsed.creatorHandle.replace(/^@/, "").toLowerCase();
      const c = await tx.user.findFirst({
        where: { handle: { equals: clean, mode: "insensitive" }, roles: { has: "CREATOR" } },
        select: { id: true },
      });
      assert(c, "NOT_FOUND", "Creator profile not found.", 404);
      creatorId = c.id;
    }
    assert(creatorId, "VALIDATION_ERROR", "Specify a creatorHandle or agreementId.", 400);
    assert(
      creatorId !== ws.ownerId && creatorId !== user.id,
      "SELF_LICENSE_FORBIDDEN",
      "A creator cannot purchase a UGC usage rights license from themselves.",
      400,
    );

    const creator = await tx.user.findUniqueOrThrow({
      where: { id: creatorId },
      select: {
        id: true,
        handle: true,
        displayName: true,
        suspended: true,
        economicHold: true,
        isDemo: true,
      },
    });
    assert(
      !creator.suspended && !creator.economicHold,
      "CREATOR_UNAVAILABLE",
      "Creator account cannot currently receive usage license settlements.",
      409,
    );

    const debitEntry =
      parsed.paymentSource === "SIMULATED_CLEARING"
        ? {
            accountId: "platform:cash-clearing",
            kind: "CASH_CLEARING" as const,
            amountMinor: -split.grossMinor,
          }
        : {
            accountId: `advertiser:${ws.ownerId}`,
            kind: "ADVERTISER_AVAILABLE" as const,
            userId: ws.ownerId,
            amountMinor: -split.grossMinor,
          };

    const licRef = randomUUID();
    const isDemo = dev || owner.isDemo || creator.isDemo;
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `ugc-license:${ws.ownerId}:${creator.id}:${licRef}`,
      kind: "UGC_USAGE_LICENSE_FEE",
      referenceId: licRef,
      description: `UGC Paid-Media License (${parsed.durationDays}d) · ${parsed.assetTitle} (@${creator.handle ?? creator.id})`,
      isDemo,
      entries: [
        debitEntry,
        {
          accountId: "platform:revenue",
          kind: "PLATFORM_REVENUE",
          amountMinor: split.platformFeeMinor,
        },
        {
          accountId: `user:${creator.id}`,
          kind: "USER_PAYABLE",
          userId: creator.id,
          amountMinor: split.creatorNetMinor,
        },
      ],
    });

    const row = await tx.ugcUsageRightsLicense.create({
      data: {
        agreementId: linkedAgreementId,
        creatorId: creator.id,
        brandUserId: user.id,
        workspaceOwnerId: ws.ownerId,
        assetTitle: parsed.assetTitle,
        assetUrl: safeAssetUrl,
        durationDays: parsed.durationDays,
        territory: parsed.territory,
        channelsJson: jsonValue(parsed.channels),
        grossMinor: split.grossMinor,
        platformFeeBps: Number(UGC_LICENSE_PLATFORM_FEE_BPS),
        platformFeeMinor: split.platformFeeMinor,
        creatorNetMinor: split.creatorNetMinor,
        currency: "EUR",
        status: "ACTIVE",
        paymentSource: parsed.paymentSource,
        ledgerTransactionId: ledgerTx.id,
        isDemo,
        startsAt: now,
        endsAt,
      },
      include: {
        creator: { select: { handle: true, displayName: true } },
        workspaceOwner: { select: { displayName: true } },
      },
    });

    await recordTermsConsent(tx, {
      userId: user.id,
      contextKind: "UGC_LICENSE",
      referenceId: row.id,
      ip,
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "UGC_USAGE_LICENSE_PURCHASED",
        targetId: row.id,
        details: jsonValue({
          creatorId: creator.id,
          workspaceOwnerId: ws.ownerId,
          durationDays: parsed.durationDays,
          grossMinor: split.grossMinor.toString(),
          platformFeeMinor: split.platformFeeMinor.toString(),
          creatorNetMinor: split.creatorNetMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    await notifyUser(tx, {
      userId: creator.id,
      kind: "UGC_USAGE_LICENSE",
      titleKey: "ugcLicenseTitle",
      bodyParams: {
        asset: parsed.assetTitle,
        netEur: formatEurMinor(split.creatorNetMinor),
      },
      href: "/app/creator",
    });

    return row;
  });

  return serializeUgcLicense(created);
}

export async function exportUgcLicenseJson(user: User, licenseId: string) {
  const lic = await db.ugcUsageRightsLicense.findUnique({
    where: { id: licenseId },
    include: {
      creator: { select: { handle: true, displayName: true } },
      workspaceOwner: { select: { displayName: true } },
    },
  });
  assert(lic, "NOT_FOUND", "UGC usage rights license not found.", 404);
  const authorized =
    lic.creatorId === user.id ||
    lic.brandUserId === user.id ||
    lic.workspaceOwnerId === user.id ||
    user.roles.includes("ADMIN");
  assert(authorized, "FORBIDDEN", "You cannot access this usage rights certificate.", 403);

  const txEntries = await db.ledgerEntry.findMany({
    where: { transactionId: lic.ledgerTransactionId },
    include: { account: { select: { kind: true } } },
    orderBy: { id: "asc" },
  });

  const payload = {
    schema: "ruvora.ugc_usage_license.v1" as const,
    environment:
      lic.isDemo || isDevelopment() ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    licenseId: lic.id,
    agreementId: lic.agreementId,
    ledgerTransactionId: lic.ledgerTransactionId,
    creatorHandle: lic.creator.handle ?? lic.creatorId,
    creatorDisplayName: lic.creator.displayName,
    brandDisplayName: lic.workspaceOwner.displayName,
    assetTitle: lic.assetTitle,
    assetUrl: lic.assetUrl,
    durationDays: lic.durationDays,
    territory: lic.territory,
    channels: Array.isArray(lic.channelsJson) ? (lic.channelsJson as string[]) : [],
    currency: "EUR" as const,
    grossMinor: lic.grossMinor.toString(),
    platformFeeBps: lic.platformFeeBps,
    platformFeeMinor: lic.platformFeeMinor.toString(),
    creatorNetMinor: lic.creatorNetMinor.toString(),
    startsAt: lic.startsAt.toISOString(),
    endsAt: lic.endsAt.toISOString(),
    zeroRuMinted: true as const,
    zeroXpMinted: true as const,
    entriesSummary: txEntries.map((e, idx) => ({
      index: idx,
      accountKind: e.account.kind,
      signedAmountMinor: e.amountMinor.toString(),
    })),
    createdAt: lic.createdAt.toISOString(),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(user.id, "UGC_LICENSE_JSON", canonicalPayloadSha256);

  return {
    filename: `ruvora-ugc-license-${lic.id}.json`,
    canonicalPayloadSha256,
    watermarkCode: wm.code,
    body: JSON.stringify(
      {
        schema: "ruvora.ugc_usage_license.v1",
        payload,
        canonicalPayloadSha256,
        signature,
        forensicWatermarkCode: wm.code,
      },
      null,
      2,
    ),
  };
}

export async function generateUgcLicensePdf(user: User, licenseId: string) {
  const lic = await db.ugcUsageRightsLicense.findUnique({
    where: { id: licenseId },
    include: {
      creator: { select: { handle: true, displayName: true } },
      workspaceOwner: { select: { displayName: true } },
    },
  });
  assert(lic, "NOT_FOUND", "UGC usage rights license not found.", 404);
  const authorized =
    lic.creatorId === user.id ||
    lic.brandUserId === user.id ||
    lic.workspaceOwnerId === user.id ||
    user.roles.includes("ADMIN");
  assert(authorized, "FORBIDDEN", "You cannot access this usage rights certificate.", 403);

  const channels = Array.isArray(lic.channelsJson) ? (lic.channelsJson as string[]).join(", ") : "";
  const lines: PdfLine[] = [
    { text: "UGC PAID-MEDIA & WHITELISTING USAGE RIGHTS LICENSE", size: 13, bold: true },
    {
      text:
        lic.isDemo || isDevelopment()
          ? "DEVELOPMENT / SIMULATED RIGHTS CERTIFICATE - ISOLATED FROM PRODUCTION"
          : "OFFICIAL CRYPTOGRAPHICALLY ANCHORED USAGE RIGHTS CERTIFICATE",
      size: 9,
      bold: true,
      gapBefore: 4,
    },
    { text: `License ID: ${lic.id}`, gapBefore: 12 },
    {
      text: `Creator Licensor: ${lic.creator.displayName} (@${lic.creator.handle ?? lic.creatorId})`,
    },
    { text: `Brand Licensee: ${lic.workspaceOwner.displayName}` },
    { text: `Creative Asset: ${lic.assetTitle}`, bold: true, gapBefore: 8 },
    { text: `Asset URL: ${lic.assetUrl}` },
    {
      text: `Term: ${lic.durationDays} days (${lic.startsAt.toISOString().slice(0, 10)} to ${lic.endsAt.toISOString().slice(0, 10)})`,
      bold: true,
      gapBefore: 8,
    },
    { text: `Territory: ${lic.territory}` },
    { text: `Authorized Channels: ${channels}` },
    {
      text: `Settlement: ${formatEurMinor(lic.grossMinor)} gross | Creator 92%: ${formatEurMinor(lic.creatorNetMinor)} | Platform 8%: ${formatEurMinor(lic.platformFeeMinor)}`,
      gapBefore: 10,
      bold: true,
    },
    { text: `Ledger Transaction ID: ${lic.ledgerTransactionId}` },
    {
      text: "Economic Separation Notice: Grants commercial paid-media rights only. Mints 0 RU, 0 XP, and 0 Event Points.",
      size: 8,
      gapBefore: 14,
    },
  ];

  const buffer = buildPdfDocument(`UGC Usage License - ${lic.id}`, lines);
  const sha256 = sha256Hex(buffer);
  const wm = await stampForensicWatermark(user.id, "UGC_LICENSE_PDF", sha256);

  return {
    buffer,
    sha256,
    watermarkCode: wm.code,
    filename: `ruvora-ugc-license-${lic.id}.pdf`,
  };
}

// ============================================================================
// 5. Creator Sponsorship Booking Calendar Slots (0 EUR / 0 RU)
// ============================================================================

export async function listPublicBookingSlots(handle: string) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const creator = await db.user.findFirst({
    where: {
      handle: { equals: cleanHandle, mode: "insensitive" },
      suspended: false,
      roles: { has: "CREATOR" },
    },
    select: { id: true, handle: true, displayName: true },
  });
  assert(creator, "NOT_FOUND", "Creator profile not found.", 404);

  const slots = await db.creatorBookingSlot.findMany({
    where: { creatorId: creator.id, status: { in: ["OPEN", "REQUESTED", "BOOKED"] } },
    orderBy: [{ monthKey: "asc" }, { createdAt: "asc" }],
    take: 24,
  });

  return {
    creatorHandle: creator.handle,
    creatorDisplayName: creator.displayName,
    slots: slots.map((s) => ({
      id: s.id,
      monthKey: s.monthKey,
      slotLabel: s.slotLabel,
      formatTitle: s.formatTitle,
      indicativeMinor: s.indicativeMinor.toString(),
      status: s.status,
    })),
  };
}

export async function listCreatorBookingSlots(user: User) {
  requireRole(user, "CREATOR");
  const slots = await db.creatorBookingSlot.findMany({
    where: { creatorId: user.id },
    orderBy: [{ monthKey: "asc" }, { createdAt: "desc" }],
    take: 40,
  });
  return {
    maxOpenSlots: MAX_OPEN_BOOKING_SLOTS,
    slots: slots.map((s) => ({
      id: s.id,
      monthKey: s.monthKey,
      slotLabel: s.slotLabel,
      formatTitle: s.formatTitle,
      indicativeMinor: s.indicativeMinor.toString(),
      status: s.status,
      inquiryId: s.inquiryId,
      bookedByName: s.bookedByName,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

export async function createCreatorBookingSlot(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("booking-slot-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "BOOKING_SLOT_CREATE");
  const parsed = createBookingSlotSchema.parse(input);

  const created = await atomic(async (tx) => {
    const openCount = await tx.creatorBookingSlot.count({
      where: { creatorId: user.id, status: "OPEN" },
    });
    assert(
      openCount < MAX_OPEN_BOOKING_SLOTS,
      "BOOKING_SLOT_LIMIT_REACHED",
      `Maximum of ${MAX_OPEN_BOOKING_SLOTS} open booking slots reached.`,
      400,
    );
    const row = await tx.creatorBookingSlot.create({
      data: {
        creatorId: user.id,
        monthKey: parsed.monthKey,
        slotLabel: parsed.slotLabel,
        formatTitle: parsed.formatTitle,
        indicativeMinor: BigInt(parsed.indicativeMinor),
        status: "OPEN",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "BOOKING_SLOT_CREATED",
        targetId: row.id,
        details: jsonValue({ monthKey: row.monthKey, slotLabel: row.slotLabel }),
      },
    });
    return row;
  });

  return {
    id: created.id,
    monthKey: created.monthKey,
    slotLabel: created.slotLabel,
    formatTitle: created.formatTitle,
    indicativeMinor: created.indicativeMinor.toString(),
    status: created.status,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateCreatorBookingSlot(user: User, slotId: string, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("booking-slot-mut", user.id, 25, 600);
  await assertUserNotTravelLocked(user.id, "BOOKING_SLOT_UPDATE");
  const parsed = updateBookingSlotSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.creatorBookingSlot.findFirst({
      where: { id: slotId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Booking slot not found.", 404);
    const row = await tx.creatorBookingSlot.update({
      where: { id: existing.id },
      data: { status: parsed.status },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "BOOKING_SLOT_UPDATED",
        targetId: row.id,
        details: jsonValue({ status: row.status }),
      },
    });
    return row;
  });

  return { id: updated.id, status: updated.status };
}

export async function requestBookingSlot(
  handle: string,
  slotId: string,
  input: unknown,
  ip: string,
) {
  await limitRate("booking-slot-req-ip", ip, 10, 3600);
  const parsed = requestBookingSlotSchema.parse(input);
  if (parsed.website.trim().length > 0) {
    // Silent honeypot success
    return { requested: true, slotId, inquiryId: null };
  }
  validateEncryptionKey();

  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const creator = await db.user.findFirst({
    where: {
      handle: { equals: cleanHandle, mode: "insensitive" },
      suspended: false,
      roles: { has: "CREATOR" },
    },
    select: { id: true, handle: true, displayName: true },
  });
  assert(creator, "NOT_FOUND", "Creator profile not found.", 404);

  const res = await atomic(async (tx) => {
    const slot = await tx.creatorBookingSlot.findFirst({
      where: { id: slotId, creatorId: creator.id },
    });
    assert(slot, "NOT_FOUND", "Booking slot not found.", 404);
    assert(
      slot.status === "OPEN",
      "BOOKING_SLOT_UNAVAILABLE",
      "This booking slot is no longer open for requests.",
      409,
    );

    const inquiryId = randomUUID();
    const contactEmailCiphertext = sealSecret(
      parsed.senderEmail.toLowerCase(),
      `brand-inquiry-email:${creator.id}:${inquiryId}`,
    );
    const brandName = parsed.companyName?.trim() || parsed.senderName;
    const prefix = `[Slot ${slot.monthKey} · ${slot.slotLabel} · ${slot.formatTitle}] `;
    await tx.brandInquiry.create({
      data: {
        id: inquiryId,
        creatorId: creator.id,
        brandName,
        contactEmailCiphertext,
        network: "Booking Calendar",
        budgetRange: slot.indicativeMinor >= 200000n ? "2000_5000" : "500_2000",
        message: `${prefix}${parsed.message}`.slice(0, 1200),
        status: "NEW",
      },
    });

    await tx.creatorBookingSlot.update({
      where: { id: slot.id },
      data: {
        status: "REQUESTED",
        inquiryId,
        bookedByName: brandName.slice(0, 80),
      },
    });

    await notifyUser(tx, {
      userId: creator.id,
      kind: "BOOKING_SLOT_REQUESTED",
      titleKey: "bookingTitle",
      bodyParams: { brand: brandName, slot: `${slot.monthKey} ${slot.slotLabel}` },
      href: "/app/creator",
    });

    return { inquiryId, slotId: slot.id };
  });

  return { requested: true, slotId: res.slotId, inquiryId: res.inquiryId };
}

// ============================================================================
// 6. Deal Room Escrow Dispute Center (Strict 4-Eyes MFA Arbitration)
// ============================================================================

export async function openDealEscrowDispute(user: User, escrowId: string, input: unknown) {
  await limitRate("escrow-dispute-open", user.id, 10, 600);
  await assertUserNotTravelLocked(user.id, "ESCROW_DISPUTE_OPEN");
  const parsed = openEscrowDisputeSchema.parse(input);
  const safeEvidenceUrl = parsed.evidenceUrl
    ? await assertSafePublicUrl(parsed.evidenceUrl, user.id)
    : null;

  const created = await atomic(async (tx) => {
    const escrow = await tx.partnershipEscrow.findUnique({
      where: { id: escrowId },
      include: { dispute: true, agreement: { select: { title: true } } },
    });
    assert(escrow, "NOT_FOUND", "Partnership escrow not found.", 404);
    assert(
      escrow.status === "FUNDED" || escrow.status === "DELIVERABLE_SUBMITTED",
      "ESCROW_ALREADY_SETTLED",
      "Disputes can only be opened on unsettled escrows.",
      409,
    );
    assert(
      !escrow.dispute,
      "ESCROW_DISPUTE_ALREADY_OPEN",
      "A dispute is already open for this Deal Room escrow.",
      409,
    );

    let role: "CREATOR" | "BRAND" | null = null;
    if (escrow.creatorId === user.id) {
      role = "CREATOR";
    } else if (escrow.brandOwnerId === user.id) {
      role = "BRAND";
    } else {
      const wsMember = await tx.workspaceMember.findFirst({
        where: { ownerId: escrow.brandOwnerId, memberId: user.id },
      });
      if (wsMember) role = "BRAND";
    }
    assert(role, "FORBIDDEN", "Only the creator or brand workspace can dispute this escrow.", 403);

    const row = await tx.dealEscrowDispute.create({
      data: {
        escrowId: escrow.id,
        openedByUserId: user.id,
        openedByRole: role,
        reason: parsed.reason,
        evidenceUrl: safeEvidenceUrl,
        status: "OPEN",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEAL_ESCROW_DISPUTE_OPENED",
        targetId: row.id,
        details: jsonValue({
          escrowId: escrow.id,
          openedByRole: role,
        }),
      },
    });

    const counterpartyId = role === "CREATOR" ? escrow.brandOwnerId : escrow.creatorId;
    await notifyUser(tx, {
      userId: counterpartyId,
      kind: "DEAL_ESCROW_DISPUTE",
      titleKey: "escrowDisputeTitle",
      bodyParams: { title: escrow.agreement.title },
      href: role === "CREATOR" ? "/app/advertiser?tab=ops" : "/app/creator",
    });

    return row;
  });

  return {
    id: created.id,
    escrowId: created.escrowId,
    openedByRole: created.openedByRole,
    reason: created.reason,
    evidenceUrl: created.evidenceUrl,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function listAdminEscrowDisputes(admin: User) {
  requireRole(admin, "ADMIN");
  const rows = await db.dealEscrowDispute.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 50,
    include: {
      escrow: {
        include: {
          agreement: { select: { title: true } },
          creator: { select: { handle: true, displayName: true } },
          brandOwner: { select: { displayName: true } },
          milestones: { select: { status: true, amountMinor: true } },
        },
      },
      firstAdmin: { select: { displayName: true } },
      secondAdmin: { select: { displayName: true } },
    },
  });

  return {
    disputes: rows.map((d) => {
      const settledMilestonesMinor = d.escrow.milestones
        .filter((m) => m.status === "RELEASED" || m.status === "REFUNDED")
        .reduce((acc, m) => acc + m.amountMinor, 0n);
      const remainingMinor =
        d.escrow.grossMinor > settledMilestonesMinor
          ? d.escrow.grossMinor - settledMilestonesMinor
          : 0n;
      return {
        id: d.id,
        escrowId: d.escrowId,
        agreementTitle: d.escrow.agreement.title,
        creatorHandle: d.escrow.creator.handle,
        creatorDisplayName: d.escrow.creator.displayName,
        brandDisplayName: d.escrow.brandOwner.displayName,
        grossMinor: d.escrow.grossMinor.toString(),
        remainingMinor: remainingMinor.toString(),
        openedByRole: d.openedByRole,
        reason: d.reason,
        evidenceUrl: d.evidenceUrl,
        status: d.status,
        resolutionMode: d.resolutionMode,
        creatorShareBps: d.creatorShareBps,
        firstAdminId: d.firstAdminId,
        firstAdminName: d.firstAdmin?.displayName ?? null,
        firstAdminNote: d.firstAdminNote,
        firstApprovedAt: d.firstApprovedAt?.toISOString() ?? null,
        secondAdminName: d.secondAdmin?.displayName ?? null,
        resolvedAt: d.resolvedAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
      };
    }),
  };
}

export async function reviewAdminEscrowDispute(
  admin: User,
  sessionToken: string | undefined,
  disputeId: string,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await assertUserNotTravelLocked(admin.id, "ADMIN_ESCROW_DISPUTE_REVIEW");
  const parsed = reviewEscrowDisputeSchema.parse(input);
  const now = new Date();

  const result = await atomic(async (tx) => {
    const dispute = await tx.dealEscrowDispute.findUnique({
      where: { id: disputeId },
      include: {
        escrow: {
          include: {
            agreement: { select: { title: true } },
            milestones: true,
          },
        },
      },
    });
    assert(dispute, "NOT_FOUND", "Escrow dispute not found.", 404);
    assert(
      dispute.status === "OPEN" || dispute.status === "FIRST_APPROVED",
      "ESCROW_ALREADY_SETTLED",
      "This escrow dispute has already been resolved.",
      409,
    );
    assert(
      dispute.escrow.creatorId !== admin.id && dispute.escrow.brandOwnerId !== admin.id,
      "SELF_APPROVAL",
      "An administrator involved in the escrow cannot arbitrate this dispute.",
      403,
    );

    const settledMilestonesMinor = dispute.escrow.milestones
      .filter((m) => m.status === "RELEASED" || m.status === "REFUNDED")
      .reduce((acc, m) => acc + m.amountMinor, 0n);
    const remainingMinor = dispute.escrow.grossMinor - settledMilestonesMinor;
    assert(
      remainingMinor > 0n,
      "ESCROW_ALREADY_SETTLED",
      "No unsettled escrow balance remains.",
      409,
    );

    const split = computeEscrowDisputeSplit(
      remainingMinor,
      parsed.resolutionMode,
      parsed.creatorShareBps,
    );

    // Stage 1: First independent admin approval
    if (dispute.status === "OPEN") {
      const updated = await tx.dealEscrowDispute.update({
        where: { id: dispute.id },
        data: {
          status: "FIRST_APPROVED",
          resolutionMode: parsed.resolutionMode,
          creatorShareBps: split.creatorShareBps,
          firstAdminId: admin.id,
          firstAdminNote: parsed.note,
          firstApprovedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: "DEAL_ESCROW_DISPUTE_FIRST_APPROVED",
          targetId: dispute.id,
          details: jsonValue({
            escrowId: dispute.escrowId,
            resolutionMode: parsed.resolutionMode,
            creatorShareBps: split.creatorShareBps,
          }),
        },
      });
      return { stage: "FIRST_APPROVED" as const, dispute: updated, split };
    }

    // Stage 2: Second independent admin MUST differ from firstAdminId and match terms
    assert(
      dispute.firstAdminId && dispute.firstAdminId !== admin.id,
      "SELF_APPROVAL",
      "A second independent administrator must confirm this 4-Eyes dispute arbitration.",
      403,
    );
    assert(
      dispute.resolutionMode === parsed.resolutionMode &&
        (dispute.creatorShareBps ?? split.creatorShareBps) === split.creatorShareBps,
      "APPROVAL_PAYLOAD_MISMATCH",
      "Second administrator decision must match the first administrator's resolution mode and split.",
      409,
    );

    const escrowAccountId = `escrow:deal:${dispute.escrow.agreementId}`;
    const entries: {
      accountId: string;
      kind: AccountKind;
      userId?: string;
      amountMinor: bigint;
    }[] = [
      {
        accountId: escrowAccountId,
        kind: "CAMPAIGN_ESCROW",
        amountMinor: -split.remainingMinor,
      },
    ];
    if (split.platformFeeMinor > 0n) {
      entries.push({
        accountId: "platform:revenue",
        kind: "PLATFORM_REVENUE",
        amountMinor: split.platformFeeMinor,
      });
    }
    if (split.creatorNetMinor > 0n) {
      entries.push({
        accountId: `user:${dispute.escrow.creatorId}`,
        kind: "USER_PAYABLE",
        userId: dispute.escrow.creatorId,
        amountMinor: split.creatorNetMinor,
      });
    }
    if (split.brandRefundMinor > 0n) {
      entries.push({
        accountId: `advertiser:${dispute.escrow.brandOwnerId}`,
        kind: "ADVERTISER_AVAILABLE",
        userId: dispute.escrow.brandOwnerId,
        amountMinor: split.brandRefundMinor,
      });
    }

    const ledgerKind = split.creatorNetMinor > 0n ? "DEAL_ESCROW_FEE" : "DEAL_ESCROW_REFUND";
    const ledgerTx = await postZeroSumTransfer(tx, {
      key: `deal-dispute-resolve:${dispute.id}`,
      kind: ledgerKind,
      referenceId: dispute.id,
      description: `4-Eyes Deal Escrow Dispute Resolution (${parsed.resolutionMode} · ${split.creatorShareBps}bps) for ${dispute.escrow.agreement.title}`,
      isDemo: dispute.escrow.isDemo,
      entries,
    });

    const parentStatus = split.creatorNetMinor > 0n ? "RELEASED" : "REFUNDED";
    await tx.partnershipEscrow.update({
      where: { id: dispute.escrowId },
      data: {
        status: parentStatus,
        settlementLedgerTransactionId: ledgerTx.id,
        settledAt: now,
      },
    });
    // Mark any unsettled milestones terminal
    await tx.partnershipEscrowMilestone.updateMany({
      where: {
        escrowId: dispute.escrowId,
        status: { in: ["PENDING", "DELIVERABLE_SUBMITTED"] },
      },
      data: { status: parentStatus, settledAt: now },
    });

    const updated = await tx.dealEscrowDispute.update({
      where: { id: dispute.id },
      data: {
        status: "RESOLVED",
        secondAdminId: admin.id,
        secondAdminNote: parsed.note,
        resolvedAt: now,
        resolutionLedgerTx: ledgerTx.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "DEAL_ESCROW_DISPUTE_RESOLVED",
        targetId: dispute.id,
        details: jsonValue({
          escrowId: dispute.escrowId,
          firstAdminId: dispute.firstAdminId,
          secondAdminId: admin.id,
          resolutionMode: parsed.resolutionMode,
          creatorShareBps: split.creatorShareBps,
          creatorNetMinor: split.creatorNetMinor.toString(),
          platformFeeMinor: split.platformFeeMinor.toString(),
          brandRefundMinor: split.brandRefundMinor.toString(),
          ledgerTransactionId: ledgerTx.id,
          zeroRuMinted: true,
        }),
      },
    });

    return { stage: "RESOLVED" as const, dispute: updated, split, ledgerTxId: ledgerTx.id };
  });

  return {
    stage: result.stage,
    id: result.dispute.id,
    status: result.dispute.status,
    resolutionMode: result.dispute.resolutionMode,
    creatorShareBps: result.dispute.creatorShareBps,
    creatorNetMinor: result.split.creatorNetMinor.toString(),
    platformFeeMinor: result.split.platformFeeMinor.toString(),
    brandRefundMinor: result.split.brandRefundMinor.toString(),
    ledgerTransactionId: "ledgerTxId" in result ? result.ledgerTxId : null,
  };
}

// ============================================================================
// 7. Unified Annual Accounting & Tax Summary Center (25th Verifiable Schema)
// ============================================================================

function parseFiscalYear(raw?: string | number | null): number {
  const current = new Date().getUTCFullYear();
  if (raw === undefined || raw === null || raw === "") return current;
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  if (!Number.isInteger(n) || n < 2024 || n > current + 1) return current;
  return n;
}

export async function getAnnualTaxSummary(user: User, rawYear?: string | number | null) {
  const taxYear = parseFiscalYear(rawYear);
  const start = new Date(Date.UTC(taxYear, 0, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(taxYear + 1, 0, 1, 0, 0, 0, 0));

  const [userEntries, payouts] = await Promise.all([
    db.ledgerEntry.findMany({
      where: {
        accountId: { in: [`user:${user.id}`, `advertiser:${user.id}`] },
        createdAt: { gte: start, lt: end },
      },
      include: {
        transaction: { select: { id: true, kind: true, description: true, createdAt: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
    }),
    db.payoutRequest.findMany({
      where: { userId: user.id, state: "SETTLED", settledAt: { gte: start, lt: end } },
      select: { amountMinor: true },
    }),
  ]);

  const buckets: Record<string, { amountMinor: bigint; count: number }> = {
    VALIDATED_ACTIVITIES: { amountMinor: 0n, count: 0 },
    STOREFRONT: { amountMinor: 0n, count: 0 },
    DIRECT_SUPPORT: { amountMinor: 0n, count: 0 },
    CREATOR_CLUB: { amountMinor: 0n, count: 0 },
    DEAL_ESCROW: { amountMinor: 0n, count: 0 },
    UGC_LICENSE: { amountMinor: 0n, count: 0 },
    OTHER_CREDITS: { amountMinor: 0n, count: 0 },
  };

  let totalGrossCreditsMinor = 0n;
  let totalCommerceSpendMinor = 0n;

  for (const e of userEntries) {
    if (e.amountMinor > 0n) {
      totalGrossCreditsMinor += e.amountMinor;
      const kind = e.transaction.kind;
      if (kind === "DISTRIBUTION_PAYOUT" || kind === "ACTIVITY_VALIDATION") {
        buckets.VALIDATED_ACTIVITIES!.amountMinor += e.amountMinor;
        buckets.VALIDATED_ACTIVITIES!.count += 1;
      } else if (kind === "CREATOR_STORE_SALE") {
        buckets.STOREFRONT!.amountMinor += e.amountMinor;
        buckets.STOREFRONT!.count += 1;
      } else if (kind === "CREATOR_SUPPORT_TIP") {
        buckets.DIRECT_SUPPORT!.amountMinor += e.amountMinor;
        buckets.DIRECT_SUPPORT!.count += 1;
      } else if (kind === "CREATOR_MEMBERSHIP_FEE") {
        buckets.CREATOR_CLUB!.amountMinor += e.amountMinor;
        buckets.CREATOR_CLUB!.count += 1;
      } else if (kind === "DEAL_ESCROW_FEE") {
        buckets.DEAL_ESCROW!.amountMinor += e.amountMinor;
        buckets.DEAL_ESCROW!.count += 1;
      } else if (kind === "UGC_USAGE_LICENSE_FEE") {
        buckets.UGC_LICENSE!.amountMinor += e.amountMinor;
        buckets.UGC_LICENSE!.count += 1;
      } else {
        buckets.OTHER_CREDITS!.amountMinor += e.amountMinor;
        buckets.OTHER_CREDITS!.count += 1;
      }
    } else if (e.amountMinor < 0n && e.transaction.kind !== "PAYOUT_SETTLEMENT") {
      totalCommerceSpendMinor += -e.amountMinor;
    }
  }

  const settledPayoutsMinor = payouts.reduce((acc, p) => acc + p.amountMinor, 0n);
  const categories = Object.entries(buckets).map(([code, data]) => ({
    code,
    entriesCount: data.count,
    amountMinor: data.amountMinor.toString(),
  }));

  return {
    taxYear,
    currency: "EUR" as const,
    environment:
      isDevelopment() || user.isDemo ? ("DEVELOPMENT_SIMULATED" as const) : ("PRODUCTION" as const),
    holderHandle: user.handle ?? user.id,
    totalGrossCreditsMinor: totalGrossCreditsMinor.toString(),
    settledPayoutsMinor: settledPayoutsMinor.toString(),
    settledPayoutsCount: payouts.length,
    totalCommerceSpendMinor: totalCommerceSpendMinor.toString(),
    ledgerEntriesCount: userEntries.length,
    nonTaxAdviceDisclaimer: true as const,
    categories,
    recentEntries: userEntries.slice(0, 40).map((e) => ({
      transactionId: e.transaction.id,
      kind: e.transaction.kind,
      amountMinor: e.amountMinor.toString(),
      description: e.transaction.description,
      createdAt: e.transaction.createdAt.toISOString(),
    })),
  };
}

export async function exportAnnualTaxSummaryJson(user: User, rawYear?: string | number | null) {
  const summary = await getAnnualTaxSummary(user, rawYear);
  const payload = {
    schema: "ruvora.annual_tax_summary.v1" as const,
    environment: summary.environment,
    taxYear: summary.taxYear,
    currency: "EUR" as const,
    holderHandle: summary.holderHandle,
    accountPseudonymSha256: sha256Hex(`ruvora:holder:${user.id}`),
    totalGrossCreditsMinor: summary.totalGrossCreditsMinor,
    settledPayoutsMinor: summary.settledPayoutsMinor,
    settledPayoutsCount: summary.settledPayoutsCount,
    totalCommerceSpendMinor: summary.totalCommerceSpendMinor,
    ledgerEntriesCount: summary.ledgerEntriesCount,
    categories: summary.categories,
    nonTaxAdviceDisclaimer: true as const,
    disclaimerText:
      "Informational accounting summary compiled from Ruvora's immutable zero-sum EUR subledger. Not formal legal or tax advice.",
    generatedAt: new Date().toISOString(),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(user.id, "ANNUAL_TAX_JSON", canonicalPayloadSha256);

  return {
    filename: `ruvora-annual-tax-summary-${summary.taxYear}.json`,
    canonicalPayloadSha256,
    watermarkCode: wm.code,
    body: JSON.stringify(
      {
        schema: "ruvora.annual_tax_summary.v1",
        payload,
        canonicalPayloadSha256,
        signature,
        forensicWatermarkCode: wm.code,
      },
      null,
      2,
    ),
  };
}

export async function generateAnnualTaxSummaryPdf(user: User, rawYear?: string | number | null) {
  const summary = await getAnnualTaxSummary(user, rawYear);
  const lines: PdfLine[] = [
    { text: `ANNUAL ACCOUNTING & TAX SUMMARY — ${summary.taxYear}`, size: 13, bold: true },
    {
      text:
        summary.environment === "DEVELOPMENT_SIMULATED"
          ? "DEVELOPMENT / SIMULATED ACCOUNTING STATEMENT - NOT A LIVE TAX CERTIFICATE"
          : "INFORMATIONAL SUBLEDGER ACCOUNTING SUMMARY - NOT FORMAL TAX ADVICE",
      size: 9,
      bold: true,
      gapBefore: 4,
    },
    { text: `Account Holder: ${user.displayName} (@${summary.holderHandle})`, gapBefore: 12 },
    { text: `Fiscal Year: ${summary.taxYear}-01-01 to ${summary.taxYear}-12-31 (UTC)` },
    {
      text: `Total EUR Ledger Credits: ${formatEurMinor(BigInt(summary.totalGrossCreditsMinor))}`,
      bold: true,
      gapBefore: 10,
    },
    {
      text: `Settled EUR Payouts (${summary.settledPayoutsCount}): ${formatEurMinor(BigInt(summary.settledPayoutsMinor))}`,
    },
    {
      text: `Commerce / SaaS Debits: ${formatEurMinor(BigInt(summary.totalCommerceSpendMinor))}`,
    },
    { text: "Breakdown by Revenue Category:", bold: true, gapBefore: 12 },
    ...summary.categories.map((c) => ({
      text: `- ${c.code}: ${formatEurMinor(BigInt(c.amountMinor))} (${c.entriesCount} entries)`,
    })),
    {
      text: "Disclaimer: Informational accounting extract from Ruvora's immutable zero-sum EUR subledger. Consult a certified accountant for official tax declarations.",
      size: 8,
      gapBefore: 16,
    },
  ];

  const buffer = buildPdfDocument(`Ruvora Annual Tax Summary ${summary.taxYear}`, lines);
  const sha256 = sha256Hex(buffer);
  const wm = await stampForensicWatermark(user.id, "ANNUAL_TAX_PDF", sha256);

  return {
    buffer,
    sha256,
    watermarkCode: wm.code,
    filename: `ruvora-annual-tax-summary-${summary.taxYear}.pdf`,
  };
}

export async function generateAnnualTaxSummaryZip(user: User, rawYear?: string | number | null) {
  const [summary, jsonArtifact, pdfArtifact] = await Promise.all([
    getAnnualTaxSummary(user, rawYear),
    exportAnnualTaxSummaryJson(user, rawYear),
    generateAnnualTaxSummaryPdf(user, rawYear),
  ]);

  const csvText = buildCsv(
    ["category_code", "entries_count", "amount_minor_eur"],
    summary.categories.map((c) => [c.code, String(c.entriesCount), c.amountMinor]),
  );

  const manifestText = [
    `RUVORA ANNUAL ACCOUNTING PACK (${summary.taxYear})`,
    `Environment: ${summary.environment}`,
    `Holder: @${summary.holderHandle}`,
    `Signed JSON SHA-256: ${jsonArtifact.canonicalPayloadSha256}`,
    `PDF Statement SHA-256: ${pdfArtifact.sha256}`,
    `Disclaimer: Informational accounting pack — not formal tax advice.`,
  ].join("\n");

  const zipBytes = buildZipArchive([
    { name: jsonArtifact.filename, data: Buffer.from(jsonArtifact.body, "utf8") },
    { name: pdfArtifact.filename, data: pdfArtifact.buffer },
    { name: `ruvora-annual-categories-${summary.taxYear}.csv`, data: Buffer.from(csvText, "utf8") },
    { name: "MANIFEST.txt", data: Buffer.from(manifestText, "utf8") },
  ]);

  const buffer = Buffer.from(zipBytes);
  const sha256 = sha256Hex(buffer);
  const wm = await stampForensicWatermark(user.id, "ANNUAL_TAX_ZIP", sha256);

  return {
    buffer,
    sha256,
    watermarkCode: wm.code,
    filename: `ruvora-annual-accounting-pack-${summary.taxYear}.zip`,
  };
}

// ============================================================================
// 8. Confidential Expirable Media Kit Links + Optional 6-Digit PIN
// ============================================================================

function hashPinSalted(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const digest = sha256Hex(`${salt}:${pin}`);
  return `${salt}:${digest}`;
}

function verifyPinSalted(pin: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const computed = sha256Hex(`${salt}:${pin}`);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function listMediaKitAccessLinks(user: User) {
  requireRole(user, "CREATOR");
  const rows = await db.mediaKitAccessLink.findMany({
    where: { creatorId: user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const now = new Date();
  return {
    maxActiveLinks: MAX_ACTIVE_MEDIA_KIT_LINKS,
    links: rows.map((r) => ({
      id: r.id,
      label: r.label,
      hasPin: Boolean(r.pinHash),
      showDetailedRates: r.showDetailedRates,
      viewCount: r.viewCount,
      lastViewedAt: r.lastViewedAt?.toISOString() ?? null,
      expiresAt: r.expiresAt.toISOString(),
      revokedAt: r.revokedAt?.toISOString() ?? null,
      active: !r.revokedAt && r.expiresAt > now,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function createMediaKitAccessLink(user: User, input: unknown) {
  requireRole(user, "CREATOR");
  await limitRate("mediakit-link-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "MEDIA_KIT_LINK_CREATE");
  const parsed = createMediaKitLinkSchema.parse(input);
  assert(
    Boolean(user.handle),
    "PROFILE_NOT_PUBLISHED",
    "Publish your Ruvora Link handle before creating confidential Media Kit links.",
    400,
  );

  const rawToken = randomBytes(24).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const pinHash = parsed.pin ? hashPinSalted(parsed.pin) : null;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + parsed.durationDays * 24 * 60 * 60_000);

  const created = await atomic(async (tx) => {
    const activeCount = await tx.mediaKitAccessLink.count({
      where: { creatorId: user.id, revokedAt: null, expiresAt: { gt: now } },
    });
    assert(
      activeCount < MAX_ACTIVE_MEDIA_KIT_LINKS,
      "MEDIA_KIT_LINK_LIMIT_REACHED",
      `Maximum of ${MAX_ACTIVE_MEDIA_KIT_LINKS} active confidential Media Kit links reached.`,
      400,
    );
    const row = await tx.mediaKitAccessLink.create({
      data: {
        creatorId: user.id,
        label: parsed.label,
        tokenHash,
        pinHash,
        showDetailedRates: parsed.showDetailedRates,
        expiresAt,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEDIA_KIT_ACCESS_LINK_CREATED",
        targetId: row.id,
        details: jsonValue({
          label: row.label,
          hasPin: Boolean(pinHash),
          durationDays: parsed.durationDays,
        }),
      },
    });
    return row;
  });

  const sharePath = `/media-kit/${encodeURIComponent(user.handle!)}?access=${rawToken}`;
  return {
    id: created.id,
    label: created.label,
    hasPin: Boolean(created.pinHash),
    showDetailedRates: created.showDetailedRates,
    expiresAt: created.expiresAt.toISOString(),
    sharePath,
    shareUrl: `${appOrigin()}${sharePath}`,
    accessToken: rawToken,
  };
}

export async function revokeMediaKitAccessLink(user: User, linkId: string) {
  requireRole(user, "CREATOR");
  await limitRate("mediakit-link-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "MEDIA_KIT_LINK_REVOKE");
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const existing = await tx.mediaKitAccessLink.findFirst({
      where: { id: linkId, creatorId: user.id },
    });
    assert(existing, "NOT_FOUND", "Media Kit access link not found.", 404);
    const row = await tx.mediaKitAccessLink.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEDIA_KIT_ACCESS_LINK_REVOKED",
        targetId: row.id,
        details: jsonValue({ label: row.label }),
      },
    });
    return row;
  });

  return { revoked: true, id: updated.id };
}

export async function inspectPublicMediaKitAccess(handle: string, rawToken: string) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  if (!rawToken || rawToken.length < 16 || rawToken.length > 128) {
    return {
      valid: false,
      requiresPin: false,
      unlocked: false,
      showDetailedRates: false,
      label: "",
    };
  }
  const tokenHash = sha256Hex(rawToken.trim());
  const now = new Date();
  const link = await db.mediaKitAccessLink.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
      creator: { handle: { equals: cleanHandle, mode: "insensitive" }, suspended: false },
    },
  });
  if (!link) {
    return {
      valid: false,
      requiresPin: false,
      unlocked: false,
      showDetailedRates: false,
      label: "",
    };
  }
  if (link.pinHash) {
    return {
      valid: true,
      requiresPin: true,
      unlocked: false,
      showDetailedRates: false,
      label: link.label,
    };
  }
  // Zero-IP increment
  await db.mediaKitAccessLink.update({
    where: { id: link.id },
    data: { viewCount: { increment: 1 }, lastViewedAt: now },
  });
  return {
    valid: true,
    requiresPin: false,
    unlocked: true,
    showDetailedRates: link.showDetailedRates,
    label: link.label,
  };
}

export async function unlockPublicMediaKitAccess(handle: string, input: unknown, ip: string) {
  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  await limitRate("mediakit-pin-unlock", `${ip}:${cleanHandle}`, 10, 600);
  const parsed = unlockMediaKitLinkSchema.parse(input);
  const tokenHash = sha256Hex(parsed.token);
  const now = new Date();

  const link = await db.mediaKitAccessLink.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
      creator: { handle: { equals: cleanHandle, mode: "insensitive" }, suspended: false },
    },
    include: {
      creator: { select: { serviceOffers: true } },
    },
  });
  assert(
    link,
    "INVALID_OR_EXPIRED_TOKEN",
    "Confidential Media Kit link is invalid or expired.",
    404,
  );
  if (link.pinHash) {
    assert(
      verifyPinSalted(parsed.pin, link.pinHash),
      "MEDIA_KIT_PIN_INVALID",
      "Invalid 6-digit PIN for this confidential Media Kit link.",
      403,
    );
  }

  await db.mediaKitAccessLink.update({
    where: { id: link.id },
    data: { viewCount: { increment: 1 }, lastViewedAt: now },
  });

  return {
    unlocked: true,
    label: link.label,
    showDetailedRates: link.showDetailedRates,
    serviceOffers: link.showDetailedRates ? link.creator.serviceOffers : null,
  };
}

// ============================================================================
// 9. Anti-Hijack Email Change (Password + MFA + Dual Tokens + Cooldown)
// ============================================================================

export async function getPendingEmailChange(user: User) {
  const now = new Date();
  const pending = await db.pendingEmailChange.findFirst({
    where: { userId: user.id, status: "PENDING", expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  return {
    pending: pending
      ? {
          id: pending.id,
          newEmail: pending.newEmail,
          expiresAt: pending.expiresAt.toISOString(),
          createdAt: pending.createdAt.toISOString(),
        }
      : null,
  };
}

export async function requestAntiHijackEmailChange(
  user: User,
  sessionToken: string | undefined,
  input: unknown,
) {
  await limitRate("email-change-req", user.id, 5, 3600);
  await assertUserNotTravelLocked(user.id, "EMAIL_CHANGE_REQUEST");
  const parsed = requestEmailChangeSchema.parse(input);
  const normalizedNewEmail = parsed.newEmail.toLowerCase();

  assert(
    normalizedNewEmail !== user.email.toLowerCase(),
    "EMAIL_CHANGE_SAME_EMAIL",
    "New email must differ from your current account email.",
    400,
  );
  assert(
    await verifyPassword(parsed.currentPassword, user.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );
  if (user.mfaEnabledAt) {
    await requireFreshMfa(user, sessionToken);
  }

  const taken = await db.user.findUnique({
    where: { email: normalizedNewEmail },
    select: { id: true },
  });
  assert(!taken, "EMAIL_EXISTS", "This email address is already registered.", 409);

  const rawConfirmToken = randomBytes(24).toString("hex");
  const rawCancelToken = randomBytes(24).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60_000); // 60 min

  const created = await atomic(async (tx) => {
    await tx.pendingEmailChange.updateMany({
      where: { userId: user.id, status: "PENDING" },
      data: { status: "CANCELED", canceledAt: now },
    });

    const row = await tx.pendingEmailChange.create({
      data: {
        userId: user.id,
        oldEmail: user.email,
        newEmail: normalizedNewEmail,
        confirmTokenHash: sha256Hex(rawConfirmToken),
        cancelTokenHash: sha256Hex(rawCancelToken),
        status: "PENDING",
        expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "EMAIL_CHANGE_REQUESTED",
        targetId: user.id,
        details: jsonValue({
          pendingId: row.id,
          expiresAt: expiresAt.toISOString(),
        }),
      },
    });

    const origin = appOrigin();
    await queueSecurityMail(
      tx,
      {
        id: user.id,
        email: normalizedNewEmail,
        locale: user.locale,
        antiPhishingCiphertext: user.antiPhishingCiphertext,
      },
      "EMAIL_CHANGE_CONFIRM",
      {
        newEmail: normalizedNewEmail,
        url: `${origin}/auth/email-change?token=${rawConfirmToken}`,
      },
    );
    await queueSecurityMail(tx, user, "EMAIL_CHANGE_ALERT", {
      newEmail: normalizedNewEmail,
      cancelUrl: `${origin}/auth/email-change?cancel=${rawCancelToken}`,
    });

    return row;
  });

  return {
    id: created.id,
    newEmail: created.newEmail,
    expiresAt: created.expiresAt.toISOString(),
    // Tokens returned ONLY in development mode for automated testing; never in prod!
    ...(isDevelopment()
      ? { devConfirmToken: rawConfirmToken, devCancelToken: rawCancelToken }
      : {}),
  };
}

export async function cancelMyPendingEmailChange(user: User) {
  const now = new Date();
  const res = await db.pendingEmailChange.updateMany({
    where: { userId: user.id, status: "PENDING" },
    data: { status: "CANCELED", canceledAt: now },
  });
  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "EMAIL_CHANGE_CANCELED",
      targetId: user.id,
      details: jsonValue({ canceledCount: res.count }),
    },
  });
  return { canceled: true, count: res.count };
}

export async function cancelEmailChangeByToken(rawCancelToken: string) {
  assert(
    rawCancelToken && rawCancelToken.length >= 16 && rawCancelToken.length <= 128,
    "INVALID_OR_EXPIRED_TOKEN",
    "Invalid cancellation token.",
    400,
  );
  const hash = sha256Hex(rawCancelToken);
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const row = await tx.pendingEmailChange.findUnique({ where: { cancelTokenHash: hash } });
    assert(
      row && row.status === "PENDING",
      "INVALID_OR_EXPIRED_TOKEN",
      "This email change request is already closed or invalid.",
      404,
    );
    const saved = await tx.pendingEmailChange.update({
      where: { id: row.id },
      data: { status: "CANCELED", canceledAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId: row.userId,
        action: "EMAIL_CHANGE_CANCELED_BY_OLD_EMAIL",
        targetId: row.userId,
        details: jsonValue({ pendingId: row.id }),
      },
    });
    return saved;
  });

  return { canceled: true, id: updated.id };
}

export async function confirmAntiHijackEmailChange(
  rawConfirmToken: string,
  currentSessionToken?: string,
) {
  assert(
    rawConfirmToken && rawConfirmToken.length >= 16 && rawConfirmToken.length <= 128,
    "INVALID_OR_EXPIRED_TOKEN",
    "Invalid confirmation token.",
    400,
  );
  const hash = sha256Hex(rawConfirmToken);
  const now = new Date();

  const res = await atomic(async (tx) => {
    const pending = await tx.pendingEmailChange.findUnique({ where: { confirmTokenHash: hash } });
    assert(
      pending && pending.status === "PENDING" && pending.expiresAt > now,
      "INVALID_OR_EXPIRED_TOKEN",
      "Email confirmation link is invalid, canceled, or expired.",
      404,
    );
    const collision = await tx.user.findUnique({
      where: { email: pending.newEmail },
      select: { id: true },
    });
    assert(!collision, "EMAIL_EXISTS", "This email address is already registered.", 409);

    await tx.user.update({
      where: { id: pending.userId },
      data: {
        email: pending.newEmail,
        emailVerifiedAt: now,
      },
    });

    await tx.pendingEmailChange.update({
      where: { id: pending.id },
      data: { status: "CONFIRMED", confirmedAt: now },
    });

    // Revoke all other sessions
    const keepHash = currentSessionToken ? tokenDigest(currentSessionToken) : null;
    await tx.session.deleteMany({
      where: {
        userId: pending.userId,
        ...(keepHash ? { tokenHash: { not: keepHash } } : {}),
      },
    });

    // Emits EMAIL_CHANGED which is registered in CREDENTIAL_CHANGE_AUDIT_ACTIONS -> 60-min Anti-ATO payout cooldown!
    await tx.auditLog.create({
      data: {
        actorId: pending.userId,
        action: "EMAIL_CHANGED",
        targetId: pending.userId,
        details: jsonValue({
          pendingId: pending.id,
          otherSessionsRevoked: true,
          payoutCooldownArmed: true,
        }),
      },
    });

    return { userId: pending.userId, newEmail: pending.newEmail };
  });

  return { confirmed: true, newEmail: res.newEmail, payoutCooldownArmed: true };
}

// ============================================================================
// 10. Scoped Workspace Read-Only REST API Keys (Bearer-Only, CIDR, Scopes)
// ============================================================================

export async function listWorkspaceApiKeys(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const rows = await db.workspaceApiKey.findMany({
    where: { workspaceOwnerId: ws.ownerId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const now = new Date();
  return {
    ownerId: ws.ownerId,
    maxActiveKeys: MAX_ACTIVE_WORKSPACE_API_KEYS,
    keys: rows.map((k) => ({
      id: k.id,
      label: k.label,
      keyPrefix: k.keyPrefix,
      scopes: Array.isArray(k.scopesJson) ? (k.scopesJson as WorkspaceApiKeyScope[]) : [],
      allowedCidrs: k.allowedCidrs,
      expiresAt: k.expiresAt?.toISOString() ?? null,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      useCount: k.useCount,
      revokedAt: k.revokedAt?.toISOString() ?? null,
      active: !k.revokedAt && (!k.expiresAt || k.expiresAt > now),
      createdAt: k.createdAt.toISOString(),
    })),
  };
}

export async function createWorkspaceApiKey(
  user: User,
  workspaceId: string | undefined,
  input: unknown,
) {
  await limitRate("ws-apikey-mut", user.id, 15, 600);
  await assertUserNotTravelLocked(user.id, "WORKSPACE_API_KEY_CREATE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const parsed = createWorkspaceApiKeySchema.parse(input);

  // Validate CIDRs if provided
  const cleanedCidrs: string[] = [];
  if (parsed.allowedCidrs.trim()) {
    for (const part of parsed.allowedCidrs.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const valid = parseCidr(trimmed);
      assert(valid, "INVALID_CIDR_LIST", `Invalid IP or CIDR entry: ${trimmed}`, 400);
      cleanedCidrs.push(trimmed);
    }
  }

  const rawKey = `ruv_ak_${randomBytes(24).toString("hex")}`;
  const keyPrefix = rawKey.slice(0, 15);
  const keyHash = sha256Hex(rawKey);
  const now = new Date();
  const expiresAt = parsed.expiresInDays
    ? new Date(now.getTime() + parsed.expiresInDays * 24 * 60 * 60_000)
    : null;
  const distinctScopes = Array.from(new Set(parsed.scopes));

  const created = await atomic(async (tx) => {
    const activeCount = await tx.workspaceApiKey.count({
      where: {
        workspaceOwnerId: ws.ownerId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    assert(
      activeCount < MAX_ACTIVE_WORKSPACE_API_KEYS,
      "API_KEY_LIMIT_REACHED",
      `Maximum of ${MAX_ACTIVE_WORKSPACE_API_KEYS} active workspace API keys reached.`,
      400,
    );

    const row = await tx.workspaceApiKey.create({
      data: {
        workspaceOwnerId: ws.ownerId,
        createdByUserId: user.id,
        label: parsed.label,
        keyPrefix,
        keyHash,
        scopesJson: jsonValue(distinctScopes),
        allowedCidrs: cleanedCidrs.join(","),
        expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WORKSPACE_API_KEY_CREATED",
        targetId: row.id,
        details: jsonValue({
          workspaceOwnerId: ws.ownerId,
          keyPrefix,
          scopes: distinctScopes,
          hasCidrList: cleanedCidrs.length > 0,
        }),
      },
    });

    return row;
  });

  return {
    id: created.id,
    label: created.label,
    keyPrefix: created.keyPrefix,
    secretKey: rawKey, // One-time reveal only!
    scopes: distinctScopes,
    allowedCidrs: created.allowedCidrs,
    expiresAt: created.expiresAt?.toISOString() ?? null,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function revokeWorkspaceApiKey(
  user: User,
  workspaceId: string | undefined,
  keyId: string,
) {
  await limitRate("ws-apikey-mut", user.id, 20, 600);
  await assertUserNotTravelLocked(user.id, "WORKSPACE_API_KEY_REVOKE");
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const now = new Date();

  const updated = await atomic(async (tx) => {
    const existing = await tx.workspaceApiKey.findFirst({
      where: { id: keyId, workspaceOwnerId: ws.ownerId },
    });
    assert(existing, "NOT_FOUND", "Workspace API key not found.", 404);
    const row = await tx.workspaceApiKey.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WORKSPACE_API_KEY_REVOKED",
        targetId: row.id,
        details: jsonValue({ keyPrefix: row.keyPrefix, workspaceOwnerId: ws.ownerId }),
      },
    });
    return row;
  });

  return { revoked: true, id: updated.id };
}

async function logApiKeyAnomaly(details: Record<string, unknown>, targetId = "workspace-api-key") {
  await db.auditLog.create({
    data: {
      actorId: null,
      action: "API_KEY_ANOMALY",
      targetId,
      details: jsonValue(details),
    },
  });
}

export async function resolveWorkspaceApiKeyData(input: {
  authHeader: string | null;
  queryHasKey: boolean;
  resource: "campaigns" | "analytics" | "webhooks" | "escrows";
  ip: string;
}) {
  await limitRate("ws-apikey-read", input.ip, 120, 600);

  // Strict Zero-Trust Rule: API keys in URL query parameters are FORBIDDEN
  if (input.queryHasKey) {
    await logApiKeyAnomaly({ reason: "QUERY_PARAM_FORBIDDEN", resource: input.resource });
    throw new AppError(
      "API_KEY_QUERY_FORBIDDEN",
      "Passing API keys in URL query parameters is forbidden. Use Authorization: Bearer <key>.",
      400,
    );
  }

  const bearerMatch = input.authHeader?.match(/^Bearer\s+(ruv_ak_[a-f0-9]{48})$/i);
  if (!bearerMatch) {
    await logApiKeyAnomaly({ reason: "INVALID_OR_MISSING_BEARER", resource: input.resource });
    throw new AppError(
      "API_KEY_INVALID",
      "Missing or invalid Authorization: Bearer workspace API key.",
      401,
    );
  }

  const rawKey = bearerMatch[1]!;
  const keyHash = sha256Hex(rawKey);
  const now = new Date();
  const keyRow = await db.workspaceApiKey.findUnique({ where: { keyHash } });

  if (!keyRow || keyRow.revokedAt || (keyRow.expiresAt && keyRow.expiresAt <= now)) {
    await logApiKeyAnomaly(
      {
        reason: "UNKNOWN_OR_REVOKED_KEY",
        keyPrefix: rawKey.slice(0, 15),
        resource: input.resource,
      },
      keyRow?.id ?? "workspace-api-key",
    );
    throw new AppError("API_KEY_INVALID", "Invalid, expired, or revoked workspace API key.", 401);
  }

  if (keyRow.allowedCidrs.trim().length > 0) {
    const cidrs = keyRow.allowedCidrs
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ipMatchesAnyCidr(input.ip, cidrs)) {
      await logApiKeyAnomaly(
        { reason: "CIDR_FORBIDDEN", keyPrefix: keyRow.keyPrefix, resource: input.resource },
        keyRow.id,
      );
      throw new AppError(
        "API_KEY_CIDR_FORBIDDEN",
        "Request IP is outside the configured CIDR allowlist for this API key.",
        403,
      );
    }
  }

  const scopes = Array.isArray(keyRow.scopesJson) ? (keyRow.scopesJson as string[]) : [];
  const requiredScope: WorkspaceApiKeyScope = `${input.resource}:read`;
  if (!scopes.includes(requiredScope)) {
    await logApiKeyAnomaly(
      {
        reason: "SCOPE_FORBIDDEN",
        keyPrefix: keyRow.keyPrefix,
        requiredScope,
        grantedScopes: scopes,
      },
      keyRow.id,
    );
    throw new AppError(
      "API_KEY_SCOPE_FORBIDDEN",
      `Workspace API key lacks required scope: ${requiredScope}`,
      403,
    );
  }

  await db.workspaceApiKey.update({
    where: { id: keyRow.id },
    data: { lastUsedAt: now, useCount: { increment: 1 } },
  });

  const ownerId = keyRow.workspaceOwnerId;

  if (input.resource === "campaigns") {
    const campaigns = await db.campaign.findMany({
      where: { advertiserId: ownerId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        name: true,
        state: true,
        budgetMinor: true,
        unitCostMinor: true,
        createdAt: true,
      },
    });
    return {
      schema: "ruvora.workspace_api.v1",
      resource: "campaigns",
      keyPrefix: keyRow.keyPrefix,
      items: campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        state: c.state,
        budgetMinor: c.budgetMinor.toString(),
        unitCostMinor: c.unitCostMinor.toString(),
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  if (input.resource === "analytics") {
    const [campaignCount, validatedCount, spendAgg] = await Promise.all([
      db.campaign.count({ where: { advertiserId: ownerId } }),
      db.activity.count({
        where: { campaign: { advertiserId: ownerId }, state: "VALIDATED" },
      }),
      db.activity.aggregate({
        where: { campaign: { advertiserId: ownerId }, state: "VALIDATED" },
        _sum: { billableMinor: true },
      }),
    ]);
    return {
      schema: "ruvora.workspace_api.v1",
      resource: "analytics",
      keyPrefix: keyRow.keyPrefix,
      summary: {
        campaignsCount: campaignCount,
        validatedActivitiesCount: validatedCount,
        validatedSpendMinor: (spendAgg._sum.billableMinor ?? 0n).toString(),
      },
    };
  }

  if (input.resource === "webhooks") {
    const integration = await db.advertiserIntegration.findUnique({
      where: { advertiserId: ownerId },
      select: { id: true, keyPrefix: true, lastRotatedAt: true, updatedAt: true },
    });
    return {
      schema: "ruvora.workspace_api.v1",
      resource: "webhooks",
      keyPrefix: keyRow.keyPrefix,
      integration: integration
        ? {
            id: integration.id,
            keyPrefix: integration.keyPrefix,
            lastRotatedAt: integration.lastRotatedAt.toISOString(),
            updatedAt: integration.updatedAt.toISOString(),
          }
        : null,
    };
  }

  const escrows = await db.partnershipEscrow.findMany({
    where: { brandOwnerId: ownerId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      agreementId: true,
      status: true,
      grossMinor: true,
      platformFeeMinor: true,
      creatorNetMinor: true,
      createdAt: true,
    },
  });
  return {
    schema: "ruvora.workspace_api.v1",
    resource: "escrows",
    keyPrefix: keyRow.keyPrefix,
    items: escrows.map((e) => ({
      id: e.id,
      agreementId: e.agreementId,
      status: e.status,
      grossMinor: e.grossMinor.toString(),
      platformFeeMinor: e.platformFeeMinor.toString(),
      creatorNetMinor: e.creatorNetMinor.toString(),
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
