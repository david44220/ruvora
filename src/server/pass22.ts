import { createHash, createHmac, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import {
  PAYOUT_DESTINATION_QUARANTINE_MS,
  VIEW_KEY_PREFIX,
  WITHDRAWAL_GUARD_RATCHET_MS,
  antiPhishingPhraseSchema,
  evaluateWithdrawalGuardForPayout,
  formatMerkleLeafCanonical,
  isGuardRelaxation,
  savedDestinationCreateSchema,
  sessionPolicySchema,
  watchOnlyViewKeyCreateSchema,
  withdrawalGuardInputSchema,
  type MerkleLeafRecord,
  type MerkleProofStep,
  type NormalizedWithdrawalGuard,
  type SavedDestinationView,
  type SessionPolicyView,
  type SignedMerkleCheckpointEnvelope,
  type SignedMerkleProofEnvelope,
  type SignedViewKeyPortfolioEnvelope,
  type WatchOnlyViewKeyItem,
  type WithdrawalGuardView,
} from "../lib/pass22";
import { canonicalizeJson } from "../lib/pass18";
import { atomic, db, jsonValue, type Tx } from "./db";
import { AppError, assert } from "./errors";
import { sealSecret, secretDigest, validateEncryptionKey } from "./security/crypto";
import { signCanonicalPayload } from "./security/ed25519";
import { verifyPassword } from "./security/password";
import { notifyUser } from "./notifications";
import { queueSecurityMail } from "./security/email";
import {
  assertPasswordNotRecentlyUsed,
  computePasswordHistoryDigest,
  enforceSessionConcurrencyFifo,
  maskAntiPhishingPhrase,
  maskPayoutAccount,
  openUserAntiPhishingPhrase,
  recordPasswordHistory,
  userAgentDigest,
} from "./security/pass22-primitives";
import {
  issueEmergencyActionTokenTx,
  triggerCanaryHoneytokenTrip,
} from "./security/pass23-primitives";
import { assertNotTravelLocked, inspectFirstPayLookalike } from "./security/pass25-primitives";

export {
  assertPasswordNotRecentlyUsed,
  computePasswordHistoryDigest,
  enforceSessionConcurrencyFifo,
  openUserAntiPhishingPhrase,
  recordPasswordHistory,
  userAgentDigest,
};

// ============================================================================
// #1 Personal Anti-Phishing Phrase (AES-256-GCM, prefixed "ap1:")
// ============================================================================

export async function getAntiPhishingStatus(user: Pick<User, "id">) {
  const row = await db.user.findUnique({
    where: { id: user.id },
    select: { antiPhishingCiphertext: true },
  });
  const opened = openUserAntiPhishingPhrase(user.id, row?.antiPhishingCiphertext);
  return {
    configured: Boolean(opened),
    maskedPreview: opened ? maskAntiPhishingPhrase(opened) : null,
  };
}

export async function setAntiPhishingPhrase(user: User, input: unknown) {
  const value = antiPhishingPhraseSchema.parse(input);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert(
    await verifyPassword(value.currentPassword, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );
  const sealed = `ap1:${sealSecret(value.phrase, `anti-phishing:${user.id}`)}`;
  return atomic(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { antiPhishingCiphertext: sealed },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ANTI_PHISHING_PHRASE_UPDATED",
        targetId: user.id,
        details: { length: value.phrase.length },
      },
    });
    return {
      configured: true,
      maskedPreview: maskAntiPhishingPhrase(value.phrase),
    };
  });
}

export async function clearAntiPhishingPhrase(user: User, input: unknown) {
  const raw = input && typeof input === "object" ? (input as { currentPassword?: unknown }) : {};
  const password = typeof raw.currentPassword === "string" ? raw.currentPassword : "";
  assert(
    password.length >= 12 && password.length <= 128,
    "VALIDATION_ERROR",
    "Password required.",
    400,
  );
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert(
    await verifyPassword(password, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );
  return atomic(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { antiPhishingCiphertext: null },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ANTI_PHISHING_PHRASE_CLEARED",
        targetId: user.id,
        details: {},
      },
    });
    return { configured: false, maskedPreview: null };
  });
}

// ============================================================================
// #3 Session Policy: Max Concurrent Sessions (1..10 FIFO) & Strict UA Binding
// ============================================================================

export async function getSessionPolicy(user: Pick<User, "id">): Promise<SessionPolicyView> {
  const row = await db.user.findUnique({
    where: { id: user.id },
    select: { maxConcurrentSessions: true, strictUserAgentBinding: true },
  });
  return {
    maxConcurrentSessions: row?.maxConcurrentSessions ?? null,
    strictUserAgentBinding: Boolean(row?.strictUserAgentBinding),
  };
}

