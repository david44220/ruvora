import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { atomic, db, jsonValue } from "./db";
import { AppError, assert } from "./errors";
import { createSession, limitRate, publicUser, requireRole } from "./auth";
import { appOrigin, isDevelopment } from "./environment";
import { getCreatorReliability } from "./risk";
import { requireFreshMfa } from "./security/mfa";
import { openSecret, secretDigest } from "./security/crypto";
import { verifyTotp } from "./security/totp";
import { queueSecurityMail } from "./security/email";
import { signCanonicalPayload } from "./security/ed25519";
import {
  createDeviceStepUpChallengeTx,
  deriveDeviceFingerprint,
  extractAdminAllowedCidrs,
  summarizeUserAgent,
  triggerCanaryHoneytokenTrip,
  verifyDeviceChallengeCode,
} from "./security/pass23-primitives";
import { getWithdrawalGuard, listSavedPayoutDestinations } from "./pass22";
import { escapeIcsText, formatUtcIcsDate } from "../lib/ics";
import { canonicalizeJson } from "../lib/pass18";
import { computePayoutCooldownState, CREDENTIAL_CHANGE_AUDIT_ACTIONS } from "../lib/pass20";
import {
  adminIpAllowlistSchema,
  CREATOR_PERFORMANCE_ATTESTATION_SCHEMA,
  deviceChallengeVerifySchema,
  deviceStepUpPolicySchema,
  forensicWatermarkCodeSchema,
  ipMatchesAnyCidr,
  normalizeIpAddress,
  parseCidr,
  POL_MERKLE_SUM_SCHEMA,
  type CanonicalCreatorPerformancePayload,
  type CanonicalProofOfLiabilitiesPayload,
  type EmergencyAlertInspection,
  type ForensicWatermarkLookupResult,
  type MerkleSumStep,
  type PublicProofOfLiabilitiesRoot,
  type SignedCreatorPerformanceEnvelope,
  type SignedProofOfLiabilitiesEnvelope,
  type TrustedDeviceItem,
} from "../lib/pass23";

export { createDeviceStepUpChallengeTx, triggerCanaryHoneytokenTrip as handleCanaryHoneytokenTrip };

function sha256Prefixed(prefixByte: number, text: string): string {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([prefixByte]), Buffer.from(text, "utf8")]))
    .digest("hex");
}

// ============================================================================
// #2 Forensic Export Watermark Admin Attribution Lookup
// ============================================================================

export async function adminLookupForensicWatermark(
  admin: User,
  rawCode: string,
): Promise<ForensicWatermarkLookupResult> {
  requireRole(admin, "ADMIN");
  const code = forensicWatermarkCodeSchema.parse(rawCode);
  const row = await db.forensicExportWatermark.findUnique({
    where: { code },
    include: {
      user: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          roles: true,
        },
      },
    },
  });
  if (!row) {
    return { found: false, watermark: null };
  }
  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "FORENSIC_WATERMARK_LOOKED_UP",
      targetId: row.id,
      details: jsonValue({ code: row.code, exportKind: row.exportKind, subjectUserId: row.userId }),
    },
  });
  return {
    found: true,
    watermark: {
      code: row.code,
      exportKind: row.exportKind,
      artifactSha256: row.artifactSha256,
      createdAt: row.createdAt.toISOString(),
      actorId: row.user.id,
      actorHandle: row.user.handle,
      actorDisplayName: row.user.displayName,
      actorRoles: row.user.roles,
      metadata:
        row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : null,
    },
  };
}

// ============================================================================
// #3 Admin IP/CIDR Allowlist with Fail-Closed Anti-Self-Lockout Guard (422)
// ============================================================================

export async function getAdminIpAllowlist(admin: User, currentIp: string | null | undefined) {
  requireRole(admin, "ADMIN");
  const loaded = await db.user.findUniqueOrThrow({
    where: { id: admin.id },
    select: { adminAllowedCidrs: true },
  });
  const cidrs = extractAdminAllowedCidrs(loaded.adminAllowedCidrs);
  const currentNormalized = normalizeIpAddress(currentIp)?.canonical ?? "127.0.0.1";
  return {
    cidrs,
    currentIp: currentNormalized,
    currentIpMatches: ipMatchesAnyCidr(currentIp, cidrs),
  };
}

