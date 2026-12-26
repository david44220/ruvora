import { createHash } from "node:crypto";
import { Prisma, type User } from "@prisma/client";
import { atomic, db, jsonValue } from "./db";
import { AppError, assert } from "./errors";
import { limitRate, requireRole, tokenDigest } from "./auth";
import { appOrigin, isDevelopment } from "./environment";
import { verifyPassword } from "./security/password";
import { requireFreshMfa } from "./security/mfa";
import { getPublicSigningKeyDocument, signCanonicalPayload } from "./security/ed25519";
import { notifyUser } from "./notifications";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { getWithdrawalsCircuitBreakerState } from "./pass21";
import { checkWithdrawalGuardForPayout, getWithdrawalGuard } from "./pass22";
import {
  issueEmergencyActionTokenTx,
  queueEncryptedSecurityMailLeafTx,
  stampForensicWatermark,
} from "./security/pass23-primitives";
import {
  checkWithdrawalStructuring,
  extractMemberAllowedCidrs,
  inspectFirstPayLookalike,
} from "./security/pass25-primitives";
import { canonicalizeJson } from "../lib/pass18";
import {
  CREDENTIAL_CHANGE_AUDIT_ACTIONS,
  PAYOUT_COOLDOWN_MS,
  computePayoutCooldownState,
} from "../lib/pass20";
import { ipMatchesAnyCidr, normalizeIpAddress, parseCidr } from "../lib/pass23";
import { auditSeverityLabel, classifyAuditSeverity } from "../lib/pass24";
import {
  blockedDomainCreateSchema,
  computeExactPeriodDelta,
  evaluateTravelLockState,
  memberIpAllowlistInputSchema,
  normalizeDomainEntry,
  selectiveSessionRevokeSchema,
  TRAVEL_LOCK_EARLY_LIFT_MS,
  travelLockActivateSchema,
  travelLockLiftSchema,
  withdrawalGuardSimulateSchema,
  type AccountClosurePreflightCheck,
  type AccountClosurePreflightView,
  type BackupAttestationPayload,
  type BlockedDomainItem,
  type MemberIpAllowlistView,
  type SignedBackupAttestationEnvelope,
  type SignedUserDossier360Envelope,
  type TravelLockStateView,
  type UserDossier360Payload,
  type WalletPeriodDeltaView,
  type WithdrawalGuardSimCheck,
  type WithdrawalGuardSimulationResult,
} from "../lib/pass25";