export async function updateSessionPolicy(
  user: User,
  currentSessionToken: string | undefined,
  input: unknown,
  currentUaHash?: string | null,
) {
  const value = sessionPolicySchema.parse(input);
  return atomic(async (tx) => {
    let currentSessionId: string | undefined;
    if (currentSessionToken) {
      const sess = await tx.session.findUnique({
        where: { tokenHash: secretDigest(currentSessionToken) },
        select: { id: true, userId: true, userAgentHash: true },
      });
      if (sess && sess.userId === user.id) {
        currentSessionId = sess.id;
        // Backfill current session UA hash if user enables strict binding on a legacy session
        if (value.strictUserAgentBinding && !sess.userAgentHash && currentUaHash) {
          await tx.session.update({
            where: { id: sess.id },
            data: { userAgentHash: currentUaHash },
          });
        }
      }
    }

    await tx.user.update({
      where: { id: user.id },
      data: {
        maxConcurrentSessions: value.maxConcurrentSessions,
        strictUserAgentBinding: value.strictUserAgentBinding,
      },
    });

    const evicted = await enforceSessionConcurrencyFifo(
      tx,
      user.id,
      value.maxConcurrentSessions,
      currentSessionId,
    );

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "SESSION_POLICY_UPDATED",
        targetId: user.id,
        details: {
          maxConcurrentSessions: value.maxConcurrentSessions,
          strictUserAgentBinding: value.strictUserAgentBinding,
          evictedCount: evicted,
        },
      },
    });

    return {
      maxConcurrentSessions: value.maxConcurrentSessions,
      strictUserAgentBinding: value.strictUserAgentBinding,
      evictedCount: evicted,
    };
  });
}

// ============================================================================
// #2 Personal Withdrawal Guard + 24h Banking Ratchet & #5 Saved Destinations
// ============================================================================

export function computeDestinationDigest(userId: string, rawAccount: string): string {
  const normalized = rawAccount.replace(/\s+/g, "").toUpperCase();
  const key = validateEncryptionKey();
  return createHmac("sha256", key)
    .update(`ruvora-payout-dest:v1:${userId}:${normalized}`)
    .digest("hex");
}

function defaultGuard(): NormalizedWithdrawalGuard {
  return {
    paused: false,
    dailyLimitMinor: null,
    maxSingleMinor: null,
    blockedStartHourUtc: null,
    blockedEndHourUtc: null,
    allowlistOnly: false,
  };
}

function parsePendingGuardJson(raw: unknown): NormalizedWithdrawalGuard | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  try {
    return {
      paused: Boolean(obj.paused),
      dailyLimitMinor:
        typeof obj.dailyLimitMinor === "string" && /^\d+$/.test(obj.dailyLimitMinor)
          ? BigInt(obj.dailyLimitMinor)
          : null,
      maxSingleMinor:
        typeof obj.maxSingleMinor === "string" && /^\d+$/.test(obj.maxSingleMinor)
          ? BigInt(obj.maxSingleMinor)
          : null,
      blockedStartHourUtc:
        typeof obj.blockedStartHourUtc === "number" ? obj.blockedStartHourUtc : null,
      blockedEndHourUtc: typeof obj.blockedEndHourUtc === "number" ? obj.blockedEndHourUtc : null,
      allowlistOnly: Boolean(obj.allowlistOnly),
    };
  } catch {
    return null;
  }
}

function serializeGuardJson(g: NormalizedWithdrawalGuard) {
  return {
    paused: g.paused,
    dailyLimitMinor: g.dailyLimitMinor !== null ? g.dailyLimitMinor.toString() : null,
    maxSingleMinor:
      g.maxSingleMinor !== null && g.maxSingleMinor !== undefined
        ? g.maxSingleMinor.toString()
        : null,
    blockedStartHourUtc: g.blockedStartHourUtc,
    blockedEndHourUtc: g.blockedEndHourUtc,
    allowlistOnly: g.allowlistOnly,
  };
}