export async function updateAdminIpAllowlist(
  admin: User,
  token: string | undefined,
  currentIp: string | null | undefined,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  const parsed = adminIpAllowlistSchema.parse(input);

  const canonicalCidrs: string[] = [];
  for (const raw of parsed.cidrs) {
    const c = parseCidr(raw);
    assert(c, "INVALID_CIDR", `Invalid IPv4/IPv6 CIDR entry: ${raw}`, 400);
    if (!canonicalCidrs.includes(c.canonical)) {
      canonicalCidrs.push(c.canonical);
    }
  }

  // Anti-Self-Lockout Guard (422): refuse saving a non-empty allowlist that blocks the calling admin's IP!
  if (canonicalCidrs.length > 0) {
    assert(
      ipMatchesAnyCidr(currentIp, canonicalCidrs),
      "ADMIN_CIDR_SELF_LOCKOUT",
      "The new IP/CIDR allowlist must include your current IP address to prevent administrator self-lockout.",
      422,
    );
  }

  return atomic(async (tx) => {
    await tx.user.update({
      where: { id: admin.id },
      data: {
        adminAllowedCidrs: canonicalCidrs.length > 0 ? jsonValue(canonicalCidrs) : undefined,
      },
    });
    if (canonicalCidrs.length === 0) {
      await tx.$executeRaw`UPDATE "User" SET "adminAllowedCidrs" = NULL WHERE "id" = ${admin.id}`;
    }
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ADMIN_IP_ALLOWLIST_UPDATED",
        targetId: admin.id,
        details: jsonValue({
          cidrsCount: canonicalCidrs.length,
          reason: parsed.reason,
        }),
      },
    });
    return {
      cidrs: canonicalCidrs,
      currentIp: normalizeIpAddress(currentIp)?.canonical ?? "127.0.0.1",
      currentIpMatches: true,
    };
  });
}

// ============================================================================
// #4 New-Device Step-Up Challenge & Trusted Devices
// ============================================================================

export async function getDeviceStepUpOverview(
  user: User,
  currentIp?: string | null,
  currentUa?: string | null,
) {
  const currentFp = deriveDeviceFingerprint(currentUa, currentIp);
  const [loaded, devices] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { requireNewDeviceStepUp: true },
    }),
    db.trustedDevice.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { lastSeenAt: "desc" },
      take: 25,
    }),
  ]);
  return {
    requireNewDeviceStepUp: loaded.requireNewDeviceStepUp,
    devices: devices.map((d): TrustedDeviceItem => ({
      id: d.id,
      label: d.label,
      lastSeenAt: d.lastSeenAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
      current: d.deviceFingerprint === currentFp,
    })),
  };
}

export async function updateDeviceStepUpPolicy(
  user: User,
  input: unknown,
  currentIp?: string | null,
  currentUa?: string | null,
) {
  const value = deviceStepUpPolicySchema.parse(input);
  const currentFp = deriveDeviceFingerprint(currentUa, currentIp);
  const currentLabel = summarizeUserAgent(currentUa);

  return atomic(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { requireNewDeviceStepUp: value.requireNewDeviceStepUp },
    });

    // When enabling New-Device Step-Up, automatically trust the current authenticated device
    // so the user does not lock out their own active browser!
    if (value.requireNewDeviceStepUp) {
      await tx.trustedDevice.upsert({
        where: { userId_deviceFingerprint: { userId: user.id, deviceFingerprint: currentFp } },
        update: { revokedAt: null, lastSeenAt: new Date(), label: currentLabel },
        create: {
          userId: user.id,
          deviceFingerprint: currentFp,
          label: currentLabel,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DEVICE_STEPUP_POLICY_UPDATED",
        targetId: user.id,
        details: jsonValue({ requireNewDeviceStepUp: value.requireNewDeviceStepUp }),
      },
    });
    return { requireNewDeviceStepUp: value.requireNewDeviceStepUp };
  });
}