function maskEmailAddress(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

function maskDestinationAccount(raw: string): string {
  const compact = raw.replace(/\s+/g, "");
  if (compact.length <= 6) return "••••";
  return `${compact.slice(0, 4)}••••${compact.slice(-4)}`;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// ============================================================================
// #1 Travel / Vacation Vault Lock (24h .. 336h + 12h Ratchet or Passkey+MFA)
// ============================================================================

export async function getTravelLockStatus(user: Pick<User, "id">): Promise<TravelLockStateView> {
  const row = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  return evaluateTravelLockState(row);
}

export async function activateTravelLock(user: User, input: unknown): Promise<TravelLockStateView> {
  await limitRate("travel-lock-activate", user.id, 10, 900);
  const value = travelLockActivateSchema.parse(input);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert(
    await verifyPassword(value.currentPassword, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );

  const now = new Date();
  const lockedUntil = new Date(now.getTime() + value.hours * 3_600_000);
  const cleanReason = value.reason?.trim() || null;

  return atomic(async (tx) => {
    const updated = await tx.user.update({
      where: { id: user.id },
      data: {
        travelLockUntil: lockedUntil,
        travelLockReason: cleanReason,
        travelLockLiftAt: null,
      },
      select: {
        travelLockUntil: true,
        travelLockReason: true,
        travelLockLiftAt: true,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "TRAVEL_LOCK_ACTIVATED",
        targetId: user.id,
        details: jsonValue({
          hours: value.hours,
          lockedUntil: lockedUntil.toISOString(),
          hasReason: Boolean(cleanReason),
        }),
      },
    });
    await notifyUser(tx, {
      userId: user.id,
      kind: "SECURITY",
      titleKey: "p25NotifTravelLockActivated",
      bodyParams: { until: lockedUntil.toISOString().slice(0, 16) },
      href: "/app/security",
    });
    const emergency = await issueEmergencyActionTokenTx(tx, user.id, "TRAVEL_LOCK_ACTIVATED");
    await queueEncryptedSecurityMailLeafTx(tx, loaded, "TRAVEL_LOCK_CHANGED", {
      state: "ACTIVATED",
      until: lockedUntil.toISOString(),
      notMeUrl: emergency.url,
      url: `${appOrigin()}/app/security`,
    });
    return evaluateTravelLockState(updated, now.getTime());
  });
}

export async function liftTravelLock(
  user: User,
  sessionToken: string | undefined,
  input: unknown,
): Promise<TravelLockStateView> {
  await limitRate("travel-lock-lift", user.id, 10, 900);
  const value = travelLockLiftSchema.parse(input);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  const currentState = evaluateTravelLockState(loaded);

  if (value.mode === "CANCEL_LIFT") {
    return atomic(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { travelLockLiftAt: null },
        select: {
          travelLockUntil: true,
          travelLockReason: true,
          travelLockLiftAt: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "TRAVEL_LOCK_LIFT_CANCELLED",
          targetId: user.id,
          details: {},
        },
      });
      return evaluateTravelLockState(updated);
    });
  }

  assert(
    currentState.active,
    "TRAVEL_LOCK_NOT_ACTIVE",
    "Travel Vault Lock is not currently active.",
    409,
  );

  if (value.mode === "SCHEDULE_12H") {
    assert(
      Boolean(value.currentPassword) &&
        (await verifyPassword(value.currentPassword!, loaded.passwordHash)),
      "INVALID_CREDENTIALS",
      "Current password is incorrect.",
      401,
    );
    const now = new Date();
    const liftAt = new Date(now.getTime() + TRAVEL_LOCK_EARLY_LIFT_MS);
    return atomic(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { travelLockLiftAt: liftAt },
        select: {
          travelLockUntil: true,
          travelLockReason: true,
          travelLockLiftAt: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "TRAVEL_LOCK_LIFT_SCHEDULED",
          targetId: user.id,
          details: jsonValue({ liftScheduledAt: liftAt.toISOString() }),
        },
      });
      const emergency = await issueEmergencyActionTokenTx(
        tx,
        user.id,
        "TRAVEL_LOCK_LIFT_SCHEDULED",
      );
      await queueEncryptedSecurityMailLeafTx(tx, loaded, "TRAVEL_LOCK_CHANGED", {
        state: "LIFT_SCHEDULED_12H",
        until: liftAt.toISOString(),
        notMeUrl: emergency.url,
        url: `${appOrigin()}/app/security`,
      });
      return evaluateTravelLockState(updated, now.getTime());
    });
  }

  // IMMEDIATE_STRONG: strictly requires BOTH fresh TOTP MFA AND active Passkey + recent Passkey verification
  assert(
    Boolean(loaded.mfaEnabledAt),
    "TRAVEL_LOCK_STRONG_LIFT_REQUIRED",
    "Immediate lift requires both fresh TOTP MFA and a verified FIDO2 Passkey.",
    403,
  );
  assert(
    Boolean(sessionToken && sessionToken.length <= 128),
    "TRAVEL_LOCK_STRONG_LIFT_REQUIRED",
    "Immediate lift requires an active MFA-verified session.",
    403,
  );
  const currentSession = await db.session.findUnique({
    where: { tokenHash: tokenDigest(sessionToken!) },
    select: { userId: true, expiresAt: true, mfaVerifiedAt: true },
  });
  const mfaCutoff = Date.now() - 15 * 60_000;
  assert(
    Boolean(
      currentSession &&
      currentSession.userId === user.id &&
      currentSession.expiresAt > new Date() &&
      currentSession.mfaVerifiedAt &&
      currentSession.mfaVerifiedAt.getTime() > mfaCutoff,
    ),
    "TRAVEL_LOCK_STRONG_LIFT_REQUIRED",
    "Confirm a fresh TOTP MFA code (within 15 minutes) alongside your Passkey to lift Travel Lock immediately.",
    403,
  );
  const passkeyCount = await db.passkeyCredential.count({ where: { userId: user.id } });
  assert(
    passkeyCount >= 1,
    "TRAVEL_LOCK_STRONG_LIFT_REQUIRED",
    "Immediate lift requires both fresh TOTP MFA and a registered FIDO2 Passkey.",
    403,
  );
  const recentPasskeyCutoff = new Date(Date.now() - 15 * 60_000);
  const recentPasskeyAuth = await db.auditLog.findFirst({
    where: {
      actorId: user.id,
      action: { in: ["PASSKEY_STEP_UP_VERIFIED", "PASSKEY_LOGIN_SUCCEEDED"] },
      createdAt: { gte: recentPasskeyCutoff },
    },
    select: { id: true },
  });
  assert(
    Boolean(recentPasskeyAuth),
    "TRAVEL_LOCK_STRONG_LIFT_REQUIRED",
    "Complete a fresh Passkey verification within the last 15 minutes alongside TOTP MFA to lift Travel Lock immediately, or schedule the 12-hour lift.",
    403,
  );

  return atomic(async (tx) => {
    const updated = await tx.user.update({
      where: { id: user.id },
      data: {
        travelLockUntil: null,
        travelLockReason: null,
        travelLockLiftAt: null,
      },
      select: {
        travelLockUntil: true,
        travelLockReason: true,
        travelLockLiftAt: true,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "TRAVEL_LOCK_LIFTED_IMMEDIATE",
        targetId: user.id,
        details: jsonValue({ method: "PASSKEY_AND_FRESH_MFA" }),
      },
    });
    await notifyUser(tx, {
      userId: user.id,
      kind: "SECURITY",
      titleKey: "p25NotifTravelLockLifted",
      href: "/app/security",
    });
    return evaluateTravelLockState(updated);
  });
}

// ============================================================================
// #2 Member Personal IP/CIDR Allowlist (Anti-Self-Lockout 422)
// ============================================================================

export async function getMemberIpAllowlist(
  user: Pick<User, "id">,
  currentIp: string | null | undefined,
): Promise<MemberIpAllowlistView> {
  const row = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { memberAllowedCidrs: true },
  });
  const cidrs = extractMemberAllowedCidrs(row.memberAllowedCidrs);
  const normalizedIp = normalizeIpAddress(currentIp)?.canonical ?? (currentIp || "loopback");
  return {
    enabled: cidrs.length > 0,
    cidrs,
    currentIp: normalizedIp,
    currentIpAllowed: cidrs.length === 0 || ipMatchesAnyCidr(currentIp, cidrs),
    autoClearsOnPasswordReset: true,
  };
}

export async function updateMemberIpAllowlist(
  user: User,
  input: unknown,
  currentIp: string | null | undefined,
): Promise<MemberIpAllowlistView> {
  await limitRate("member-ip-allowlist", user.id, 15, 900);
  const value = memberIpAllowlistInputSchema.parse(input);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert(
    await verifyPassword(value.currentPassword, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );

  const rawItems = value.entries
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const cidrs: string[] = [];
  const invalid: string[] = [];
  for (const item of rawItems) {
    const parsed = parseCidr(item);
    if (!parsed) invalid.push(item);
    else if (!cidrs.includes(parsed.canonical)) cidrs.push(parsed.canonical);
  }
  if (invalid.length > 0) {
    throw new AppError("INVALID_CIDR_ENTRIES", `Invalid IP/CIDR entry: ${invalid[0]}`, 400);
  }
  assert(
    cidrs.length <= 20,
    "LIMIT_EXCEEDED",
    "At most 20 IP/CIDR entries can be configured.",
    400,
  );

  if (cidrs.length > 0 && !ipMatchesAnyCidr(currentIp, cidrs)) {
    throw new AppError(
      "MEMBER_CIDR_SELF_LOCKOUT",
      "Your current IP address must be included in the allowlist to prevent locking yourself out.",
      422,
    );
  }

  await atomic(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        memberAllowedCidrs: cidrs.length > 0 ? jsonValue(cidrs) : Prisma.DbNull,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: cidrs.length > 0 ? "MEMBER_IP_ALLOWLIST_UPDATED" : "MEMBER_IP_ALLOWLIST_CLEARED",
        targetId: user.id,
        details: jsonValue({ count: cidrs.length }),
      },
    });
  });

  const normalizedIp = normalizeIpAddress(currentIp)?.canonical ?? (currentIp || "loopback");
  return {
    enabled: cidrs.length > 0,
    cidrs,
    currentIp: normalizedIp,
    currentIpAllowed: true,
    autoClearsOnPasswordReset: true,
  };
}

