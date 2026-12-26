import type { User } from "@prisma/client";
import { db, jsonValue, type Tx } from "../db";
import { AppError } from "../errors";
import { openSecret } from "./crypto";
import { deriveNetworkPrefix } from "./pass23-primitives";
import { ipMatchesAnyCidr, normalizeIpAddress } from "../../lib/pass23";
import {
  detectMixedScriptIdnHomoglyph,
  detectPayoutLookalike,
  evaluateTravelLockState,
  hostMatchesBlockedDomain,
  WITHDRAWAL_STRUCTURING_MAX_PER_HOUR,
  WITHDRAWAL_STRUCTURING_WINDOW_MS,
} from "../../lib/pass25";

// ============================================================================
// Acyclic Leaf Primitives for Pass 25 (zero imports from auth/payouts/pass22)
// ============================================================================

export function extractMemberAllowedCidrs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/**
 * Fail-closed check ensuring sensitive account mutations cannot proceed while
 * Travel / Vacation Vault Lock is active.
 */
export async function assertNotTravelLocked(
  user: Pick<User, "id" | "travelLockUntil" | "travelLockReason" | "travelLockLiftAt">,
  actionLabel: string,
  nowMs = Date.now(),
): Promise<void> {
  const state = evaluateTravelLockState(user, nowMs);
  if (!state.active) return;

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "TRAVEL_LOCK_ACTION_BLOCKED",
      targetId: user.id,
      details: jsonValue({
        blockedAction: actionLabel.slice(0, 64),
        lockedUntil: state.lockedUntil,
        liftScheduledAt: state.liftScheduledAt,
      }),
    },
  });

  throw new AppError(
    "ACCOUNT_TRAVEL_LOCKED",
    `Travel Vault Lock is active until ${state.liftScheduledAt ?? state.lockedUntil}. Sensitive changes are paused in read-only mode.`,
    403,
  );
}

/**
 * Checks a member's personal IP/CIDR allowlist during login.
 * Logs `MEMBER_IP_BLOCKED` on violation and returns `false` so the caller throws
 * a neutral `401 INVALID_CREDENTIALS` (zero account enumeration).
 */
export async function checkMemberIpAllowedForLogin(
  user: Pick<User, "id" | "memberAllowedCidrs">,
  ip: string | null | undefined,
): Promise<boolean> {
  const cidrs = extractMemberAllowedCidrs(user.memberAllowedCidrs);
  if (cidrs.length === 0) return true;
  if (ipMatchesAnyCidr(ip, cidrs)) return true;

  const normalized = normalizeIpAddress(ip)?.canonical ?? "unknown";
  await Promise.all([
    db.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEMBER_IP_BLOCKED",
        targetId: user.id,
        details: jsonValue({
          stage: "LOGIN",
          blockedIpPrefix: deriveNetworkPrefix(ip),
          configuredCount: cidrs.length,
        }),
      },
    }),
    db.riskEvent.create({
      data: {
        userId: user.id,
        kind: "MEMBER_IP_BLOCKED",
        detail: `Login blocked outside personal IP/CIDR allowlist (${normalized.slice(0, 32)})`,
      },
    }),
  ]);
  return false;
}

/**
 * Fail-closed enforcement of a member's personal IP/CIDR allowlist on authenticated API calls.
 */
export async function assertMemberIpAllowed(
  user: Pick<User, "id" | "memberAllowedCidrs">,
  ip: string | null | undefined,
): Promise<void> {
  const cidrs = extractMemberAllowedCidrs(user.memberAllowedCidrs);
  if (cidrs.length === 0) return;
  if (ipMatchesAnyCidr(ip, cidrs)) return;

  const normalized = normalizeIpAddress(ip)?.canonical ?? "unknown";
  await Promise.all([
    db.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEMBER_IP_BLOCKED",
        targetId: user.id,
        details: jsonValue({
          stage: "SESSION_API",
          blockedIpPrefix: deriveNetworkPrefix(ip),
          configuredCount: cidrs.length,
        }),
      },
    }),
    db.riskEvent.create({
      data: {
        userId: user.id,
        kind: "MEMBER_IP_BLOCKED",
        detail: `Authenticated request blocked outside personal IP/CIDR allowlist (${normalized.slice(0, 32)})`,
      },
    }),
  ]);
  throw new AppError(
    "MEMBER_IP_NOT_ALLOWED",
    "Your current network address is not included in your personal IP/CIDR allowlist.",
    403,
  );
}

/**
 * Rolling 60-minute withdrawal velocity/structuring check.
 */
export async function checkWithdrawalStructuring(
  txOrDb: Pick<Tx, "payoutRequest">,
  userId: string,
  now = new Date(),
): Promise<{
  allowed: boolean;
  recentCount: number;
  maxPerHour: number;
}> {
  const since = new Date(now.getTime() - WITHDRAWAL_STRUCTURING_WINDOW_MS);
  const recentCount = await txOrDb.payoutRequest.count({
    where: {
      userId,
      createdAt: { gte: since },
      state: { not: "REJECTED" },
    },
  });
  return {
    allowed: recentCount < WITHDRAWAL_STRUCTURING_MAX_PER_HOUR,
    recentCount,
    maxPerHour: WITHDRAWAL_STRUCTURING_MAX_PER_HOUR,
  };
}