export async function revokeTrustedDevice(user: User, deviceId: string) {
  const id = z.string().trim().min(4).max(80).parse(deviceId);
  return atomic(async (tx) => {
    const existing = await tx.trustedDevice.findFirst({
      where: { id, userId: user.id, revokedAt: null },
    });
    assert(existing, "NOT_FOUND", "Trusted device not found.", 404);
    await tx.trustedDevice.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "TRUSTED_DEVICE_REVOKED",
        targetId: existing.id,
        details: jsonValue({ label: existing.label }),
      },
    });
    return { revoked: true, id: existing.id };
  });
}

export async function verifyDeviceStepUpChallenge(
  input: unknown,
  ip: string | null | undefined,
  userAgent: string | null | undefined,
) {
  const value = deviceChallengeVerifySchema.parse(input);
  if (ip) await limitRate("device-challenge-ip", ip, 30, 900);

  const tokenHash = secretDigest(value.challengeToken);
  const now = new Date();

  const existing = await db.deviceStepUpChallenge.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  assert(
    existing &&
      !existing.consumedAt &&
      !existing.revokedAt &&
      existing.expiresAt > now &&
      !existing.user.suspended &&
      (isDevelopment() || !existing.user.isDemo),
    "DEVICE_CHALLENGE_INVALID",
    "This device verification challenge is invalid, expired, or has been revoked.",
    401,
  );

  // Verify either 6-digit Email OTP or user's TOTP secret
  let verified = false;
  let totpCounterToPersist: bigint | null = null;

  if (value.method === "TOTP") {
    const mfa = await db.mfaCredential.findUnique({ where: { userId: existing.userId } });
    if (mfa) {
      const secret = openSecret(mfa.secretCiphertext, `mfa:${existing.userId}`);
      const acceptedCounter = verifyTotp(secret, value.code, mfa.lastAcceptedCounter);
      if (acceptedCounter !== null) {
        verified = true;
        totpCounterToPersist = acceptedCounter;
      }
    }
  } else {
    verified = verifyDeviceChallengeCode(existing.id, value.code, existing.codeHash);
  }

  if (!verified) {
    const nextAttempts = existing.attempts + 1;
    const exhausted = nextAttempts >= existing.maxAttempts;
    await db.deviceStepUpChallenge.update({
      where: { id: existing.id },
      data: {
        attempts: nextAttempts,
        ...(exhausted ? { revokedAt: now } : {}),
      },
    });
    if (exhausted) {
      await atomic(async (tx) => {
        await tx.session.deleteMany({ where: { userId: existing.userId } });
        await tx.auditLog.create({
          data: {
            actorId: existing.userId,
            action: "DEVICE_CHALLENGE_LOCKED_OUT",
            targetId: existing.id,
            details: jsonValue({ attempts: nextAttempts, deviceLabel: existing.deviceLabel }),
          },
        });
      });
      throw new AppError(
        "DEVICE_CHALLENGE_LOCKED",
        "Too many incorrect verification codes. Challenge revoked and active sessions terminated.",
        401,
      );
    }
    throw new AppError("DEVICE_CHALLENGE_CODE_INVALID", "Verification code is incorrect.", 401);
  }

  return atomic(async (tx) => {
    const locked = await tx.deviceStepUpChallenge.findUnique({
      where: { id: existing.id },
      include: { user: true },
    });
    assert(
      locked && !locked.consumedAt && !locked.revokedAt && locked.expiresAt > new Date(),
      "DEVICE_CHALLENGE_INVALID",
      "This device verification challenge is invalid or already used.",
      401,
    );
    await tx.deviceStepUpChallenge.update({
      where: { id: locked.id },
      data: { consumedAt: new Date() },
    });
    if (totpCounterToPersist !== null) {
      await tx.mfaCredential.update({
        where: { userId: locked.userId },
        data: { lastAcceptedCounter: totpCounterToPersist },
      });
    }
    await tx.trustedDevice.upsert({
      where: {
        userId_deviceFingerprint: {
          userId: locked.userId,
          deviceFingerprint: locked.deviceFingerprint,
        },
      },
      update: { revokedAt: null, lastSeenAt: new Date(), label: locked.deviceLabel },
      create: {
        userId: locked.userId,
        deviceFingerprint: locked.deviceFingerprint,
        label: locked.deviceLabel,
      },
    });
    const session = await createSession(tx, locked.userId, {
      userAgent: userAgent ?? null,
      maxConcurrentSessions: locked.user.maxConcurrentSessions,
    });
    await tx.auditLog.create({
      data: {
        actorId: locked.userId,
        action: "NEW_DEVICE_CHALLENGE_VERIFIED",
        targetId: locked.id,
        details: jsonValue({ method: value.method, deviceLabel: locked.deviceLabel }),
      },
    });
    return {
      user: publicUser(locked.user),
      session,
    };
  });
}

