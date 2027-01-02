import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { atomic, db, jsonValue, type Tx } from "./db";
import { assert } from "./errors";
import { limitRate, requireRole, tokenDigest } from "./auth";
import { appOrigin, isDevelopment } from "./environment";
import { balance } from "./ledger";
import { notifyUser } from "./notifications";
import { verifyPassword } from "./security/password";
import { requireFreshMfa } from "./security/mfa";
import { queueSecurityMail } from "./security/email";
import { signCanonicalPayload } from "./security/ed25519";
import { canonicalizeJson } from "../lib/pass18";
import {
  adminUnlockPanicSchema,
  CIRCUIT_BREAKER_BLOCKED_ACTION,
  CIRCUIT_BREAKER_RESET_ACTION,
  CIRCUIT_BREAKER_TRIPPED_ACTION,
  circuitBreakerToggleSchema,
  deriveCircuitBreakerState,
  panicLockRequestSchema,
  sanitizeCspViolationReport,
  summarizeThreatRadar,
  type BundledLedgerReceiptItem,
  type CanonicalBalanceAttestationPayload,
  type CanonicalGovernanceChangelogPayload,
  type CanonicalReceiptsBundlePayload,
  type PublicGovernanceRuleEntry,
  type SignedBalanceAttestationEnvelope,
  type SignedGovernanceChangelogEnvelope,
  type SignedReceiptsBundleEnvelope,
  type ThreatRadarWindow,
  type WithdrawalsCircuitBreakerState,
} from "../lib/pass21";

const sha256Hex = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

// ============================================================================
// #1 Emergency 1-Click Account Panic Lock & Controlled Admin Unlock
// ============================================================================

export async function triggerAccountPanicLock(
  user: User,
  token: string | undefined,
  input: unknown,
) {
  const value = panicLockRequestSchema.parse(input);
  await limitRate("panic-lock", user.id, 5, 900);

  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert(
    await verifyPassword(value.password, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Password verification failed.",
    401,
  );

  return atomic(async (tx) => {
    assert(token && token.length <= 128, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const session = await tx.session.findUnique({
      where: { tokenHash: tokenDigest(token) },
      include: { user: true },
    });
    assert(
      session &&
        session.userId === user.id &&
        session.expiresAt > new Date() &&
        !session.user.suspended &&
        session.user.passwordHash === loaded.passwordHash &&
        (isDevelopment() || !session.user.isDemo),
      "UNAUTHENTICATED",
      "Sign in to continue.",
      401,
    );

    await tx.user.update({
      where: { id: user.id },
      data: { suspended: true, economicHold: true },
    });
    const revoked = await tx.session.deleteMany({ where: { userId: user.id } });
    await queueSecurityMail(tx, session.user, "ACCOUNT_PANIC_LOCKED", {
      url: `${appOrigin()}/status`,
      lockedAt: new Date().toISOString(),
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ACCOUNT_PANIC_LOCKED",
        targetId: user.id,
        details: jsonValue({
          selfInitiated: true,
          revokedSessions: revoked.count,
        }),
      },
    });
    return {
      locked: true,
      revokedSessions: revoked.count,
    };
  });
}

export async function adminClearPanicLock(
  admin: User,
  token: string | undefined,
  userId: string,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  const { reason } = adminUnlockPanicSchema.parse(input);
  const targetId = z.string().trim().min(4).max(80).parse(userId);
  assert(
    targetId !== admin.id,
    "SELF_MODERATION_FORBIDDEN",
    "Administrators cannot clear their own account lock.",
    403,
  );

  return atomic(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: targetId } });
    assert(target, "USER_NOT_FOUND", "User not found.", 404);
    assert(
      target.suspended || target.economicHold,
      "ACCOUNT_NOT_LOCKED",
      "This account is not currently locked.",
      409,
    );

    await tx.user.update({
      where: { id: target.id },
      data: { suspended: false, economicHold: false },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ACCOUNT_PANIC_UNLOCKED",
        targetId: target.id,
        details: jsonValue({ reason }),
      },
    });
    await notifyUser(tx, {
      userId: target.id,
      kind: "SECURITY",
      titleKey: "notifAccountPanicUnlocked",
      href: "/app/security",
    });
    return {
      unlocked: true,
      userId: target.id,
    };
  });
}