// ============================================================================
// #4 Selective Session Revocation (Anti-IDOR + Protect Current Session)
// ============================================================================

export async function revokeSelectedSessions(
  user: User,
  currentToken: string | undefined,
  input: unknown,
) {
  await limitRate("session-revoke-selected", user.id, 20, 900);
  const value = selectiveSessionRevokeSchema.parse(input);
  const uniqueIds = [...new Set(value.sessionIds)];

  return atomic(async (tx) => {
    let currentSessionId: string | null = null;
    if (currentToken && currentToken.length <= 128) {
      const cur = await tx.session.findUnique({
        where: { tokenHash: tokenDigest(currentToken) },
        select: { id: true, userId: true },
      });
      if (cur && cur.userId === user.id) {
        currentSessionId = cur.id;
      }
    }

    const targetIds = uniqueIds.filter((id) => id !== currentSessionId);
    if (targetIds.length === 0) {
      return { revokedCount: 0, skippedCurrentSession: uniqueIds.includes(currentSessionId ?? "") };
    }

    const deleted = await tx.session.deleteMany({
      where: {
        userId: user.id,
        id: { in: targetIds },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "SESSIONS_SELECTIVELY_REVOKED",
        targetId: user.id,
        details: jsonValue({
          requestedCount: uniqueIds.length,
          revokedCount: deleted.count,
          skippedCurrentSession: uniqueIds.includes(currentSessionId ?? ""),
        }),
      },
    });

    return {
      revokedCount: deleted.count,
      skippedCurrentSession: uniqueIds.includes(currentSessionId ?? ""),
    };
  });
}

// ============================================================================
// #5 Global Blocked Domains Admin CRUD (Admin MFA + CIDR Protected)
// ============================================================================

export async function listBlockedDomains(admin: User): Promise<BlockedDomainItem[]> {
  requireRole(admin, "ADMIN");
  const rows = await db.blockedDomain.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    reason: r.reason,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addBlockedDomain(
  admin: User,
  sessionToken: string | undefined,
  input: unknown,
): Promise<BlockedDomainItem> {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await limitRate("admin-blocked-domain-add", admin.id, 30, 900);
  const value = blockedDomainCreateSchema.parse(input);
  const normalized = normalizeDomainEntry(value.domain);
  assert(
    Boolean(normalized),
    "INVALID_DOMAIN",
    "Enter a valid domain name (e.g. phishing-example.test).",
    400,
  );

  return atomic(async (tx) => {
    const existing = await tx.blockedDomain.findUnique({ where: { domain: normalized! } });
    assert(!existing, "CONFLICT", "This domain is already on the global blocklist.", 409);

    const row = await tx.blockedDomain.create({
      data: {
        domain: normalized!,
        reason: value.reason,
        createdById: admin.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "BLOCKED_DOMAIN_ADDED",
        targetId: row.domain,
        details: jsonValue({ domain: row.domain, reason: row.reason }),
      },
    });
    return {
      id: row.id,
      domain: row.domain,
      reason: row.reason,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function deleteBlockedDomain(
  admin: User,
  sessionToken: string | undefined,
  domainId: string,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await limitRate("admin-blocked-domain-del", admin.id, 30, 900);

  return atomic(async (tx) => {
    const existing = await tx.blockedDomain.findUnique({ where: { id: domainId } });
    assert(existing, "NOT_FOUND", "Blocked domain entry not found.", 404);
    await tx.blockedDomain.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "BLOCKED_DOMAIN_REMOVED",
        targetId: existing.domain,
        details: jsonValue({ domain: existing.domain }),
      },
    });
    return { deleted: true, id: existing.id, domain: existing.domain };
  });
}

// ============================================================================
// #6 Read-Only Account Closure Pre-Flight (Strictly 0 DB Writes)
// ============================================================================

export async function getAccountClosurePreflight(user: User): Promise<AccountClosurePreflightView> {
  const [freshUser, pendingPayoutCount, activeCampaignCount, activeEventCount, balanceAgg] =
    await Promise.all([
      db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          roles: true,
          mfaEnabledAt: true,
          travelLockUntil: true,
          travelLockReason: true,
          travelLockLiftAt: true,
        },
      }),
      db.payoutRequest.count({
        where: { userId: user.id, state: { in: ["REQUESTED", "PROCESSING"] } },
      }),
      db.campaign.count({
        where: { advertiserId: user.id, state: { in: ["ACTIVE", "PENDING_REVIEW"] } },
      }),
      db.event.count({
        where: {
          OR: [{ ownerId: user.id }, { sponsorId: user.id }],
          state: { in: ["LIVE", "PENDING_REVIEW"] },
        },
      }),
      db.ledgerEntry.aggregate({
        where: { accountId: `user:${user.id}` },
        _sum: { amountMinor: true },
      }),
    ]);

  const isAdmin = freshUser.roles.includes("ADMIN");
  const travel = evaluateTravelLockState(freshUser);
  const availableMinor = balanceAgg._sum.amountMinor ?? 0n;

  const checks: AccountClosurePreflightCheck[] = [
    {
      id: "notAdmin",
      severity: isAdmin ? "BLOCKER" : "OK",
      passed: !isAdmin,
      countOrValue: isAdmin ? "ADMIN" : "OK",
    },
    {
      id: "noPendingPayouts",
      severity: pendingPayoutCount > 0 ? "BLOCKER" : "OK",
      passed: pendingPayoutCount === 0,
      countOrValue: String(pendingPayoutCount),
    },
    {
      id: "notTravelLocked",
      severity: travel.active ? "BLOCKER" : "OK",
      passed: !travel.active,
      countOrValue: travel.active ? `${travel.remainingHours}h` : "0",
    },
    {
      id: "noActiveCampaigns",
      severity: activeCampaignCount > 0 ? "WARNING" : "OK",
      passed: activeCampaignCount === 0,
      countOrValue: String(activeCampaignCount),
    },
    {
      id: "noActiveEvents",
      severity: activeEventCount > 0 ? "WARNING" : "OK",
      passed: activeEventCount === 0,
      countOrValue: String(activeEventCount),
    },
    {
      id: "zeroBalanceRecommended",
      severity: availableMinor > 0n ? "WARNING" : "OK",
      passed: availableMinor <= 0n,
      countOrValue: availableMinor.toString(),
    },
  ];

  const eligible = checks.filter((c) => c.severity === "BLOCKER").every((c) => c.passed);

  return {
    eligible,
    zeroDbWrites: true,
    checkedAt: new Date().toISOString(),
    checks,
    metrics: {
      isAdmin,
      travelLockActive: travel.active,
      pendingPayoutCount,
      activeCampaignCount,
      activeEventCount,
      availableBalanceMinor: availableMinor.toString(),
      mfaEnabled: Boolean(freshUser.mfaEnabledAt),
    },
  };
}