async function resolveEffectiveGuard(
  txOrDb: Pick<Tx, "withdrawalGuard" | "auditLog">,
  userId: string,
  now = new Date(),
): Promise<{ effective: NormalizedWithdrawalGuard; view: WithdrawalGuardView }> {
  const row = await txOrDb.withdrawalGuard.findUnique({ where: { userId } });
  if (!row) {
    const empty = defaultGuard();
    return {
      effective: empty,
      view: {
        ...serializeGuardJson(empty),
        pendingRelaxation: null,
        pendingEffectiveAt: null,
        updatedAt: null,
      },
    };
  }

  // Auto-apply matured 24h Ratchet relaxation cleanly
  if (row.pendingRelaxation && row.pendingEffectiveAt && row.pendingEffectiveAt <= now) {
    const parsedPending = parsePendingGuardJson(row.pendingRelaxation);
    if (parsedPending) {
      const updated = await txOrDb.withdrawalGuard.update({
        where: { userId },
        data: {
          paused: parsedPending.paused,
          dailyLimitMinor: parsedPending.dailyLimitMinor,
          maxSingleMinor: parsedPending.maxSingleMinor ?? null,
          blockedStartHourUtc: parsedPending.blockedStartHourUtc,
          blockedEndHourUtc: parsedPending.blockedEndHourUtc,
          allowlistOnly: parsedPending.allowlistOnly,
          pendingRelaxation: jsonValue(null),
          pendingEffectiveAt: null,
        },
      });
      await txOrDb.auditLog.create({
        data: {
          actorId: userId,
          action: "WITHDRAWAL_GUARD_RELAXATION_APPLIED",
          targetId: userId,
          details: jsonValue(serializeGuardJson(parsedPending)),
        },
      });
      return {
        effective: parsedPending,
        view: {
          ...serializeGuardJson(parsedPending),
          pendingRelaxation: null,
          pendingEffectiveAt: null,
          updatedAt: updated.updatedAt.toISOString(),
        },
      };
    }
  }

  const effective: NormalizedWithdrawalGuard = {
    paused: row.paused,
    dailyLimitMinor: row.dailyLimitMinor,
    maxSingleMinor: row.maxSingleMinor,
    blockedStartHourUtc: row.blockedStartHourUtc,
    blockedEndHourUtc: row.blockedEndHourUtc,
    allowlistOnly: row.allowlistOnly,
  };
  const pendingParsed = parsePendingGuardJson(row.pendingRelaxation);
  return {
    effective,
    view: {
      ...serializeGuardJson(effective),
      pendingRelaxation: pendingParsed ? serializeGuardJson(pendingParsed) : null,
      pendingEffectiveAt: row.pendingEffectiveAt ? row.pendingEffectiveAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    },
  };
}

export async function getWithdrawalGuard(user: Pick<User, "id">): Promise<WithdrawalGuardView> {
  const { view } = await resolveEffectiveGuard(db, user.id);
  return view;
}

export async function updateWithdrawalGuard(user: User, input: unknown) {
  const parsed = withdrawalGuardInputSchema.parse(input);
  const next: NormalizedWithdrawalGuard = {
    paused: parsed.paused,
    dailyLimitMinor:
      parsed.dailyLimitMinor !== null && parsed.dailyLimitMinor !== undefined
        ? BigInt(parsed.dailyLimitMinor)
        : null,
    maxSingleMinor:
      parsed.maxSingleMinor !== null && parsed.maxSingleMinor !== undefined
        ? BigInt(parsed.maxSingleMinor)
        : null,
    blockedStartHourUtc: parsed.blockedStartHourUtc ?? null,
    blockedEndHourUtc: parsed.blockedEndHourUtc ?? null,
    allowlistOnly: parsed.allowlistOnly,
  };

  // Pre-check Travel Lock before allowing relaxation
  const preUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  const { effective: preCurrent } = await resolveEffectiveGuard(db, user.id);
  if (isGuardRelaxation(preCurrent, next)) {
    await assertNotTravelLocked(preUser, "WITHDRAWAL_GUARD_RELAX");
  }

  return atomic(async (tx) => {
    const now = new Date();
    const { effective: current } = await resolveEffectiveGuard(tx, user.id, now);
    const relaxing = isGuardRelaxation(current, next);

    if (!relaxing) {
      const saved = await tx.withdrawalGuard.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          paused: next.paused,
          dailyLimitMinor: next.dailyLimitMinor,
          maxSingleMinor: next.maxSingleMinor ?? null,
          blockedStartHourUtc: next.blockedStartHourUtc,
          blockedEndHourUtc: next.blockedEndHourUtc,
          allowlistOnly: next.allowlistOnly,
        },
        update: {
          paused: next.paused,
          dailyLimitMinor: next.dailyLimitMinor,
          maxSingleMinor: next.maxSingleMinor ?? null,
          blockedStartHourUtc: next.blockedStartHourUtc,
          blockedEndHourUtc: next.blockedEndHourUtc,
          allowlistOnly: next.allowlistOnly,
          pendingRelaxation: jsonValue(null),
          pendingEffectiveAt: null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "WITHDRAWAL_GUARD_TIGHTENED",
          targetId: user.id,
          details: jsonValue(serializeGuardJson(next)),
        },
      });
      return {
        appliedImmediately: true,
        guard: {
          ...serializeGuardJson(next),
          pendingRelaxation: null,
          pendingEffectiveAt: null,
          updatedAt: saved.updatedAt.toISOString(),
        } satisfies WithdrawalGuardView,
      };
    }

    // Banking Ratchet: loosening takes 24h cooldown before taking effect
    const effectiveAt = new Date(now.getTime() + WITHDRAWAL_GUARD_RATCHET_MS);
    const saved = await tx.withdrawalGuard.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        paused: current.paused,
        dailyLimitMinor: current.dailyLimitMinor,
        maxSingleMinor: current.maxSingleMinor ?? null,
        blockedStartHourUtc: current.blockedStartHourUtc,
        blockedEndHourUtc: current.blockedEndHourUtc,
        allowlistOnly: current.allowlistOnly,
        pendingRelaxation: jsonValue(serializeGuardJson(next)),
        pendingEffectiveAt: effectiveAt,
      },
      update: {
        pendingRelaxation: jsonValue(serializeGuardJson(next)),
        pendingEffectiveAt: effectiveAt,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "WITHDRAWAL_GUARD_RELAXATION_SCHEDULED",
        targetId: user.id,
        details: jsonValue({
          pendingEffectiveAt: effectiveAt.toISOString(),
          requested: serializeGuardJson(next),
        }),
      },
    });
    await notifyUser(tx, {
      userId: user.id,
      kind: "SECURITY",
      titleKey: "p22NotifGuardRelaxationScheduled",
      bodyParams: { effectiveAt: effectiveAt.toISOString() },
      href: "/app/wallet?tab=payouts",
    });
    const appOrigin = new URL(process.env.APP_URL ?? "http://localhost:3000").origin;
    const emergency = await issueEmergencyActionTokenTx(
      tx,
      user.id,
      "WITHDRAWAL_GUARD_RELAXATION_SCHEDULED",
    );
    await queueSecurityMail(tx, user, "WITHDRAWAL_GUARD_RELAXATION_SCHEDULED", {
      effectiveAt: effectiveAt.toISOString(),
      notMeUrl: emergency.url,
      url: `${appOrigin}/app/wallet?tab=payouts`,
    });

    return {
      appliedImmediately: false,
      guard: {
        ...serializeGuardJson(current),
        pendingRelaxation: serializeGuardJson(next),
        pendingEffectiveAt: effectiveAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      } satisfies WithdrawalGuardView,
    };
  });
}