// ============================================================================
// #5 Safe-GET "Not Me" Emergency Lock (Zero Mutation on GET, Explicit POST)
// ============================================================================

export async function inspectEmergencyActionToken(
  rawToken: string,
): Promise<EmergencyAlertInspection> {
  const cleaned = rawToken.trim();
  if (cleaned.length < 16 || cleaned.length > 160) {
    return {
      valid: false,
      expired: false,
      consumed: false,
      triggerEvent: null,
      issuedAt: null,
      expiresAt: null,
    };
  }
  const row = await db.emergencyActionToken.findUnique({
    where: { tokenHash: secretDigest(cleaned) },
    select: { triggerEvent: true, createdAt: true, expiresAt: true, consumedAt: true },
  });
  if (!row) {
    return {
      valid: false,
      expired: false,
      consumed: false,
      triggerEvent: null,
      issuedAt: null,
      expiresAt: null,
    };
  }
  const expired = row.expiresAt <= new Date();
  const consumed = Boolean(row.consumedAt);
  return {
    valid: !expired && !consumed,
    expired,
    consumed,
    triggerEvent: row.triggerEvent,
    issuedAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function executeEmergencyNotMeLock(rawToken: string, ip?: string | null) {
  if (ip) await limitRate("emergency-not-me-ip", ip, 15, 900);
  const cleaned = z.string().trim().min(16).max(160).parse(rawToken);
  const tokenHash = secretDigest(cleaned);
  const now = new Date();

  return atomic(async (tx) => {
    const row = await tx.emergencyActionToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    assert(
      row && !row.consumedAt && row.expiresAt > now,
      "EMERGENCY_TOKEN_INVALID",
      "This emergency security link has expired or was already used.",
      400,
    );

    await tx.emergencyActionToken.update({
      where: { id: row.id },
      data: { consumedAt: now },
    });

    // Lock account, freeze withdrawals, revoke 100% of active sessions & cancel any pending 24h relaxation!
    await tx.user.update({
      where: { id: row.userId },
      data: { suspended: true, economicHold: true },
    });
    const revoked = await tx.session.deleteMany({ where: { userId: row.userId } });
    await tx.withdrawalGuard.updateMany({
      where: { userId: row.userId },
      data: { pendingRelaxation: jsonValue(null), pendingEffectiveAt: null },
    });
    await tx.$executeRaw`UPDATE "WithdrawalGuard" SET "pendingRelaxation" = NULL WHERE "userId" = ${row.userId}`;

    await queueSecurityMail(tx, row.user, "ACCOUNT_PANIC_LOCKED", {
      url: `${appOrigin()}/status`,
      lockedAt: now.toISOString(),
    });
    await tx.auditLog.create({
      data: {
        actorId: row.userId,
        action: "ACCOUNT_PANIC_LOCKED",
        targetId: row.userId,
        details: jsonValue({
          viaNotMeLink: true,
          triggerEvent: row.triggerEvent,
          revokedSessions: revoked.count,
        }),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: row.userId,
        action: "EMERGENCY_NOT_ME_LOCK_EXECUTED",
        targetId: row.id,
        details: jsonValue({
          triggerEvent: row.triggerEvent,
          revokedSessions: revoked.count,
        }),
      },
    });

    return {
      locked: true,
      revokedSessions: revoked.count,
      triggerEvent: row.triggerEvent,
    };
  });
}

// ============================================================================
// #6 Proof of Liabilities — Privacy-Preserving Merkle-Sum Tree (BigInt)
// ============================================================================

interface PolLeafInput {
  userId: string;
  accountCommitment: string;
  balanceMinor: bigint;
}

interface MerkleSumNode {
  hash: string;
  sum: bigint;
}

function derivePolCommitment(userId: string): string {
  const salt = process.env.SECURITY_ENCRYPTION_KEY ?? "ruvora-dev-pol-salt";
  return createHash("sha256").update(`ruvora:pol:v1:${salt}:${userId}`).digest("hex");
}

async function loadNonNegativeUserLiabilities(): Promise<PolLeafInput[]> {
  const grouped = await db.ledgerEntry.groupBy({
    by: ["accountId"],
    where: {
      accountId: { startsWith: "user:" },
    },
    _sum: { amountMinor: true },
  });

  const rows: PolLeafInput[] = [];
  for (const g of grouped) {
    const userId = g.accountId.slice("user:".length);
    const bal = g._sum?.amountMinor ?? 0n;
    // Clamp strictly >= 0n for liability tree (user payable balances are always >= 0n)
    const safeBal = bal > 0n ? bal : 0n;
    rows.push({
      userId,
      accountCommitment: derivePolCommitment(userId),
      balanceMinor: safeBal,
    });
  }
  rows.sort((a, b) => a.accountCommitment.localeCompare(b.accountCommitment));
  return rows;
}

function buildMerkleSumLevels(leaves: readonly PolLeafInput[]): MerkleSumNode[][] {
  if (leaves.length === 0) {
    return [[{ hash: sha256Prefixed(0x00, "empty-pol:0"), sum: 0n }]];
  }
  const level0: MerkleSumNode[] = leaves.map((leaf) => ({
    hash: sha256Prefixed(0x00, `${leaf.accountCommitment}:${leaf.balanceMinor.toString()}`),
    sum: leaf.balanceMinor,
  }));
  const levels: MerkleSumNode[][] = [level0];
  let current = level0;
  while (current.length > 1) {
    const next: MerkleSumNode[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i]!;
      const right = current[i + 1];
      if (!right) {
        next.push(left);
      } else {
        const sum = left.sum + right.sum;
        const hash = sha256Prefixed(
          0x01,
          `${left.hash}|${left.sum.toString()}|${right.hash}|${right.sum.toString()}`,
        );
        next.push({ hash, sum });
      }
    }
    levels.push(next);
    current = next;
  }
  return levels;
}

export async function getPublicProofOfLiabilitiesRoot(): Promise<PublicProofOfLiabilitiesRoot> {
  const leaves = await loadNonNegativeUserLiabilities();
  const levels = buildMerkleSumLevels(leaves);
  const root = levels[levels.length - 1]![0]!;
  return {
    schema: "ruvora.pol_root.v1",
    issuedAt: new Date().toISOString(),
    currency: "EUR",
    algorithm: "MERKLE_SUM_SHA256_BIGINT_V1",
    rootHash: root.hash,
    totalLiabilitiesMinor: root.sum.toString(),
    includedAccountsCount: leaves.length,
    zeroPiiGuarantee: true,
  };
}

export async function exportPersonalProofOfLiabilities(user: User): Promise<{
  envelope: SignedProofOfLiabilitiesEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
}> {
  const leaves = await loadNonNegativeUserLiabilities();
  const userCommitment = derivePolCommitment(user.id);
  let idx = leaves.findIndex((l) => l.userId === user.id);

  // If the authenticated user has 0 ledger entries yet, include their 0n leaf deterministically
  const workingLeaves = [...leaves];
  if (idx < 0) {
    workingLeaves.push({
      userId: user.id,
      accountCommitment: userCommitment,
      balanceMinor: 0n,
    });
    workingLeaves.sort((a, b) => a.accountCommitment.localeCompare(b.accountCommitment));
    idx = workingLeaves.findIndex((l) => l.userId === user.id);
  }

  const levels = buildMerkleSumLevels(workingLeaves);
  const root = levels[levels.length - 1]![0]!;
  const myLeaf = workingLeaves[idx]!;
  const leafHash = levels[0]![idx]!.hash;

  const steps: MerkleSumStep[] = [];
  let cursor = idx;
  for (let depth = 0; depth < levels.length - 1; depth += 1) {
    const level = levels[depth]!;
    const isRight = cursor % 2 === 1;
    const siblingIdx = isRight ? cursor - 1 : cursor + 1;
    if (siblingIdx >= 0 && siblingIdx < level.length) {
      const sib = level[siblingIdx]!;
      steps.push({
        position: isRight ? "left" : "right",
        siblingHash: sib.hash,
        siblingSumMinor: sib.sum.toString(),
      });
    }
    cursor = Math.floor(cursor / 2);
  }

  const accountPseudonym = `ruv-pol-${createHash("sha256").update(`pol-pseudo:${user.id}`).digest("hex").slice(0, 16)}`;
  const payload: CanonicalProofOfLiabilitiesPayload = {
    schema: POL_MERKLE_SUM_SCHEMA,
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    currency: "EUR",
    algorithm: "MERKLE_SUM_SHA256_BIGINT_V1",
    accountPseudonym,
    accountCommitment: myLeaf.accountCommitment,
    leafIndex: idx,
    leafBalanceMinor: myLeaf.balanceMinor.toString(),
    leafHash,
    rootHash: root.hash,
    totalLiabilitiesMinor: root.sum.toString(),
    includedAccountsCount: workingLeaves.length,
    steps,
    zeroPiiGuarantee: true,
    privacyNotice:
      "Each sibling node carries only a salted SHA-256 commitment and subtree sum; no other member balance or identity is disclosed.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);
  const envelope: SignedProofOfLiabilitiesEnvelope = {
    schema: POL_MERKLE_SUM_SCHEMA,
    canonicalPayloadSha256,
    signature,
    payload,
  };
  return {
    envelope,
    body: JSON.stringify(envelope, null, 2),
    filename: `ruvora-proof-of-liabilities-${accountPseudonym}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
  };
}

// ============================================================================
// #7 RFC 5545 Security & Withdrawal Guard Unlock Calendar (.ics)
// ============================================================================

export async function exportSecurityGuardUnlockIcs(user: User): Promise<{
  ics: string;
  filename: string;
  eventsCount: number;
}> {
  const [guard, destinations, recentCredChange] = await Promise.all([
    getWithdrawalGuard(user),
    listSavedPayoutDestinations(user),
    db.auditLog.findFirst({
      where: {
        actorId: user.id,
        action: { in: [...CREDENTIAL_CHANGE_AUDIT_ACTIONS] },
      },
      orderBy: { createdAt: "desc" },
      select: { action: true, createdAt: true },
    }),
  ]);
  const cooldown = computePayoutCooldownState(recentCredChange);

  const now = new Date();
  const isFr = user.locale === "fr";
  const events: {
    uid: string;
    title: string;
    description: string;
    startAt: string;
    url?: string;
  }[] = [];

  if (guard.pendingEffectiveAt && new Date(guard.pendingEffectiveAt) > now) {
    events.push({
      uid: `guard-ratchet-${user.id.slice(0, 8)}-${Date.parse(guard.pendingEffectiveAt)}`,
      title: isFr
        ? "Ruvora — Fin du verrou bancaire 24 h (Garde-Fou Retraits)"
        : "Ruvora — Withdrawal Guard 24h Banking Ratchet Unlock",
      description: isFr
        ? "L'assouplissement demandé sur votre Garde-Fou Retraits devient actif à cette heure UTC (aucun IBAN inclus)."
        : "Your scheduled Withdrawal Guard relaxation activates at this UTC time (zero IBAN/PII included).",
      startAt: guard.pendingEffectiveAt,
      url: `${appOrigin()}/app/wallet?tab=payouts`,
    });
  }

  for (const dest of destinations) {
    if (!dest.active && new Date(dest.quarantineEndsAt) > now) {
      events.push({
        uid: `dest-quarantine-${dest.id}`,
        title: isFr
          ? `Ruvora — Fin quarantaine 24 h (${dest.label})`
          : `Ruvora — Payout Destination 24h Quarantine Ends (${dest.label})`,
        description: isFr
          ? `Destination enregistrée (${dest.label}) prête pour les retraits après 24 h de quarantaine de sécurité.`
          : `Saved payout destination (${dest.label}) unlocks after mandatory 24-hour security quarantine.`,
        startAt: dest.quarantineEndsAt,
        url: `${appOrigin()}/app/wallet?tab=payouts`,
      });
    }
  }

  if (cooldown.active && cooldown.endsAtIso) {
    events.push({
      uid: `ato-cooldown-${user.id.slice(0, 8)}-${Date.parse(cooldown.endsAtIso)}`,
      title: isFr
        ? "Ruvora — Fin du verrou Anti-ATO 60 min (Retraits)"
        : "Ruvora — 60-Min Anti-ATO Payout Cooldown Ends",
      description: isFr
        ? "La fenêtre de protection post-changement d'identifiants se termine à cette heure UTC."
        : "Post-credential-change payout protection window concludes at this UTC time.",
      startAt: cooldown.endsAtIso,
      url: `${appOrigin()}/app/wallet?tab=payouts`,
    });
  }

  // Always include a clean status anchor event if zero pending timers exist so RFC 5545 calendar is valid
  if (events.length === 0) {
    events.push({
      uid: `guard-status-${user.id.slice(0, 8)}-${now.getTime()}`,
      title: isFr
        ? "Ruvora — Aucun verrou temporaire en attente"
        : "Ruvora — No Pending Security Unlock Timers",
      description: isFr
        ? "Votre Garde-Fou Retraits et vos destinations n'ont aucune échéance en attente."
        : "Your Withdrawal Guard and saved payout destinations currently have no pending unlock timers.",
      startAt: now.toISOString(),
      url: `${appOrigin()}/app/wallet?tab=payouts`,
    });
  }

  const calName = isFr ? "Ruvora Sécurité & Garde-Fou" : "Ruvora Security & Guard Unlocks";
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ruvora//Zero-Trust Security Unlocks//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  for (const ev of events) {
    const start = new Date(ev.startAt);
    const end = new Date(start.getTime() + 15 * 60_000);
    const safeUid = ev.uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    lines.push(
      "BEGIN:VEVENT",
      `UID:ruvora-sec-${safeUid}@ruvora.app`,
      `DTSTAMP:${formatUtcIcsDate(now)}`,
      `DTSTART:${formatUtcIcsDate(start)}`,
      `DTEND:${formatUtcIcsDate(end)}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      ...(ev.url ? [`URL:${ev.url}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");

  return {
    ics: `${lines.join("\r\n")}\r\n`,
    filename: "ruvora-security-unlocks.ics",
    eventsCount: events.length,
  };
}

// ============================================================================
// #8 Signed Creator Performance Attestation (0 EUR / 0 RU, Zero Private PII)
// ============================================================================

export async function exportCreatorPerformanceAttestation(user: User): Promise<{
  envelope: SignedCreatorPerformanceEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
}> {
  const [loaded, latestAudience, linkClicks, qualifiedSessions, xpAgg, questXpAgg] =
    await Promise.all([
      db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          id: true,
          handle: true,
          followers: true,
          audienceStatus: true,
          audienceVerifiedPlatform: true,
          emailVerifiedAt: true,
        },
      }),
      db.audienceVerificationSnapshot.findFirst({
        where: { userId: user.id },
        orderBy: { verifiedAt: "desc" },
        select: { declaredFollowers: true, platform: true },
      }),
      db.profileLinkClick.count({ where: { userId: user.id } }),
      db.attributionContext.count({ where: { creatorId: user.id } }),
      db.xpEntry.aggregate({ where: { userId: user.id }, _sum: { amount: true } }),
      db.questClaim.aggregate({ where: { userId: user.id }, _sum: { xpAwarded: true } }),
    ]);

  const reliability = await getCreatorReliability(db, loaded);
  const totalReviewed =
    reliability.validatedCount + reliability.rejectedCount + reliability.reversedCount;
  const validationRatePct =
    totalReviewed > 0 ? Math.round((reliability.validatedCount / totalReviewed) * 1000) / 10 : 0;
  const accountPseudonym = `ruv-perf-${createHash("sha256").update(`perf-att:${user.id}`).digest("hex").slice(0, 16)}`;
  const isVerifiedAudience = loaded.audienceStatus === "VERIFIED";

  const payload: CanonicalCreatorPerformancePayload = {
    schema: CREATOR_PERFORMANCE_ATTESTATION_SCHEMA,
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    creatorHandle: loaded.handle ?? null,
    accountPseudonym,
    trustScore: reliability.reliabilityScore,
    verifiedAudienceFollowers: isVerifiedAudience
      ? (latestAudience?.declaredFollowers ?? loaded.followers)
      : 0,
    verifiedAudiencePlatform: isVerifiedAudience
      ? (latestAudience?.platform ?? loaded.audienceVerifiedPlatform ?? null)
      : null,
    totalTrackedClicks: linkClicks,
    qualifiedSessions,
    validatedActivitiesCount: reliability.validatedCount,
    validationRatePct,
    xpTotal: (xpAgg._sum.amount ?? 0) + (questXpAgg._sum.xpAwarded ?? 0),
    zeroEurDisclosureGuarantee: true,
    zeroPiiGuarantee: true,
    disclaimer:
      "Cryptographically signed creator engagement & trust attestation. Discloses zero EUR balances, zero Reward Units, and zero personal contact PII.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);
  const envelope: SignedCreatorPerformanceEnvelope = {
    schema: CREATOR_PERFORMANCE_ATTESTATION_SCHEMA,
    canonicalPayloadSha256,
    signature,
    payload,
  };

  return {
    envelope,
    body: JSON.stringify(envelope, null, 2),
    filename: `ruvora-creator-performance-${loaded.handle ?? accountPseudonym}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
  };
}

// ============================================================================
// #9 Sequential Prev/Next Public Navigation Helpers (/offers/[id], /events/[slug])
// ============================================================================

export async function getAdjacentPublicOffers(currentId: string): Promise<{
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
}> {
  const list = await db.campaign.findMany({
    where: { state: "ACTIVE" },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, name: true },
    take: 80,
  });
  const idx = list.findIndex((c) => c.id === currentId);
  if (idx < 0) return { prev: null, next: null };
  const prevRow = idx > 0 ? list[idx - 1] : null;
  const nextRow = idx < list.length - 1 ? list[idx + 1] : null;
  return {
    prev: prevRow ? { id: prevRow.id, title: prevRow.name } : null,
    next: nextRow ? { id: nextRow.id, title: nextRow.name } : null,
  };
}

export async function getAdjacentPublicEvents(currentSlug: string): Promise<{
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
}> {
  const list = await db.event.findMany({
    where: { state: { in: ["ACTIVE", "OPEN", "CLOSED", "SETTLED"] } },
    orderBy: [{ startAt: "desc" }, { slug: "asc" }],
    select: { slug: true, title: true },
    take: 80,
  });
  const idx = list.findIndex((e) => e.slug === currentSlug);
  if (idx < 0) return { prev: null, next: null };
  const prevRow = idx > 0 ? list[idx - 1] : null;
  const nextRow = idx < list.length - 1 ? list[idx + 1] : null;
  return {
    prev: prevRow ? { slug: prevRow.slug, title: prevRow.title } : null,
    next: nextRow ? { slug: nextRow.slug, title: nextRow.title } : null,
  };
}