// ============================================================================
// #2 Global Withdrawals Circuit Breaker (Append-Only AuditLog State)
// ============================================================================

export async function getWithdrawalsCircuitBreakerState(
  tx?: Tx,
): Promise<WithdrawalsCircuitBreakerState> {
  const client = tx ?? db;
  const latest = await client.auditLog.findFirst({
    where: {
      action: { in: [CIRCUIT_BREAKER_TRIPPED_ACTION, CIRCUIT_BREAKER_RESET_ACTION] },
    },
    orderBy: { createdAt: "desc" },
    select: { action: true, createdAt: true, actorId: true, details: true },
  });
  return deriveCircuitBreakerState(latest);
}

export async function toggleWithdrawalsCircuitBreaker(
  admin: User,
  token: string | undefined,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  const value = circuitBreakerToggleSchema.parse(input);
  await limitRate("admin-circuit-breaker", admin.id, 15, 900);

  return atomic(async (tx) => {
    const action = value.active ? CIRCUIT_BREAKER_TRIPPED_ACTION : CIRCUIT_BREAKER_RESET_ACTION;
    const entry = await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action,
        targetId: "global:withdrawals",
        details: jsonValue({
          active: value.active,
          reason: value.reason,
        }),
      },
    });
    return deriveCircuitBreakerState(entry);
  });
}

// ============================================================================
// #3 Zero-PII CSP Violation Report Ingestion
// ============================================================================

export async function recordCspViolationReport(rawText: string, ip: string) {
  await limitRate("csp-report-ip", ip, 30, 60);
  const items = sanitizeCspViolationReport(rawText);
  if (!items.length) return { recorded: 0 };

  await db.auditLog.createMany({
    data: items.map((item) => ({
      action: "CSP_VIOLATION_REPORTED",
      targetId: item.effectiveDirective.slice(0, 80) || "csp",
      details: jsonValue({
        documentUri: item.documentUri,
        blockedUri: item.blockedUri,
        violatedDirective: item.violatedDirective,
        effectiveDirective: item.effectiveDirective,
        disposition: item.disposition,
        statusCode: item.statusCode,
      }),
    })),
  });
  return { recorded: items.length };
}

// ============================================================================
// #4 Admin Zero-Trust Threat Radar (24h / 7d) + Panic-Locked Accounts Queue
// ============================================================================

const THREAT_RADAR_ACTIONS = [
  "LOGIN_BRUTE_FORCE_BURST",
  "PAYOUT_COOLDOWN_BLOCKED",
  "SSRF_BLOCKED",
  "CSP_VIOLATION_REPORTED",
  "ACCOUNT_PANIC_LOCKED",
  CIRCUIT_BREAKER_BLOCKED_ACTION,
  "CANARY_HONEYTOKEN_TRIPPED",
  "ADMIN_IP_BLOCKED",
  "WITHDRAWAL_STRUCTURING_BLOCKED",
  "MEMBER_IP_BLOCKED",
  "CONCURRENT_IP_JUMP",
  "EXPORT_BURST_BLOCKED",
  "COMMERCE_VELOCITY_BLOCKED",
  "API_KEY_ANOMALY",
] as const;