export async function cancelPendingGuardRelaxation(user: User): Promise<WithdrawalGuardView> {
  return atomic(async (tx) => {
    const existing = await tx.withdrawalGuard.findUnique({ where: { userId: user.id } });
    if (existing && existing.pendingRelaxation) {
      await tx.withdrawalGuard.update({
        where: { userId: user.id },
        data: { pendingRelaxation: jsonValue(null), pendingEffectiveAt: null },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "WITHDRAWAL_GUARD_RELAXATION_CANCELLED",
          targetId: user.id,
          details: {},
        },
      });
    }
    const { view } = await resolveEffectiveGuard(tx, user.id);
    return view;
  });
}

export async function listSavedPayoutDestinations(
  user: Pick<User, "id">,
): Promise<SavedDestinationView[]> {
  const now = Date.now();
  const rows = await db.savedPayoutDestination.findMany({
    where: { userId: user.id, revokedAt: null },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    accountMask: r.accountMask,
    quarantineEndsAt: r.quarantineEndsAt.toISOString(),
    active: r.quarantineEndsAt.getTime() <= now,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addSavedPayoutDestination(user: User, input: unknown) {
  const value = savedDestinationCreateSchema.parse(input);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  await assertNotTravelLocked(loaded, "PAYOUT_DESTINATION_ADD");
  assert(
    await verifyPassword(value.currentPassword, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Current password is incorrect.",
    401,
  );
  const lookalike = await inspectFirstPayLookalike(db, user.id, value.account, value.confirmLast4);
  if (lookalike.blocked) {
    await db.auditLog.create({
      data: {
        actorId: user.id,
        action: "PAYOUT_LOOKALIKE_CONFIRM_REQUIRED",
        targetId: user.id,
        details: jsonValue({
          stage: "SAVE_DESTINATION",
          matchedMask: lookalike.matchedMask,
          distance: lookalike.distance,
        }),
      },
    });
    throw new AppError(
      "PAYOUT_LOOKALIKE_CONFIRM_REQUIRED",
      `This destination closely resembles ${lookalike.matchedMask}. Confirm the last 4 characters (${lookalike.requiredLast4}) to add it.`,
      422,
    );
  }
  const digest = computeDestinationDigest(user.id, value.account);
  const mask = maskPayoutAccount(value.account);
  const quarantineEndsAt = new Date(Date.now() + PAYOUT_DESTINATION_QUARANTINE_MS);
  const ciphertext = sealSecret(
    JSON.stringify({ label: value.label, account: value.account }),
    `payout-dest:${user.id}:${digest}`,
  );

  return atomic(async (tx) => {
    const activeCount = await tx.savedPayoutDestination.count({
      where: { userId: user.id, revokedAt: null },
    });
    assert(
      activeCount < 10,
      "LIMIT_EXCEEDED",
      "At most 10 saved payout destinations are allowed.",
      400,
    );
    const existing = await tx.savedPayoutDestination.findUnique({
      where: { userId_accountDigest: { userId: user.id, accountDigest: digest } },
    });
    if (existing && !existing.revokedAt) {
      throw new AppError("CONFLICT", "This payout destination is already saved.", 409);
    }

    const row = existing
      ? await tx.savedPayoutDestination.update({
          where: { id: existing.id },
          data: {
            label: value.label,
            accountMask: mask,
            destinationCiphertext: ciphertext,
            quarantineEndsAt,
            revokedAt: null,
          },
        })
      : await tx.savedPayoutDestination.create({
          data: {
            userId: user.id,
            label: value.label,
            accountMask: mask,
            accountDigest: digest,
            destinationCiphertext: ciphertext,
            quarantineEndsAt,
          },
        });

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PAYOUT_DESTINATION_ADDED",
        targetId: row.id,
        details: {
          label: value.label,
          accountMask: mask,
          quarantineEndsAt: quarantineEndsAt.toISOString(),
        },
      },
    });

    return {
      id: row.id,
      label: row.label,
      accountMask: row.accountMask,
      quarantineEndsAt: row.quarantineEndsAt.toISOString(),
      active: false,
      createdAt: row.createdAt.toISOString(),
    } satisfies SavedDestinationView;
  });
}

export async function revokeSavedPayoutDestination(user: User, destinationId: string) {
  const loaded = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(loaded, "PAYOUT_DESTINATION_REVOKE");
  return atomic(async (tx) => {
    const existing = await tx.savedPayoutDestination.findFirst({
      where: { id: destinationId, userId: user.id, revokedAt: null },
    });
    assert(existing, "NOT_FOUND", "Payout destination not found.", 404);
    await tx.savedPayoutDestination.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PAYOUT_DESTINATION_REVOKED",
        targetId: existing.id,
        details: { accountMask: existing.accountMask },
      },
    });
    return { revoked: true, id: existing.id };
  });
}