// ============================================================================
// #7 Offline Cold Recovery Kit PDF (%PDF-1.4, Strictly ZERO Secrets!)
// ============================================================================

export async function exportColdRecoveryKitPdf(user: User) {
  await limitRate("recovery-kit-pdf", user.id, 10, 900);
  const [freshUser, passkeyCount, guard, keyDoc] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        handle: true,
        displayName: true,
        email: true,
        locale: true,
        mfaEnabledAt: true,
        passkeyOnlyLogin: true,
        antiPhishingCiphertext: true,
        travelLockUntil: true,
        travelLockReason: true,
        travelLockLiftAt: true,
        memberAllowedCidrs: true,
        sessionIdleTimeoutMinutes: true,
      },
    }),
    db.passkeyCredential.count({ where: { userId: user.id } }),
    getWithdrawalGuard(user),
    Promise.resolve(getPublicSigningKeyDocument()),
  ]);

  const pubKeyFp = sha256Hex(keyDoc.publicKeySpkiBase64);
  const travel = evaluateTravelLockState(freshUser);
  const memberCidrs = extractMemberAllowedCidrs(freshUser.memberAllowedCidrs);
  const isFr = freshUser.locale === "fr";
  const nowIso = new Date().toISOString();
  const origin = appOrigin();

  const lines: PdfLine[] = [
    {
      text: isFr
        ? "KIT DE RECUPERATION HORS-LIGNE A FROID (ZERO SECRET)"
        : "OFFLINE COLD RECOVERY KIT (STRICTLY ZERO SECRETS)",
      size: 13,
      bold: true,
      gapBefore: 4,
    },
    {
      text: isFr
        ? "Avertissement : Ce document ne contient AUCUN mot de passe, AUCUN secret TOTP, AUCUN code de secours ni phrase anti-phishing en clair."
        : "Notice: This sheet contains ZERO passwords, ZERO TOTP secrets, ZERO raw recovery codes, and ZERO plaintext anti-phishing phrases.",
      size: 8,
      bold: true,
      gapBefore: 6,
    },
    { text: `Issued (UTC): ${nowIso}`, size: 9, gapBefore: 8 },
    { text: `Account ID: ${freshUser.id}`, size: 9 },
    { text: `Handle: ${freshUser.handle ? `@${freshUser.handle}` : "-"}`, size: 9 },
    { text: `Masked Email: ${maskEmailAddress(freshUser.email)}`, size: 9 },
    {
      text: isFr ? "1. POSTURE DE PROTECTION ACTIVE" : "1. ACTIVE SECURITY POSTURE",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    { text: `TOTP MFA Enabled: ${freshUser.mfaEnabledAt ? "YES" : "NO"}`, size: 9, gapBefore: 4 },
    { text: `Registered FIDO2 Passkeys: ${passkeyCount}`, size: 9 },
    {
      text: `Passkey-Only Sign-In Lock: ${freshUser.passkeyOnlyLogin ? "ENABLED" : "OFF"}`,
      size: 9,
    },
    {
      text: `Travel Vault Lock: ${travel.active ? `ACTIVE until ${travel.lockedUntil}` : "INACTIVE"}`,
      size: 9,
    },
    {
      text: `Personal IP/CIDR Allowlist: ${memberCidrs.length > 0 ? `${memberCidrs.length} rule(s) (auto-clears on verified password reset)` : "NONE"}`,
      size: 9,
    },
    {
      text: `Anti-Phishing Seal Configured: ${freshUser.antiPhishingCiphertext ? "YES (encrypted at rest)" : "NO"}`,
      size: 9,
    },
    { text: `Session Idle Timeout: ${freshUser.sessionIdleTimeoutMinutes} min`, size: 9 },
    {
      text: `Withdrawal Guard: paused=${guard.paused ? "YES" : "NO"} | maxSingle=${guard.maxSingleMinor ?? "none"} | daily=${guard.dailyLimitMinor ?? "none"} | allowlistOnly=${guard.allowlistOnly ? "YES" : "NO"}`,
      size: 9,
    },
    {
      text: isFr
        ? "2. ANCRAGE CRYPTOGRAPHIQUE ED25519 RUVORA"
        : "2. RUVORA ED25519 CRYPTOGRAPHIC PINNING",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    { text: `Signing Key ID: ${keyDoc.keyId}`, size: 8, gapBefore: 4 },
    { text: `SPKI SHA-256 Pin: ${pubKeyFp}`, size: 8 },
    { text: `Well-Known Key URL: ${origin}/.well-known/ruvora-signing-key.json`, size: 8 },
    { text: `Offline Verifier URL: ${origin}/verify-receipt`, size: 8 },
    {
      text: isFr ? "3. PROCEDURE D'URGENCE" : "3. EMERGENCY PLAYBOOK",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    {
      text: isFr
        ? "- En cas d'acces suspect : ouvrir le lien Safe-GET 'Ce n'etait pas moi' ou activer Panic Lock depuis /app/security."
        : "- Suspected compromise: use the Safe-GET 'Wasn't Me' link in alert emails or trigger 1-click Panic Lock in /app/security.",
      size: 8,
      gapBefore: 4,
    },
    {
      text: isFr
        ? "- En cas de deplacement hors IP autorisee : une reinitialisation de mot de passe verifiee efface automatiquement la liste IP membre."
        : "- Locked out while traveling on a new IP: a verified email password reset automatically clears your personal member IP allowlist.",
      size: 8,
    },
    {
      text: isFr
        ? "- Conservez vos codes de secours MFA separes de cette fiche dans un coffre-fort physique."
        : "- Store your MFA recovery codes separately from this zero-secret sheet in a physical safe.",
      size: 8,
    },
  ];

  const buffer = buildPdfDocument("Ruvora Cold Recovery Kit (Zero-Secret)", lines);
  const sha = createHash("sha256").update(buffer).digest("hex");
  const wm = await stampForensicWatermark(user.id, "COLD_RECOVERY_KIT_PDF", sha, {
    zeroSecret: true,
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "COLD_RECOVERY_KIT_EXPORTED",
      targetId: user.id,
      details: jsonValue({ watermarkCode: wm.code, zeroSecret: true }),
    },
  });

  return {
    buffer,
    sha256: sha,
    watermarkCode: wm.code,
    filename: `ruvora-cold-recovery-kit-${nowIso.slice(0, 10)}.pdf`,
  };
}

// ============================================================================
// #8 Read-Only Withdrawal Guard Dry-Run Simulator (Strictly 0 DB Writes)
// ============================================================================

export async function simulateWithdrawalGuard(
  user: User,
  input: unknown,
): Promise<WithdrawalGuardSimulationResult> {
  const value = withdrawalGuardSimulateSchema.parse(input);
  const now = new Date();
  const [freshUser, circuitBreaker, recentCred, structuring, personalGuard, lookalike, balanceAgg] =
    await Promise.all([
      db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          suspended: true,
          economicHold: true,
          emailVerifiedAt: true,
          kycStatus: true,
          travelLockUntil: true,
          travelLockReason: true,
          travelLockLiftAt: true,
        },
      }),
      getWithdrawalsCircuitBreakerState(),
      db.auditLog.findFirst({
        where: {
          targetId: user.id,
          action: { in: [...CREDENTIAL_CHANGE_AUDIT_ACTIONS] },
          createdAt: { gt: new Date(now.getTime() - PAYOUT_COOLDOWN_MS) },
        },
        orderBy: { createdAt: "desc" },
        select: { action: true, createdAt: true },
      }),
      checkWithdrawalStructuring(db, user.id, now),
      checkWithdrawalGuardForPayout(db, user.id, value.amountMinor, value.destinationAccount, now),
      inspectFirstPayLookalike(db, user.id, value.destinationAccount, value.confirmLast4),
      db.ledgerEntry.aggregate({
        where: { accountId: `user:${user.id}` },
        _sum: { amountMinor: true },
      }),
    ]);

  const checks: WithdrawalGuardSimCheck[] = [];

  // 1. Account status & minimum
  const minOk = value.amountMinor >= 500n;
  const kycOk = isDevelopment() || freshUser.kycStatus === "VERIFIED";
  const statusOk =
    !freshUser.suspended &&
    !freshUser.economicHold &&
    Boolean(freshUser.emailVerifiedAt) &&
    kycOk &&
    minOk;
  checks.push({
    id: "accountStatus",
    passed: statusOk,
    code: !minOk
      ? "BELOW_MINIMUM"
      : freshUser.suspended || freshUser.economicHold
        ? "ACCOUNT_RESTRICTED"
        : !freshUser.emailVerifiedAt
          ? "EMAIL_VERIFICATION_REQUIRED"
          : !kycOk
            ? "KYC_REQUIRED"
            : "OK",
    detail: !minOk
      ? "Minimum withdrawal amount is 5.00 EUR (500 cents)."
      : statusOk
        ? "Account status, email verification, and minimum threshold satisfied."
        : "Account restriction, email verification, or KYC gate would block withdrawal.",
  });

  // 2. Travel Vault Lock
  const travel = evaluateTravelLockState(freshUser, now.getTime());
  checks.push({
    id: "travelLock",
    passed: !travel.active,
    code: travel.active ? "ACCOUNT_TRAVEL_LOCKED" : "OK",
    detail: travel.active
      ? `Travel Vault Lock active until ${travel.liftScheduledAt ?? travel.lockedUntil}.`
      : "Travel Vault Lock is inactive.",
  });

  // 3. Global Circuit Breaker
  checks.push({
    id: "circuitBreaker",
    passed: !circuitBreaker.active,
    code: circuitBreaker.active ? "PAYOUT_CIRCUIT_BREAKER_ACTIVE" : "OK",
    detail: circuitBreaker.active
      ? (circuitBreaker.reason ?? "Global withdrawals circuit breaker active.")
      : "Global withdrawals circuit breaker is clear.",
  });

  // 4. Anti-ATO 60m Cooldown
  const cooldown = computePayoutCooldownState(recentCred, now.getTime());
  checks.push({
    id: "antiAtoCooldown",
    passed: !cooldown.active,
    code: cooldown.active ? "PAYOUT_SECURITY_COOLDOWN" : "OK",
    detail: cooldown.active
      ? `60-minute Anti-ATO cooldown active (${cooldown.remainingMinutes} min remaining).`
      : "No recent credential-change cooldown active.",
  });

  // 5. Structuring velocity (60m rolling)
  checks.push({
    id: "structuringVelocity",
    passed: structuring.allowed,
    code: structuring.allowed ? "OK" : "WITHDRAWAL_STRUCTURING_BLOCKED",
    detail: structuring.allowed
      ? `Hourly velocity clear (${structuring.recentCount}/${structuring.maxPerHour} in last 60m).`
      : `Hourly velocity limit reached (${structuring.recentCount}/${structuring.maxPerHour} withdrawals in 60m).`,
  });

  // 6. Personal Withdrawal Guard (paused, UTC quiet window, maxSingle, daily limit, allowlist/quarantine)
  checks.push({
    id: "personalGuard",
    passed: personalGuard.allowed,
    code: personalGuard.allowed ? "OK" : personalGuard.reason,
    detail: personalGuard.allowed
      ? "All personal withdrawal guard rules passed."
      : personalGuard.detail,
  });

  // 7. First-Pay Lookalike Shield
  checks.push({
    id: "lookalikeShield",
    passed: !lookalike.blocked,
    code: lookalike.blocked ? "PAYOUT_LOOKALIKE_CONFIRM_REQUIRED" : "OK",
    detail: lookalike.blocked
      ? `Destination closely resembles saved destination ${lookalike.matchedMask} (distance ${lookalike.distance}). Confirm the last 4 characters (${lookalike.requiredLast4}) to proceed.`
      : "Destination passed lookalike/homoglyph verification.",
  });

  // 8. Available balance
  const available = balanceAgg._sum.amountMinor ?? 0n;
  const balanceOk = available >= value.amountMinor;
  checks.push({
    id: "availableBalance",
    passed: balanceOk,
    code: balanceOk ? "OK" : "INSUFFICIENT_FUNDS",
    detail: balanceOk
      ? `Available ledger balance (${(Number(available) / 100).toFixed(2)} EUR) covers requested amount.`
      : `Requested amount exceeds available ledger balance (${(Number(available) / 100).toFixed(2)} EUR).`,
  });

  const firstBlocker = checks.find((c) => !c.passed) ?? null;
  return {
    wouldAllow: !firstBlocker,
    zeroDbWrites: true,
    simulatedAt: now.toISOString(),
    amountMinor: value.amountMinor.toString(),
    maskedDestination: maskDestinationAccount(value.destinationAccount),
    firstBlockerCode: firstBlocker?.code ?? null,
    firstBlockerDetail: firstBlocker?.detail ?? null,
    checks,
  };
}