export async function getAdminThreatRadar(admin: User, rawWindow?: string) {
  requireRole(admin, "ADMIN");
  const window: ThreatRadarWindow = rawWindow === "7d" ? "7d" : "24h";
  const since = new Date(Date.now() - (window === "7d" ? 7 : 1) * 24 * 60 * 60_000);

  const [grouped, circuitBreaker, lockedUsers, recentPanicAudits] = await Promise.all([
    db.auditLog.groupBy({
      by: ["action"],
      where: {
        action: { in: [...THREAT_RADAR_ACTIONS] },
        createdAt: { gte: since },
      },
      _count: { _all: true },
    }),
    getWithdrawalsCircuitBreakerState(),
    db.user.findMany({
      where: { suspended: true, economicHold: true },
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: { id: true, displayName: true, handle: true, updatedAt: true },
    }),
    db.auditLog.findMany({
      where: { action: "ACCOUNT_PANIC_LOCKED" },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { targetId: true, createdAt: true },
    }),
  ]);

  const byAction = new Map(grouped.map((g) => [g.action, g._count._all]));
  const summary = summarizeThreatRadar(
    window,
    {
      loginBurstCount: byAction.get("LOGIN_BRUTE_FORCE_BURST") ?? 0,
      payoutCooldownBlockedCount: byAction.get("PAYOUT_COOLDOWN_BLOCKED") ?? 0,
      ssrfBlockedCount: byAction.get("SSRF_BLOCKED") ?? 0,
      cspViolationCount: byAction.get("CSP_VIOLATION_REPORTED") ?? 0,
      panicLockCount: byAction.get("ACCOUNT_PANIC_LOCKED") ?? 0,
      circuitBreakerBlockedCount: byAction.get(CIRCUIT_BREAKER_BLOCKED_ACTION) ?? 0,
      canaryHoneypotTrips: byAction.get("CANARY_HONEYTOKEN_TRIPPED") ?? 0,
      adminIpBlocks: byAction.get("ADMIN_IP_BLOCKED") ?? 0,
      withdrawalStructuringBlocks: byAction.get("WITHDRAWAL_STRUCTURING_BLOCKED") ?? 0,
      memberIpBlocks: byAction.get("MEMBER_IP_BLOCKED") ?? 0,
      concurrentIpJumps: byAction.get("CONCURRENT_IP_JUMP") ?? 0,
      exportBurstBlocks: byAction.get("EXPORT_BURST_BLOCKED") ?? 0,
      commerceVelocityBlocks: byAction.get("COMMERCE_VELOCITY_BLOCKED") ?? 0,
      apiKeyAnomalies: byAction.get("API_KEY_ANOMALY") ?? 0,
    },
    circuitBreaker.active,
  );

  const panicTimestampByUser = new Map<string, string>();
  for (const row of recentPanicAudits) {
    if (!panicTimestampByUser.has(row.targetId)) {
      panicTimestampByUser.set(row.targetId, row.createdAt.toISOString());
    }
  }

  return {
    summary,
    circuitBreaker,
    panicLockedUsers: lockedUsers
      .filter((u) => panicTimestampByUser.has(u.id))
      .map((u) => ({
        id: u.id,
        displayName: u.displayName,
        handle: u.handle,
        lockedAt: panicTimestampByUser.get(u.id) ?? u.updatedAt.toISOString(),
      })),
  };
}

// ============================================================================
// #5 Personal Balance Attestation (SHA-256 + Ed25519, Zero PII)
// ============================================================================