export async function checkWithdrawalGuardForPayout(
  txOrDb: Pick<Tx, "withdrawalGuard" | "savedPayoutDestination" | "payoutRequest" | "auditLog">,
  userId: string,
  amountMinor: bigint,
  destinationAccount: string,
  now = new Date(),
) {
  const { effective } = await resolveEffectiveGuard(txOrDb, userId, now);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const recentPayouts = await txOrDb.payoutRequest.findMany({
    where: {
      userId,
      createdAt: { gte: since24h },
      state: { not: "REJECTED" },
    },
    select: { amountMinor: true },
  });
  let todayRequestedMinor = 0n;
  for (const row of recentPayouts) todayRequestedMinor += row.amountMinor;

  const destDigest = computeDestinationDigest(userId, destinationAccount);
  const matched = await txOrDb.savedPayoutDestination.findFirst({
    where: { userId, accountDigest: destDigest, revokedAt: null },
    select: { quarantineEndsAt: true },
  });

  return evaluateWithdrawalGuardForPayout(effective, {
    amountMinor,
    todayRequestedMinor,
    now,
    matchedDestination: matched,
  });
}

// ============================================================================
// #6 RFC-6962 Binary Merkle Tree Checkpoints & O(log N) Inclusion Proofs
// ============================================================================

function sha256Buf(buf: Buffer): Buffer {
  return createHash("sha256").update(buf).digest();
}

function rfc6962LeafHash(leafCanonical: string): Buffer {
  return sha256Buf(Buffer.concat([Buffer.from([0x00]), Buffer.from(leafCanonical, "utf8")]));
}

function rfc6962NodeHash(left: Buffer, right: Buffer): Buffer {
  return sha256Buf(Buffer.concat([Buffer.from([0x01]), left, right]));
}

function largestPowerOf2LessThan(n: number): number {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}

/**
 * Exact RFC-6962 Merkle Tree Root hash (Section 2.1).
 * Empty tree: SHA256(0x00)
 * 1 leaf: SHA256(0x00 || leaf)
 * n leaves: SHA256(0x01 || MTH(D[0:k]) || MTH(D[k:n])) where k is largest power of 2 < n
 */
export function computeRfc6962Root(leafHashes: Buffer[]): Buffer {
  const n = leafHashes.length;
  if (n === 0) return sha256Buf(Buffer.from([0x00]));
  if (n === 1) return leafHashes[0]!;
  const k = largestPowerOf2LessThan(n);
  const left = computeRfc6962Root(leafHashes.slice(0, k));
  const right = computeRfc6962Root(leafHashes.slice(k));
  return rfc6962NodeHash(left, right);
}