/**
 * Durable blocked audit written directly on `db` outside any rolled-back transaction.
 */
export async function recordDurableStructuringBlock(
  userId: string,
  recentCount: number,
  amountMinor: bigint,
): Promise<void> {
  await Promise.all([
    db.auditLog.create({
      data: {
        actorId: userId,
        action: "WITHDRAWAL_STRUCTURING_BLOCKED",
        targetId: userId,
        details: jsonValue({
          recentCount60m: recentCount,
          maxPerHour: WITHDRAWAL_STRUCTURING_MAX_PER_HOUR,
          amountMinor: amountMinor.toString(),
        }),
      },
    }),
    db.riskEvent.create({
      data: {
        userId,
        kind: "WITHDRAWAL_STRUCTURING_BLOCKED",
        detail: `Blocked rapid withdrawal structuring attempt (${recentCount}/${WITHDRAWAL_STRUCTURING_MAX_PER_HOUR} in 60m).`,
      },
    }),
  ]);
}

/**
 * Inspects a candidate payout destination against the user's active saved destinations
 * to catch lookalike / typo / homoglyph substitution (Levenshtein <= 2).
 */
export async function inspectFirstPayLookalike(
  txOrDb: Pick<Tx, "savedPayoutDestination">,
  userId: string,
  candidateAccount: string,
  confirmLast4?: string | null,
) {
  const rows = await txOrDb.savedPayoutDestination.findMany({
    where: { userId, revokedAt: null },
    select: {
      id: true,
      label: true,
      accountMask: true,
      accountDigest: true,
      destinationCiphertext: true,
    },
    take: 20,
  });

  const savedPlain: {
    id: string;
    label: string;
    accountMask: string;
    plaintextAccount: string;
  }[] = [];

  for (const row of rows) {
    try {
      const opened = JSON.parse(
        openSecret(row.destinationCiphertext, `payout-dest:${userId}:${row.accountDigest}`),
      ) as { account?: string };
      if (typeof opened.account === "string" && opened.account.length >= 6) {
        savedPlain.push({
          id: row.id,
          label: row.label,
          accountMask: row.accountMask,
          plaintextAccount: opened.account,
        });
      }
    } catch {
      // Ignore unreadable legacy ciphertext safely
    }
  }

  const check = detectPayoutLookalike(candidateAccount, savedPlain);
  const confirmed =
    Boolean(confirmLast4) &&
    confirmLast4!.trim().toUpperCase() === check.requiredLast4.toUpperCase();

  return {
    ...check,
    blocked: check.isLookalike && !confirmed,
    confirmed,
  };
}

/**
 * Read-only lookup matching a hostname against admin-configured blocked domains.
 */
export async function findMatchingBlockedDomain(hostname: string): Promise<{
  domain: string;
  reason: string;
} | null> {
  const cleanHost = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!cleanHost) return null;
  const rows = await db.blockedDomain.findMany({
    select: { domain: true, reason: true },
    take: 500,
  });
  for (const row of rows) {
    if (hostMatchesBlockedDomain(cleanHost, row.domain)) {
      return row;
    }
  }
  return null;
}

/**
 * Fail-closed check rejecting mixed-script IDN homoglyph URLs (422 SUSPICIOUS_IDN_HOMOGLYPH)
 * and admin-blocked domains (422 DOMAIN_BLOCKED_BY_POLICY).
 */
export async function assertUrlNotBlockedOrHomoglyph(
  rawUrl: string,
  actorId?: string | null,
): Promise<void> {
  const idn = detectMixedScriptIdnHomoglyph(rawUrl);
  if (idn.suspicious) {
    if (actorId) {
      await db.auditLog.create({
        data: {
          actorId,
          action: "URL_IDN_HOMOGLYPH_BLOCKED",
          targetId: actorId,
          details: jsonValue({
            reason: idn.reason,
            scripts: idn.scripts,
          }),
        },
      });
    }
    throw new AppError(
      "SUSPICIOUS_IDN_HOMOGLYPH",
      "This URL contains mixed-script IDN homoglyph characters and was blocked for security.",
      422,
    );
  }

  let hostname = "";
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return;
  }
  const blocked = await findMatchingBlockedDomain(hostname);
  if (blocked) {
    if (actorId) {
      await db.auditLog.create({
        data: {
          actorId,
          action: "URL_BLOCKED_DOMAIN_REJECTED",
          targetId: blocked.domain,
          details: jsonValue({
            blockedDomain: blocked.domain,
          }),
        },
      });
    }
    throw new AppError(
      "DOMAIN_BLOCKED_BY_POLICY",
      `Links targeting ${blocked.domain} are blocked by platform security policy.`,
      422,
    );
  }
}