export async function exportPersonalBalanceAttestation(actor: User): Promise<{
  envelope: SignedBalanceAttestationEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
}> {
  const accountId = `user:${actor.id}`;
  const [availableMinor, reservedAgg, settledAgg, ledgerEntriesCount] = await Promise.all([
    balance(db, accountId),
    db.payoutRequest.aggregate({
      where: { userId: actor.id, state: "REQUESTED" },
      _sum: { amountMinor: true },
    }),
    db.payoutRequest.aggregate({
      where: { userId: actor.id, state: "SETTLED" },
      _sum: { amountMinor: true },
      _count: { _all: true },
    }),
    db.ledgerEntry.count({ where: { accountId } }),
  ]);

  const reservedMinor = reservedAgg._sum.amountMinor ?? 0n;
  const settledPayoutsTotalMinor = settledAgg._sum.amountMinor ?? 0n;
  const settledPayoutsCount = settledAgg._count._all;
  const simulated = isDevelopment() || actor.isDemo;

  const payload: CanonicalBalanceAttestationPayload = {
    schema: "ruvora.balance_attestation.v1",
    environment: simulated ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    currency: "EUR",
    holderHandle: actor.handle ?? null,
    accountPseudonymSha256: sha256Hex(`ruvora:holder:${actor.id}`),
    availableMinor: availableMinor.toString(),
    reservedMinor: reservedMinor.toString(),
    settledPayoutsCount,
    settledPayoutsTotalMinor: settledPayoutsTotalMinor.toString(),
    ledgerEntriesCount,
    disclaimer: simulated
      ? "SIMULATED / DEVELOPMENT BALANCE ATTESTATION — Does not represent live bank custody or guaranteed future earnings."
      : "Cryptographically signed personal ledger balance attestation. Zero private email or internal user ID exposed.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope: SignedBalanceAttestationEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/economy#sha256-verifier",
  };
  const body = JSON.stringify(envelope, null, 2);
  const dateTag = payload.issuedAt.slice(0, 10);

  return {
    envelope,
    body,
    filename: `ruvora-balance-attestation-${dateTag}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
  };
}

// ============================================================================
// #6 Batch Ledger Receipts Bundle (up to 100 zero-sum entries, SHA-256 + Ed25519)
// ============================================================================

const dateFilterSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional();

export async function exportWalletReceiptsBundle(
  actor: User,
  query: { from?: string; to?: string } = {},
): Promise<{
  envelope: SignedReceiptsBundleEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
}> {
  const fromDate = dateFilterSchema.parse(query.from?.trim() || undefined) ?? null;
  const toDate = dateFilterSchema.parse(query.to?.trim() || undefined) ?? null;

  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (fromDate) createdAtFilter.gte = new Date(`${fromDate}T00:00:00.000Z`);
  if (toDate) createdAtFilter.lte = new Date(`${toDate}T23:59:59.999Z`);

  const entries = await db.ledgerEntry.findMany({
    where: {
      accountId: `user:${actor.id}`,
      ...(fromDate || toDate ? { transaction: { createdAt: createdAtFilter } } : {}),
    },
    include: {
      transaction: {
        include: {
          entries: { select: { amountMinor: true } },
        },
      },
    },
    orderBy: { transaction: { createdAt: "desc" } },
    take: 100,
  });

  let netSignedMinor = 0n;
  const receipts: BundledLedgerReceiptItem[] = entries.map((entry) => {
    const tx = entry.transaction;
    let txSum = 0n;
    let totalDebit = 0n;
    let totalCredit = 0n;
    for (const leg of tx.entries) {
      txSum += leg.amountMinor;
      if (leg.amountMinor < 0n) totalDebit += 0n - leg.amountMinor;
      else totalCredit += leg.amountMinor;
    }
    assert(
      tx.entries.length >= 2 && txSum === 0n,
      "LEDGER_UNBALANCED",
      "Ledger transaction failed balanced integrity check.",
      500,
    );
    netSignedMinor += entry.amountMinor;
    return {
      entryId: entry.id,
      transactionId: tx.id,
      kind: tx.kind || "LEDGER_JOURNAL",
      createdAt: tx.createdAt.toISOString(),
      actorSignedAmountMinor: entry.amountMinor.toString(),
      totalDebitMinor: totalDebit.toString(),
      totalCreditMinor: totalCredit.toString(),
      netSumMinor: "0",
      entriesCount: tx.entries.length,
    };
  });

  const simulated = isDevelopment() || actor.isDemo;
  const payload: CanonicalReceiptsBundlePayload = {
    schema: "ruvora.receipts_bundle.v1",
    environment: simulated ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    currency: "EUR",
    holderHandle: actor.handle ?? null,
    accountPseudonymSha256: sha256Hex(`ruvora:holder:${actor.id}`),
    fromDate,
    toDate,
    receiptCount: receipts.length,
    netSignedMinor: netSignedMinor.toString(),
    allTransactionsZeroSum: true,
    receipts,
    disclaimer: simulated
      ? "SIMULATED / DEVELOPMENT RECEIPTS BUNDLE — Zero-sum accounting verified for each transaction."
      : "Cryptographically signed batch ledger receipts bundle. Every transaction sums strictly to 0.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope: SignedReceiptsBundleEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/economy#sha256-verifier",
  };
  const body = JSON.stringify(envelope, null, 2);
  const dateTag = payload.issuedAt.slice(0, 10);

  return {
    envelope,
    body,
    filename: `ruvora-receipts-bundle-${dateTag}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
  };
}