// ============================================================================
// #9 Staff User 360° Dossier (.json + %PDF-1.4) & Signed Backup Attestation (#15 & #16)
// ============================================================================

export async function exportAdminBackupAttestationJson(
  admin: User,
  sessionToken: string | undefined,
): Promise<{
  envelope: SignedBackupAttestationEnvelope;
  canonicalPayloadSha256: string;
  signatureEd25519: string;
  ed25519KeyId: string;
  watermarkCode: string;
}> {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await limitRate("admin-backup-attestation", admin.id, 20, 900);

  const [migrationsRows, ledgerAgg, txSums, latestCheckpoint, blockedDomainsCount] =
    await Promise.all([
      db.$queryRaw<{ migration_name: string; checksum: string; finished_at: Date | null }[]>`
        SELECT migration_name, checksum, finished_at
        FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ORDER BY migration_name ASC
      `,
      db.ledgerEntry.aggregate({ _sum: { amountMinor: true } }),
      db.ledgerEntry.groupBy({
        by: ["transactionId"],
        _sum: { amountMinor: true },
      }),
      db.ledgerMerkleCheckpoint.findFirst({
        orderBy: { sequence: "desc" },
        select: { sequence: true, rootHash: true },
      }),
      db.blockedDomain.count(),
    ]);

  const netSum = ledgerAgg._sum.amountMinor ?? 0n;
  const unbalancedCount = txSums.filter((t) => (t._sum.amountMinor ?? 0n) !== 0n).length;
  const migrationsDigest = sha256Hex(
    migrationsRows.map((m) => `${m.migration_name}:${m.checksum}`).join("\n"),
  );
  const keyDoc = getPublicSigningKeyDocument();
  const pubKeySha = sha256Hex(keyDoc.publicKeySpkiBase64);

  const payload: BackupAttestationPayload = {
    schema: "ruvora.backup_attestation.v1",
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    generatedAt: new Date().toISOString(),
    zeroPiiGuarantee: true,
    prismaMigrationsCount: migrationsRows.length,
    latestMigrationName: migrationsRows.at(-1)?.migration_name ?? null,
    migrationsFingerprintSha256: migrationsDigest,
    ledgerBalanced: netSum === 0n && unbalancedCount === 0,
    ledgerNetSumMinor: netSum.toString(),
    ledgerTransactionCount: txSums.length,
    ledgerUnbalancedTransactions: unbalancedCount,
    latestMerkleCheckpointSequence: latestCheckpoint?.sequence ?? null,
    latestMerkleRootHash: latestCheckpoint?.rootHash ?? null,
    blockedDomainsCount,
    ed25519KeyId: keyDoc.keyId,
    ed25519PublicKeySha256: pubKeySha,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(
    admin.id,
    "ADMIN_BACKUP_ATTESTATION",
    canonicalPayloadSha256,
    { migrations: migrationsRows.length, ledgerBalanced: payload.ledgerBalanced },
  );

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "ADMIN_BACKUP_ATTESTATION_EXPORTED",
      targetId: "system:backup",
      details: jsonValue({
        watermarkCode: wm.code,
        migrations: migrationsRows.length,
        ledgerBalanced: payload.ledgerBalanced,
      }),
    },
  });

  const envelope: SignedBackupAttestationEnvelope = {
    schema: "ruvora.backup_attestation.v1",
    payload,
    canonicalPayloadSha256,
    signature,
    watermarkCode: wm.code,
  };

  return {
    envelope,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
  };
}