/**
 * Exact RFC-6962 O(log N) Merkle Audit Path (Section 2.1.1).
 * Returns sibling hashes ordered bottom-up from the target leaf to the root,
 * matching `verifyMerkleInclusionProofWebCrypto` byte-for-byte.
 */
export function buildRfc6962InclusionProof(
  leafHashes: Buffer[],
  targetIndex: number,
): MerkleProofStep[] {
  const n = leafHashes.length;
  if (n <= 1) return [];
  const k = largestPowerOf2LessThan(n);
  if (targetIndex < k) {
    const subSteps = buildRfc6962InclusionProof(leafHashes.slice(0, k), targetIndex);
    const rightRoot = computeRfc6962Root(leafHashes.slice(k));
    return [...subSteps, { position: "right", hash: rightRoot.toString("hex") }];
  }
  const subSteps = buildRfc6962InclusionProof(leafHashes.slice(k), targetIndex - k);
  const leftRoot = computeRfc6962Root(leafHashes.slice(0, k));
  return [...subSteps, { position: "left", hash: leftRoot.toString("hex") }];
}

async function loadOrderedLedgerLeaves(): Promise<{
  records: MerkleLeafRecord[];
  leafCanonicals: string[];
  leafHashes: Buffer[];
  rootHex: string;
  zeroSumVerified: boolean;
}> {
  const entries = await db.ledgerEntry.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      transactionId: true,
      accountId: true,
      amountMinor: true,
      createdAt: true,
    },
  });
  let netSum = 0n;
  const records: MerkleLeafRecord[] = [];
  const leafCanonicals: string[] = [];
  const leafHashes: Buffer[] = [];
  for (const e of entries) {
    netSum += e.amountMinor;
    const rec: MerkleLeafRecord = {
      id: e.id,
      transactionId: e.transactionId,
      accountId: e.accountId,
      amountMinor: e.amountMinor.toString(),
      createdAt: e.createdAt.toISOString(),
    };
    const canon = formatMerkleLeafCanonical(rec);
    records.push(rec);
    leafCanonicals.push(canon);
    leafHashes.push(rfc6962LeafHash(canon));
  }
  const rootHex = computeRfc6962Root(leafHashes).toString("hex");
  return {
    records,
    leafCanonicals,
    leafHashes,
    rootHex,
    zeroSumVerified: netSum === 0n,
  };
}

export async function getOrCreatePublicMerkleCheckpoint(): Promise<SignedMerkleCheckpointEnvelope> {
  const tree = await loadOrderedLedgerLeaves();
  const lastEntryId = tree.records.length > 0 ? tree.records[tree.records.length - 1]!.id : null;

  const checkpoint = await atomic(async (tx) => {
    const latest = await tx.ledgerMerkleCheckpoint.findFirst({
      orderBy: { sequence: "desc" },
    });
    if (
      latest &&
      latest.entryCount === tree.records.length &&
      latest.rootHash === tree.rootHex &&
      latest.lastEntryId === lastEntryId
    ) {
      return latest;
    }

    const nextSeq = (latest?.sequence ?? 0) + 1;
    const previousRootHash = latest?.rootHash ?? null;
    const now = new Date();
    const provisionalPayload = {
      sequence: nextSeq,
      entryCount: tree.records.length,
      lastEntryId,
      rootHash: tree.rootHex,
      previousRootHash,
      createdAt: now.toISOString(),
      ledgerZeroSumVerified: tree.zeroSumVerified,
      algorithm: "RFC6962-SHA256" as const,
    };
    const sig = signCanonicalPayload(canonicalizeJson(provisionalPayload));
    return tx.ledgerMerkleCheckpoint.create({
      data: {
        sequence: nextSeq,
        entryCount: tree.records.length,
        lastEntryId,
        rootHash: tree.rootHex,
        previousRootHash,
        signatureEd25519: sig.signatureBase64Url,
        ed25519KeyId: sig.keyId,
        createdAt: now,
      },
    });
  });

  const payload: SignedMerkleCheckpointEnvelope["payload"] = {
    sequence: checkpoint.sequence,
    entryCount: checkpoint.entryCount,
    lastEntryId: checkpoint.lastEntryId,
    rootHash: checkpoint.rootHash,
    previousRootHash: checkpoint.previousRootHash,
    createdAt: checkpoint.createdAt.toISOString(),
    ledgerZeroSumVerified: tree.zeroSumVerified,
    algorithm: "RFC6962-SHA256",
  };
  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);

  return {
    schema: "ruvora.ledger_merkle_checkpoint.v1",
    canonicalPayloadSha256,
    signature,
    payload,
  };
}

