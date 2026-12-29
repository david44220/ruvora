import { createHash, createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "../db";
import { AppError } from "../errors";
import { validateEncryptionKey } from "./crypto";
import { normalizeIpAddress } from "../../lib/pass23";
import {
  EXPORT_BURST_MAX_PER_WINDOW,
  EXPORT_BURST_WINDOW_MINUTES,
  EXPORT_BURST_WINDOW_MS,
  IP_JUMP_NOTIFY_DEDUPE_MS,
  detectIpJumpAnomaly,
  etagMatchesIfNoneMatch,
  formatRfc9530ContentDigestSha256,
  formatStrongHexEtag,
  isExportBurstExceeded,
} from "../../lib/pass26";

/**
 * Computes a zero-plaintext HMAC-SHA256 network prefix digest (IPv4 /24 or IPv6 /48).
 * Returns null for missing, unparseable, or loopback addresses so local development
 * never emits false positives and zero plaintext IPs ever reach PostgreSQL.
 */
export function computeZeroPlaintextNetworkHash(rawIp: string | null | undefined): string | null {
  const parsed = normalizeIpAddress(rawIp);
  if (!parsed) return null;
  if (parsed.canonical === "127.0.0.1" || parsed.canonical === "::1") return null;

  let bucket: string;
  if (parsed.family === 4) {
    // /24 prefix (top 24 bits)
    const net24 = (parsed.value >> 8n).toString(16);
    bucket = `v4:${net24}`;
  } else {
    // /48 prefix (top 48 bits)
    const net48 = (parsed.value >> 80n).toString(16);
    bucket = `v6:${net48}`;
  }

  const master = validateEncryptionKey();
  return createHmac("sha256", master).update(`ruvora:ip-jump:v1:${bucket}`).digest("hex");
}

/**
 * Detects rapid concurrent session IP-jumps (< 15 min) across distinct network prefixes
 * using strictly HMAC-hashed digests (zero plaintext IP stored), writing a RiskEvent,
 * AuditLog, and deduplicated user Notification (max 1 / 60 min).
 */
export async function trackAndDetectSessionIpJump(params: {
  sessionId: string;
  userId: string;
  previousIpHash: string | null;
  previousIpSeenAt: Date | null;
  requestIp: string | null | undefined;
  now?: Date;
}): Promise<{ jumped: boolean; elapsedSeconds: number | null; currentIpHash: string | null }> {
  const now = params.now ?? new Date();
  const currentIpHash = computeZeroPlaintextNetworkHash(params.requestIp);
  if (!currentIpHash) {
    return { jumped: false, elapsedSeconds: null, currentIpHash: null };
  }

  const detection = detectIpJumpAnomaly(
    params.previousIpHash,
    params.previousIpSeenAt,
    currentIpHash,
    now.getTime(),
  );

  const shouldPersistTouch =
    !params.previousIpHash ||
    params.previousIpHash !== currentIpHash ||
    !params.previousIpSeenAt ||
    now.getTime() - params.previousIpSeenAt.getTime() >= 60_000;

  if (shouldPersistTouch) {
    await db.session.updateMany({
      where: { id: params.sessionId },
      data: { lastIpHash: currentIpHash, lastIpSeenAt: now },
    });
  }

  if (detection.jumped) {
    const dedupeSince = new Date(now.getTime() - IP_JUMP_NOTIFY_DEDUPE_MS);
    const [existingRecentNotification] = await Promise.all([
      db.notification.findFirst({
        where: {
          userId: params.userId,
          kind: "SECURITY_IP_JUMP",
          createdAt: { gte: dedupeSince },
        },
        select: { id: true },
      }),
      db.riskEvent.create({
        data: {
          userId: params.userId,
          kind: "CONCURRENT_IP_JUMP",
          detail: `Session network fingerprint shifted in ${detection.elapsedSeconds ?? 0}s (< 15m).`,
        },
      }),
      db.auditLog.create({
        data: {
          actorId: params.userId,
          action: "CONCURRENT_IP_JUMP",
          targetId: params.sessionId,
          details: {
            elapsedSeconds: detection.elapsedSeconds,
            previousHashPrefix: params.previousIpHash?.slice(0, 12) ?? null,
            currentHashPrefix: currentIpHash.slice(0, 12),
            zeroPlaintextIp: true,
          },
        },
      }),
    ]);

    if (!existingRecentNotification) {
      await db.notification.create({
        data: {
          userId: params.userId,
          kind: "SECURITY_IP_JUMP",
          titleKey: "p26NotifIpJumpTitle",
          bodyParams: {
            elapsedSeconds: detection.elapsedSeconds ?? 0,
          },
          href: "/app/security?tab=sessions",
        },
      });
    }
  }

  return {
    jumped: detection.jumped,
    elapsedSeconds: detection.elapsedSeconds,
    currentIpHash,
  };
}

/**
 * Enforces the rolling 10-exports / 10-minutes Export Burst Anomaly Shield fail-closed
 * before stamping a new forensic export watermark. Writes durable blocked audit + risk
 * records outside any rolled-back transaction before throwing HTTP 429.
 */
export async function enforceExportBurstShield(
  userId: string,
  exportKind: string,
  now: Date = new Date(),
): Promise<void> {
  const windowStart = new Date(now.getTime() - EXPORT_BURST_WINDOW_MS);
  const recentCount = await db.forensicExportWatermark.count({
    where: {
      userId,
      createdAt: { gte: windowStart },
    },
  });

  if (isExportBurstExceeded(recentCount)) {
    await Promise.all([
      db.auditLog.create({
        data: {
          actorId: userId,
          action: "EXPORT_BURST_BLOCKED",
          targetId: userId,
          details: {
            exportKind: exportKind.slice(0, 64),
            recentExportsInWindow: recentCount,
            maxAllowed: EXPORT_BURST_MAX_PER_WINDOW,
            windowMinutes: EXPORT_BURST_WINDOW_MINUTES,
          },
        },
      }),
      db.riskEvent.create({
        data: {
          userId,
          kind: "EXPORT_BURST_BLOCKED",
          detail: `Blocked sensitive export burst (${recentCount}/${EXPORT_BURST_MAX_PER_WINDOW} in ${EXPORT_BURST_WINDOW_MINUTES}m).`,
        },
      }),
    ]);
    throw new AppError(
      "EXPORT_BURST_BLOCKED",
      `Export rate limit exceeded (${EXPORT_BURST_MAX_PER_WINDOW} per ${EXPORT_BURST_WINDOW_MINUTES} minutes). Please retry shortly.`,
      429,
    );
  }
}

/**
 * Builds an HTTP response stamped with RFC 9530 `Content-Digest: sha-256=:...:` and a
 * strong 64-hex `ETag`. Automatically returns `304 Not Modified` when `If-None-Match` matches.
 */
export function buildDigestEtagJsonResponse(params: {
  bodyText: string;
  ifNoneMatch?: string | null;
  cacheControl?: string;
  extraHeaders?: Record<string, string>;
  etagSeedHex?: string;
}): NextResponse {
  const bodySha256 = createHash("sha256").update(params.bodyText, "utf8").digest("hex");
  const etagHex =
    params.etagSeedHex && /^[a-f0-9]{64}$/i.test(params.etagSeedHex)
      ? params.etagSeedHex.toLowerCase()
      : bodySha256;
  const contentDigest = formatRfc9530ContentDigestSha256(bodySha256);
  const strongEtag = formatStrongHexEtag(etagHex);

  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "content-digest": contentDigest,
    etag: strongEtag,
    "cache-control": params.cacheControl ?? "public, max-age=30, must-revalidate",
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "cross-origin",
    ...(params.extraHeaders ?? {}),
  };

  if (etagMatchesIfNoneMatch(params.ifNoneMatch, strongEtag)) {
    return new NextResponse(null, { status: 304, headers });
  }

  return new NextResponse(params.bodyText, { status: 200, headers });
}