export async function exportAdminUserDossierJson(
  admin: User,
  sessionToken: string | undefined,
  targetUserId: string,
): Promise<{
  envelope: SignedUserDossier360Envelope;
  canonicalPayloadSha256: string;
  signatureEd25519: string;
  ed25519KeyId: string;
  watermarkCode: string;
}> {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await limitRate("admin-user-dossier", admin.id, 30, 900);

  const target = await db.user.findFirst({
    where: { OR: [{ id: targetUserId }, { handle: targetUserId.replace(/^@/, "").toLowerCase() }] },
    select: {
      id: true,
      handle: true,
      displayName: true,
      roles: true,
      locale: true,
      kycStatus: true,
      emailVerifiedAt: true,
      mfaEnabledAt: true,
      suspended: true,
      economicHold: true,
      isDemo: true,
      createdAt: true,
      passkeyOnlyLogin: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
      memberAllowedCidrs: true,
      adminAllowedCidrs: true,
      antiPhishingCiphertext: true,
      sessionIdleTimeoutMinutes: true,
      mfaLastDrillAt: true,
    },
  });
  assert(target, "USER_NOT_FOUND", "Target user not found.", 404);

  const now = new Date();
  const since30d = new Date(now.getTime() - 30 * 86_400_000);

  const [
    passkeyCount,
    activeSessionsCount,
    trustedDevicesCount,
    viewKeys,
    availableAgg,
    pendingPayoutAgg,
    ledgerEntriesCount,
    payoutRequestsCount,
    validatedActivitiesCount,
    disputesCount,
    riskEventsLast30d,
    recentAudits,
  ] = await Promise.all([
    db.passkeyCredential.count({ where: { userId: target.id } }),
    db.session.count({ where: { userId: target.id, expiresAt: { gt: now } } }),
    db.trustedDevice.count({ where: { userId: target.id, revokedAt: null } }),
    db.watchOnlyViewKey.findMany({
      where: { userId: target.id, revokedAt: null, expiresAt: { gt: now } },
      select: { isCanary: true },
    }),
    db.ledgerEntry.aggregate({
      where: { accountId: `user:${target.id}` },
      _sum: { amountMinor: true },
    }),
    db.payoutRequest.aggregate({
      where: { userId: target.id, state: { in: ["REQUESTED", "PROCESSING"] } },
      _sum: { amountMinor: true },
    }),
    db.ledgerEntry.count({ where: { account: { userId: target.id } } }),
    db.payoutRequest.count({ where: { userId: target.id } }),
    db.activity.count({
      where: {
        OR: [{ userId: target.id }, { creatorId: target.id }],
        state: "VALIDATED",
      },
    }),
    db.activityDispute.count({ where: { creatorId: target.id } }),
    db.riskEvent.count({ where: { userId: target.id, createdAt: { gte: since30d } } }),
    db.auditLog.findMany({
      where: { OR: [{ actorId: target.id }, { targetId: target.id }] },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { action: true, createdAt: true },
    }),
  ]);

  const travel = evaluateTravelLockState(target, now.getTime());
  const payload: UserDossier360Payload = {
    schema: "ruvora.user_dossier_360.v1",
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    generatedAt: now.toISOString(),
    zeroSecretGuarantee: true,
    account: {
      id: target.id,
      handle: target.handle,
      displayName: target.displayName,
      roles: target.roles,
      locale: target.locale,
      kycStatus: target.kycStatus,
      emailVerified: Boolean(target.emailVerifiedAt),
      suspended: target.suspended,
      economicHold: target.economicHold,
      isDemo: target.isDemo,
      createdAt: target.createdAt.toISOString(),
    },
    securityPosture: {
      mfaEnabled: Boolean(target.mfaEnabledAt),
      passkeyCount,
      passkeyOnlyLogin: target.passkeyOnlyLogin,
      travelLockActive: travel.active,
      travelLockUntil: travel.lockedUntil,
      memberIpAllowlistCount: extractMemberAllowedCidrs(target.memberAllowedCidrs).length,
      adminIpAllowlistCount: Array.isArray(target.adminAllowedCidrs)
        ? target.adminAllowedCidrs.length
        : 0,
      activeSessionsCount,
      trustedDevicesCount,
      activeWatchOnlyKeysCount: viewKeys.filter((k) => !k.isCanary).length,
      activeCanaryKeysCount: viewKeys.filter((k) => k.isCanary).length,
      antiPhishingConfigured: Boolean(target.antiPhishingCiphertext),
      sessionIdleTimeoutMinutes: target.sessionIdleTimeoutMinutes,
      mfaLastDrillAt: target.mfaLastDrillAt ? target.mfaLastDrillAt.toISOString() : null,
    },
    balancesAndTotals: {
      availableBalanceMinor: (availableAgg._sum.amountMinor ?? 0n).toString(),
      pendingPayoutMinor: (pendingPayoutAgg._sum.amountMinor ?? 0n).toString(),
      ledgerEntriesCount,
      payoutRequestsCount,
      validatedActivitiesCount,
      disputesCount,
      riskEventsLast30d,
    },
    recentAuditActions: recentAudits.map((a) => ({
      action: a.action,
      severity: auditSeverityLabel(classifyAuditSeverity(a.action)),
      createdAt: a.createdAt.toISOString(),
    })),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const wm = await stampForensicWatermark(
    admin.id,
    "ADMIN_USER_DOSSIER_360_JSON",
    canonicalPayloadSha256,
    { targetUserId: target.id },
  );

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "ADMIN_USER_DOSSIER_EXPORTED",
      targetId: target.id,
      details: jsonValue({ format: "JSON", watermarkCode: wm.code }),
    },
  });

  const envelope: SignedUserDossier360Envelope = {
    schema: "ruvora.user_dossier_360.v1",
    payload,
    canonicalPayloadSha256,
    signature,
    watermarkCode: wm.code,
  };

  return {
    envelope,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
  };
}