export async function exportLedgerEntryMerkleProof(
  user: User,
  entryId: string,
): Promise<SignedMerkleProofEnvelope> {
  assert(entryId && entryId.length <= 128, "NOT_FOUND", "Ledger entry not found.", 404);
  const entry = await db.ledgerEntry.findUnique({
    where: { id: entryId },
    include: { account: { select: { userId: true } } },
  });
  assert(entry, "NOT_FOUND", "Ledger entry not found.", 404);

  // Strict Fail-Closed Anti-IDOR boundary matching Pass 18 receipt access
  const isAdmin = user.roles.includes("ADMIN");
  const isOwner = entry.account.userId === user.id;
  let isBillingMember = false;
  if (!isAdmin && !isOwner && entry.account.userId) {
    const member = await db.workspaceMember.findUnique({
      where: {
        ownerId_memberId: { ownerId: entry.account.userId, memberId: user.id },
      },
      select: { role: true },
    });
    isBillingMember = member?.role === "BILLING";
  }
  assert(isAdmin || isOwner || isBillingMember, "NOT_FOUND", "Ledger entry not found.", 404);

  const checkpoint = await getOrCreatePublicMerkleCheckpoint();
  const tree = await loadOrderedLedgerLeaves();
  const targetIndex = tree.records.findIndex((r) => r.id === entryId);
  assert(targetIndex >= 0, "NOT_FOUND", "Ledger entry not found in checkpoint.", 404);

  const steps = buildRfc6962InclusionProof(tree.leafHashes, targetIndex);
  const leafCanonical = tree.leafCanonicals[targetIndex]!;
  const leafHash = tree.leafHashes[targetIndex]!.toString("hex");

  const payload: SignedMerkleProofEnvelope["payload"] = {
    checkpointSequence: checkpoint.payload.sequence,
    checkpointCreatedAt: checkpoint.payload.createdAt,
    entryCount: tree.records.length,
    leafIndex: targetIndex,
    leafCanonical,
    leafHash,
    rootHash: tree.rootHex,
    previousRootHash: checkpoint.payload.previousRootHash,
    steps,
    algorithm: "RFC6962-SHA256",
  };
  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);

  return {
    schema: "ruvora.ledger_merkle_proof.v1",
    canonicalPayloadSha256,
    signature,
    payload,
  };
}

// ============================================================================
// #7 Watch-Only Cryptographic View Keys ("ruv_vk_...") & Zero-PII Portfolio API
// ============================================================================

export async function listWatchOnlyViewKeys(
  user: Pick<User, "id">,
): Promise<WatchOnlyViewKeyItem[]> {
  const now = Date.now();
  const rows = await db.watchOnlyViewKey.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    keyPrefix: r.keyPrefix,
    expiresAt: r.expiresAt.toISOString(),
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    active: !r.revokedAt && r.expiresAt.getTime() > now,
    isCanary: r.isCanary,
    canaryAutoFreeze: r.canaryAutoFreeze,
    canaryTrippedCount: r.canaryTrippedCount,
    lastTrippedAt: r.lastTrippedAt ? r.lastTrippedAt.toISOString() : null,
  }));
}

