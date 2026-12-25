import { createHash, createHmac } from "node:crypto";
import { PASSWORD_HISTORY_DEPTH } from "../../lib/pass22";
import type { Tx } from "../db";
import { AppError } from "../errors";
import { equalSecret, openSecret, validateEncryptionKey } from "./crypto";

export function maskAntiPhishingPhrase(phrase: string): string {
  const clean = phrase.trim();
  if (clean.length <= 4) return "••••";
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

export function openUserAntiPhishingPhrase(
  userId: string,
  ciphertext: string | null | undefined,
): string | null {
  if (!ciphertext || !ciphertext.startsWith("ap1:")) return null;
  try {
    return openSecret(ciphertext.slice(4), `anti-phishing:${userId}`);
  } catch {
    return null;
  }
}

export function userAgentDigest(rawUserAgent: string | null | undefined): string | null {
  const trimmed = (rawUserAgent ?? "").trim().slice(0, 512);
  if (!trimmed) return null;
  return createHash("sha256").update(`ruvora-ua:v1:${trimmed}`).digest("hex");
}

export async function enforceSessionConcurrencyFifo(
  tx: Tx,
  userId: string,
  maxConcurrentSessions: number | null | undefined,
  preserveSessionId?: string,
): Promise<number> {
  if (!maxConcurrentSessions || maxConcurrentSessions < 1) return 0;
  const active = await tx.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  if (active.length <= maxConcurrentSessions) return 0;

  const kept = new Set<string>();
  if (preserveSessionId && active.some((s) => s.id === preserveSessionId)) {
    kept.add(preserveSessionId);
  }
  for (const s of active) {
    if (kept.size >= maxConcurrentSessions) break;
    kept.add(s.id);
  }
  const toEvict = active.filter((s) => !kept.has(s.id)).map((s) => s.id);
  if (toEvict.length === 0) return 0;

  const deleted = await tx.session.deleteMany({
    where: { id: { in: toEvict }, userId },
  });
  await tx.auditLog.create({
    data: {
      actorId: userId,
      action: "SESSION_CONCURRENCY_EVICTED",
      targetId: userId,
      details: { evictedCount: deleted.count, maxConcurrentSessions },
    },
  });
  return deleted.count;
}

export function computePasswordHistoryDigest(userId: string, plainPassword: string): string {
  const key = validateEncryptionKey();
  return createHmac("sha256", key)
    .update(`ruvora-pwd-history:v1:${userId}:${plainPassword}`)
    .digest("hex");
}

export async function assertPasswordNotRecentlyUsed(
  txOrDb: Pick<Tx, "passwordHistory">,
  userId: string,
  plainPassword: string,
): Promise<void> {
  const candidate = computePasswordHistoryDigest(userId, plainPassword);
  const recent = await txOrDb.passwordHistory.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PASSWORD_HISTORY_DEPTH,
    select: { passwordDigest: true },
  });
  for (const row of recent) {
    if (equalSecret(row.passwordDigest, candidate)) {
      throw new AppError(
        "PASSWORD_RECENTLY_USED",
        "This password matches one of your last 5 passwords. Choose a distinct password.",
        400,
      );
    }
  }
}

export async function recordPasswordHistory(
  tx: Tx,
  userId: string,
  plainPassword: string,
): Promise<void> {
  const digest = computePasswordHistoryDigest(userId, plainPassword);
  await tx.passwordHistory.create({
    data: { userId, passwordDigest: digest },
  });
  const all = await tx.passwordHistory.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  if (all.length > PASSWORD_HISTORY_DEPTH) {
    const pruneIds = all.slice(PASSWORD_HISTORY_DEPTH).map((r) => r.id);
    await tx.passwordHistory.deleteMany({ where: { id: { in: pruneIds } } });
  }
}

export function maskPayoutAccount(raw: string): string {
  const compact = raw.replace(/\s+/g, "");
  if (compact.length <= 6) return "••••";
  return `${compact.slice(0, 4)}••••${compact.slice(-4)}`;
}