export async function exportAdminUserDossierPdf(
  admin: User,
  sessionToken: string | undefined,
  targetUserId: string,
) {
  const dossier = await exportAdminUserDossierJson(admin, sessionToken, targetUserId);
  const p = dossier.envelope.payload;
  const fmtEur = (minorStr: string) => {
    const val = BigInt(minorStr);
    const sign = val < 0n ? "-" : "";
    const abs = val < 0n ? -val : val;
    return `${sign}${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, "0")} EUR`;
  };

  const lines: PdfLine[] = [
    {
      text: `STAFF USER 360 DOSSIER (${p.environment}) - ZERO SECRET`,
      size: 12,
      bold: true,
      gapBefore: 4,
    },
    { text: `Generated (UTC): ${p.generatedAt}`, size: 9, gapBefore: 6 },
    { text: `Forensic Watermark: ${dossier.watermarkCode}`, size: 9, bold: true },
    {
      text: `User: ${p.account.displayName} (${p.account.handle ? `@${p.account.handle}` : p.account.id}) | Roles: ${p.account.roles.join(", ")}`,
      size: 9,
      gapBefore: 6,
    },
    {
      text: `Status: KYC=${p.account.kycStatus} | EmailVerified=${p.account.emailVerified} | Suspended=${p.account.suspended} | EconomicHold=${p.account.economicHold}`,
      size: 9,
    },
    { text: "1. ZERO-TRUST SECURITY POSTURE", size: 11, bold: true, gapBefore: 12 },
    {
      text: `MFA=${p.securityPosture.mfaEnabled} | Passkeys=${p.securityPosture.passkeyCount} | PasskeyOnly=${p.securityPosture.passkeyOnlyLogin} | TravelLock=${p.securityPosture.travelLockActive}`,
      size: 9,
      gapBefore: 4,
    },
    {
      text: `Sessions=${p.securityPosture.activeSessionsCount} | TrustedDevices=${p.securityPosture.trustedDevicesCount} | MemberCIDRs=${p.securityPosture.memberIpAllowlistCount} | IdleCap=${p.securityPosture.sessionIdleTimeoutMinutes}m`,
      size: 9,
    },
    {
      text: `WatchOnlyKeys=${p.securityPosture.activeWatchOnlyKeysCount} | CanaryKeys=${p.securityPosture.activeCanaryKeysCount} | AntiPhishing=${p.securityPosture.antiPhishingConfigured}`,
      size: 9,
    },
    { text: "2. BALANCES & ACTIVITY COUNTERS", size: 11, bold: true, gapBefore: 12 },
    {
      text: `Available: ${fmtEur(p.balancesAndTotals.availableBalanceMinor)} | Pending Payouts: ${fmtEur(p.balancesAndTotals.pendingPayoutMinor)}`,
      size: 9,
      gapBefore: 4,
    },
    {
      text: `Ledger Entries: ${p.balancesAndTotals.ledgerEntriesCount} | Payouts: ${p.balancesAndTotals.payoutRequestsCount} | Validated Activities: ${p.balancesAndTotals.validatedActivitiesCount} | Disputes: ${p.balancesAndTotals.disputesCount} | Risk(30d): ${p.balancesAndTotals.riskEventsLast30d}`,
      size: 9,
    },
    { text: "3. CRYPTOGRAPHIC SEAL", size: 11, bold: true, gapBefore: 12 },
    { text: `Payload SHA-256: ${dossier.canonicalPayloadSha256}`, size: 8, gapBefore: 4 },
    { text: `Ed25519 Key ID: ${dossier.ed25519KeyId}`, size: 8 },
    { text: "4. RECENT AUDIT TIMELINE (MAX 12)", size: 10, bold: true, gapBefore: 12 },
  ];

  for (const row of p.recentAuditActions.slice(0, 12)) {
    lines.push({
      text: `${row.createdAt.slice(0, 19)} | [${row.severity}] ${row.action}`,
      size: 8,
    });
  }

  const buffer = buildPdfDocument(
    `Staff User 360 Dossier - ${p.account.handle || p.account.id}`,
    lines,
  );
  const sha = createHash("sha256").update(buffer).digest("hex");
  const wm = await stampForensicWatermark(admin.id, "ADMIN_USER_DOSSIER_360_PDF", sha, {
    targetUserId: p.account.id,
  });

  return {
    buffer,
    sha256: sha,
    watermarkCode: wm.code,
    filename: `ruvora-dossier-${p.account.handle || p.account.id.slice(0, 10)}.pdf`,
  };
}