export async function createWatchOnlyViewKey(user: User, input: unknown) {
  const loaded = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(loaded, "VIEW_KEY_CREATE");
  const value = watchOnlyViewKeyCreateSchema.parse(input);
  const rawSecret = `${VIEW_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const keyPrefix = rawSecret.slice(0, 14);
  const keyHash = secretDigest(rawSecret);
  const expiresAt = new Date(Date.now() + value.ttlDays * 24 * 60 * 60 * 1000);
  const isCanary = Boolean(value.isCanary);
  const canaryAutoFreeze = isCanary && Boolean(value.canaryAutoFreeze);

  return atomic(async (tx) => {
    const activeCount = await tx.watchOnlyViewKey.count({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    assert(
      activeCount < 10,
      "LIMIT_EXCEEDED",
      "At most 10 active watch-only view keys are allowed.",
      400,
    );
    const created = await tx.watchOnlyViewKey.create({
      data: {
        userId: user.id,
        label: value.label,
        keyPrefix,
        keyHash,
        expiresAt,
        isCanary,
        canaryAutoFreeze,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "VIEW_KEY_CREATED",
        targetId: created.id,
        details: {
          label: value.label,
          keyPrefix,
          ttlDays: value.ttlDays,
          expiresAt: expiresAt.toISOString(),
          isCanary,
          canaryAutoFreeze,
        },
      },
    });
    return {
      token: rawSecret,
      item: {
        id: created.id,
        label: created.label,
        keyPrefix: created.keyPrefix,
        expiresAt: created.expiresAt.toISOString(),
        lastUsedAt: null,
        revokedAt: null,
        createdAt: created.createdAt.toISOString(),
        active: true,
        isCanary: created.isCanary,
        canaryAutoFreeze: created.canaryAutoFreeze,
        canaryTrippedCount: created.canaryTrippedCount,
        lastTrippedAt: null,
      } satisfies WatchOnlyViewKeyItem,
    };
  });
}

export async function revokeWatchOnlyViewKey(user: User, keyId: string) {
  return atomic(async (tx) => {
    const existing = await tx.watchOnlyViewKey.findFirst({
      where: { id: keyId, userId: user.id, revokedAt: null },
    });
    assert(existing, "NOT_FOUND", "View key not found.", 404);
    await tx.watchOnlyViewKey.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "VIEW_KEY_REVOKED",
        targetId: existing.id,
        details: { keyPrefix: existing.keyPrefix },
      },
    });
    return { revoked: true, id: existing.id };
  });
}

export async function resolveWatchOnlyViewKeyPortfolio(
  rawToken: string,
  ip?: string | null,
): Promise<SignedViewKeyPortfolioEnvelope> {
  const token = rawToken.trim();
  assert(
    token.startsWith(VIEW_KEY_PREFIX) && token.length >= 28 && token.length <= 128,
    "INVALID_VIEW_KEY",
    "Watch-only view key is invalid or expired.",
    401,
  );
  const keyHash = secretDigest(token);
  const keyRow = await db.watchOnlyViewKey.findUnique({
    where: { keyHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          locale: true,
          antiPhishingCiphertext: true,
          handle: true,
          suspended: true,
          anonymizedAt: true,
        },
      },
    },
  });
  const now = new Date();
  if (keyRow && !keyRow.revokedAt && keyRow.expiresAt > now && keyRow.isCanary) {
    return triggerCanaryHoneytokenTrip(keyRow, ip);
  }
  assert(
    keyRow &&
      !keyRow.revokedAt &&
      keyRow.expiresAt > now &&
      !keyRow.user.suspended &&
      !keyRow.user.anonymizedAt,
    "INVALID_VIEW_KEY",
    "Watch-only view key is invalid or expired.",
    401,
  );

  await db.watchOnlyViewKey.update({
    where: { id: keyRow.id },
    data: { lastUsedAt: now },
  });

  const userId = keyRow.userId;
  const [ledgerAgg, recentEntries, ruAgg, xpAgg, questXpAgg, eventPtsAgg, latestCheckpoint] =
    await Promise.all([
      db.ledgerEntry.aggregate({
        where: { accountId: `user:${userId}` },
        _sum: { amountMinor: true },
        _count: { id: true },
      }),
      db.ledgerEntry.findMany({
        where: { accountId: `user:${userId}` },
        include: { transaction: { select: { id: true, kind: true, createdAt: true } } },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      db.rewardUnit.aggregate({
        where: { userId },
        _sum: { amountMicros: true },
      }),
      db.xpEntry.aggregate({
        where: { userId },
        _sum: { amount: true },
      }),
      db.questClaim.aggregate({
        where: { userId },
        _sum: { xpAwarded: true },
      }),
      db.eventPoint.aggregate({
        where: { userId },
        _sum: { amount: true },
      }),
      db.ledgerMerkleCheckpoint.findFirst({
        orderBy: { sequence: "desc" },
        select: { sequence: true, rootHash: true },
      }),
    ]);

  const accountPseudonym = `ruv-acct-${createHash("sha256").update(`view-key-acct:${userId}`).digest("hex").slice(0, 16)}`;

  const payload: SignedViewKeyPortfolioEnvelope["payload"] = {
    issuedAt: now.toISOString(),
    keyPrefix: keyRow.keyPrefix,
    keyLabel: keyRow.label,
    accountPseudonym,
    handle: keyRow.user.handle ?? null,
    currency: "EUR",
    ledgerDerivedBalanceMinor: (ledgerAgg._sum.amountMinor ?? 0n).toString(),
    totalLedgerEntries: ledgerAgg._count.id,
    rewardUnitsMicros: (ruAgg._sum.amountMicros ?? 0n).toString(),
    xpTotal: (xpAgg._sum.amount ?? 0) + (questXpAgg._sum.xpAwarded ?? 0),
    eventPointsTotal: eventPtsAgg._sum.amount ?? 0,
    recentEntries: recentEntries.map((e) => ({
      entryId: e.id,
      transactionId: e.transaction.id,
      kind: e.transaction.kind,
      amountMinor: e.amountMinor.toString(),
      createdAt: e.transaction.createdAt.toISOString(),
    })),
    merkleCheckpointRoot: latestCheckpoint?.rootHash ?? null,
    merkleCheckpointSequence: latestCheckpoint?.sequence ?? null,
    zeroPiiGuarantee: true,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);

  return {
    schema: "ruvora.view_key_portfolio.v1",
    canonicalPayloadSha256,
    signature,
    payload,
  };
}