// ============================================================================
// #7 Public Economic Governance Changelog (Zero PII, SHA-256 + Ed25519)
// ============================================================================

export async function exportPublicGovernanceChangelog(): Promise<{
  envelope: SignedGovernanceChangelogEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
}> {
  const rows = await db.economicRule.findMany({
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { version: true, active: true, createdAt: true, config: true },
  });

  const rules: PublicGovernanceRuleEntry[] = rows.map((row) => {
    const cfg =
      row.config && typeof row.config === "object" && !Array.isArray(row.config)
        ? (row.config as Record<string, unknown>)
        : {};
    const margin =
      cfg.margin && typeof cfg.margin === "object" ? (cfg.margin as Record<string, unknown>) : {};
    const referral =
      cfg.referral && typeof cfg.referral === "object"
        ? (cfg.referral as Record<string, unknown>)
        : {};
    const dist =
      cfg.distribution && typeof cfg.distribution === "object"
        ? (cfg.distribution as Record<string, unknown>)
        : {};

    const marginReserveBps =
      typeof margin.minimumRetainedBps === "number" ? margin.minimumRetainedBps : null;
    const marginMode = typeof margin.mode === "string" ? margin.mode : null;
    const referralDirectBps = typeof referral.rewardBps === "number" ? referral.rewardBps : null;
    const referralMaxCount =
      typeof referral.maxQualifyingRefereesPerPeriod === "number"
        ? referral.maxQualifyingRefereesPerPeriod
        : null;
    const poolBps = typeof dist.poolBps === "number" ? dist.poolBps : null;

    const noteParts: string[] = [];
    if (poolBps !== null) noteParts.push(`Pool ${(poolBps / 100).toFixed(2)}%`);
    if (marginReserveBps !== null)
      noteParts.push(
        `Margin floor ${(marginReserveBps / 100).toFixed(2)}% (${marginMode ?? "REDUCE"})`,
      );
    if (referralDirectBps !== null)
      noteParts.push(
        `Referral ${(referralDirectBps / 100).toFixed(2)}% (cap ${referralMaxCount ?? 0})`,
      );

    return {
      version: row.version,
      active: row.active,
      createdAt: row.createdAt.toISOString(),
      marginReserveBps,
      marginMode,
      referralDirectBps,
      referralMaxCount,
      summaryNote: noteParts.join(" · ") || "Versioned economic rule snapshot",
    };
  });

  const devMode = isDevelopment();
  const payload: CanonicalGovernanceChangelogPayload = {
    schema: "ruvora.governance_changelog.v1",
    environment: devMode ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    checkedAt: new Date().toISOString(),
    rulesCount: rules.length,
    rules,
    disclaimer: devMode
      ? "Development economic governance rule history. Zero personal data exposed."
      : "Versioned public economic governance changelog. Historical rules are never silently rewritten.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope: SignedGovernanceChangelogEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/economy#sha256-verifier",
  };
  const body = JSON.stringify(envelope, null, 2);
  const dateTag = payload.checkedAt.slice(0, 10);

  return {
    envelope,
    body,
    filename: `ruvora-governance-changelog-${dateTag}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
  };
}