// ============================================================================
// #11 Wallet Period-over-Period N vs N-1 Exact BigInt Delta (30d vs prev 30d)
// ============================================================================

export async function getWalletPeriodDelta(user: Pick<User, "id">): Promise<WalletPeriodDeltaView> {
  const now = new Date();
  const currentStart = new Date(now.getTime() - 30 * 86_400_000);
  const previousStart = new Date(now.getTime() - 60 * 86_400_000);

  const [curMoney, prevMoney, curRu, prevRu, curXpEntries, prevXpEntries, curQuestXp, prevQuestXp] =
    await Promise.all([
      db.ledgerEntry.aggregate({
        where: {
          accountId: `user:${user.id}`,
          createdAt: { gte: currentStart, lte: now },
        },
        _sum: { amountMinor: true },
      }),
      db.ledgerEntry.aggregate({
        where: {
          accountId: `user:${user.id}`,
          createdAt: { gte: previousStart, lt: currentStart },
        },
        _sum: { amountMinor: true },
      }),
      db.rewardUnit.aggregate({
        where: {
          userId: user.id,
          state: { in: ["VALIDATED", "CONSUMED"] },
          createdAt: { gte: currentStart, lte: now },
        },
        _sum: { amountMicros: true },
      }),
      db.rewardUnit.aggregate({
        where: {
          userId: user.id,
          state: { in: ["VALIDATED", "CONSUMED"] },
          createdAt: { gte: previousStart, lt: currentStart },
        },
        _sum: { amountMicros: true },
      }),
      db.xpEntry.aggregate({
        where: {
          userId: user.id,
          createdAt: { gte: currentStart, lte: now },
        },
        _sum: { amount: true },
      }),
      db.xpEntry.aggregate({
        where: {
          userId: user.id,
          createdAt: { gte: previousStart, lt: currentStart },
        },
        _sum: { amount: true },
      }),
      db.questClaim.aggregate({
        where: {
          userId: user.id,
          claimedAt: { gte: currentStart, lte: now },
        },
        _sum: { xpAwarded: true },
      }),
      db.questClaim.aggregate({
        where: {
          userId: user.id,
          claimedAt: { gte: previousStart, lt: currentStart },
        },
        _sum: { xpAwarded: true },
      }),
    ]);

  const curXp = BigInt((curXpEntries._sum.amount ?? 0) + (curQuestXp._sum.xpAwarded ?? 0));
  const prevXp = BigInt((prevXpEntries._sum.amount ?? 0) + (prevQuestXp._sum.xpAwarded ?? 0));

  return {
    windowDays: 30,
    currentRange: { start: currentStart.toISOString(), end: now.toISOString() },
    previousRange: { start: previousStart.toISOString(), end: currentStart.toISOString() },
    moneyNetMinor: computeExactPeriodDelta(
      curMoney._sum.amountMinor ?? 0n,
      prevMoney._sum.amountMinor ?? 0n,
    ),
    ruValidatedMicros: computeExactPeriodDelta(
      curRu._sum.amountMicros ?? 0n,
      prevRu._sum.amountMicros ?? 0n,
    ),
    xpEarned: computeExactPeriodDelta(curXp, prevXp),
  };
}
