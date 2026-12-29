import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue, type Tx } from "../db";
import { appOrigin } from "../environment";
import { AppError } from "../errors";
import { notifyUser } from "../notifications";
import type { EmailMessage } from "../providers/email";
import { sealSecret, secretDigest } from "./crypto";
import { openUserAntiPhishingPhrase } from "./pass22-primitives";
import { FORENSIC_WATERMARK_PREFIX, ipMatchesAnyCidr, normalizeIpAddress } from "../../lib/pass23";

// ============================================================================
// Acyclic Leaf Primitives for Pass 23 (no imports from auth/pass21/pass22)
// ============================================================================

function hmacKey(): string {
  return process.env.SECURITY_ENCRYPTION_KEY ?? "ruvora-dev-pass23-hmac-fallback";
}

export function summarizeUserAgent(rawUa: string | null | undefined): string {
  const ua = (rawUa ?? "").trim();
  if (!ua) return "Unknown browser";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/curl\//i.test(ua)) browser = "cURL";

  let os = "Device";
  if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} / ${os}`;
}

export function deriveNetworkPrefix(ipRaw: string | null | undefined): string {
  const parsed = normalizeIpAddress(ipRaw);
  if (!parsed) return "unknown";
  if (parsed.family === 4) {
    const net = parsed.value >> 8n;
    return `v4:${net.toString(16)}`;
  }
  const net = parsed.value >> 80n;
  return `v6:${net.toString(16)}`;
}

export function deriveDeviceFingerprint(
  userAgent: string | null | undefined,
  ip: string | null | undefined,
): string {
  const normalizedUa = (userAgent ?? "").trim().slice(0, 512);
  const netPrefix = deriveNetworkPrefix(ip);
  return createHash("sha256")
    .update(`ruvora:device-fp:v1:${normalizedUa}|${netPrefix}`)
    .digest("hex");
}

export function generateSixDigitOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashDeviceChallengeCode(challengeId: string, code: string): string {
  return createHmac("sha256", hmacKey())
    .update(`ruvora:device-otp:v1:${challengeId}:${code.trim()}`)
    .digest("hex");
}

export function verifyDeviceChallengeCode(
  challengeId: string,
  code: string,
  expectedHash: string,
): boolean {
  const computed = hashDeviceChallengeCode(challengeId, code);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Acyclic encrypted security mail enqueue helper matching queueSecurityMail byte-for-byte
 * (injects personal AES-256-GCM ap1: anti-phishing phrase automatically).
 */
export async function queueEncryptedSecurityMailLeafTx(
  tx: Tx,
  user: Pick<User, "id" | "email" | "locale"> & { antiPhishingCiphertext?: string | null },
  purpose: string,
  variables: Record<string, string>,
): Promise<string> {
  const id = randomUUID();
  let cipher = user.antiPhishingCiphertext;
  if (cipher === undefined) {
    const row = await tx.user.findUnique({
      where: { id: user.id },
      select: { antiPhishingCiphertext: true },
    });
    cipher = row?.antiPhishingCiphertext ?? null;
  }
  const antiPhishingPhrase = openUserAntiPhishingPhrase(user.id, cipher);
  const mergedVars: Record<string, string> = antiPhishingPhrase
    ? { ...variables, antiPhishingPhrase }
    : { ...variables };
  const message: EmailMessage = {
    to: user.email,
    locale: user.locale,
    template: purpose,
    variables: mergedVars,
  };
  await tx.mailOutbox.create({
    data: {
      id,
      userId: user.id,
      purpose,
      payloadCiphertext: sealSecret(JSON.stringify(message), "mail:" + id),
    },
  });
  return id;
}

/**
 * Generates an opaque Safe-GET "Not Me" emergency action token (stored strictly as SHA-256 hash).
 * Opening the URL via GET is 100% read-only; locking requires explicit POST confirmation.
 */
export async function issueEmergencyActionTokenTx(
  tx: Tx,
  userId: string,
  triggerEvent: string,
): Promise<{ rawToken: string; url: string; expiresAt: Date }> {
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = secretDigest(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
  await tx.emergencyActionToken.create({
    data: {
      userId,
      tokenHash,
      triggerEvent: triggerEvent.slice(0, 64),
      expiresAt,
    },
  });
  return {
    rawToken,
    url: `${appOrigin()}/security-alert/${encodeURIComponent(rawToken)}`,
    expiresAt,
  };
}

/**
 * Issues a 10-minute New-Device Step-Up challenge (6-digit email OTP + optional TOTP)
 * and embeds a Safe-GET "Not Me" emergency lock link inside the alert email.
 */
export async function createDeviceStepUpChallengeTx(
  tx: Tx,
  user: Pick<User, "id" | "email" | "locale" | "antiPhishingCiphertext">,
  ip: string | null | undefined,
  userAgent: string | null | undefined,
) {
  const deviceFingerprint = deriveDeviceFingerprint(userAgent, ip);
  const deviceLabel = summarizeUserAgent(userAgent);
  const challengeToken = randomBytes(32).toString("base64url");
  const tokenHash = secretDigest(challengeToken);
  const otpCode = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + 10 * 60_000);
  const mfa = await tx.mfaCredential.findUnique({
    where: { userId: user.id },
    select: { userId: true },
  });

  const created = await tx.deviceStepUpChallenge.create({
    data: {
      userId: user.id,
      tokenHash,
      codeHash: "pending",
      deviceFingerprint,
      deviceLabel,
      expiresAt,
    },
  });
  const codeHash = hashDeviceChallengeCode(created.id, otpCode);
  await tx.deviceStepUpChallenge.update({
    where: { id: created.id },
    data: { codeHash },
  });

  const emergency = await issueEmergencyActionTokenTx(tx, user.id, "NEW_DEVICE_LOGIN_ATTEMPT");
  await queueEncryptedSecurityMailLeafTx(tx, user, "NEW_DEVICE_OTP", {
    code: otpCode,
    deviceLabel,
    expiresAt: expiresAt.toISOString(),
    notMeUrl: emergency.url,
    url: `${appOrigin()}/device-challenge`,
  });
  await tx.auditLog.create({
    data: {
      actorId: user.id,
      action: "NEW_DEVICE_CHALLENGE_ISSUED",
      targetId: created.id,
      details: jsonValue({ deviceLabel, mfaAvailable: Boolean(mfa) }),
    },
  });

  return {
    requiresDeviceStepUp: true as const,
    challengeToken,
    deviceLabel,
    mfaAvailable: Boolean(mfa),
    expiresAt: expiresAt.toISOString(),
  };
}

/**
 * Silent Canary Honeytoken tripwire handler: always throws neutral 401 INVALID_VIEW_KEY
 * after recording RiskEvent, AuditLog, encrypted alert email, and optional Panic Lock Auto-Freeze.
 */
export async function triggerCanaryHoneytokenTrip(
  keyRow: {
    id: string;
    userId: string;
    label: string;
    keyPrefix: string;
    canaryAutoFreeze: boolean;
    user: { id: string; email: string; locale: string; antiPhishingCiphertext: string | null };
  },
  ip?: string | null,
): Promise<never> {
  const now = new Date();
  await atomic(async (tx) => {
    await tx.watchOnlyViewKey.update({
      where: { id: keyRow.id },
      data: {
        canaryTrippedCount: { increment: 1 },
        lastTrippedAt: now,
      },
    });

    let revokedSessions = 0;
    if (keyRow.canaryAutoFreeze) {
      await tx.user.update({
        where: { id: keyRow.userId },
        data: { suspended: true, economicHold: true },
      });
      const revoked = await tx.session.deleteMany({ where: { userId: keyRow.userId } });
      revokedSessions = revoked.count;
      await tx.auditLog.create({
        data: {
          actorId: keyRow.userId,
          action: "ACCOUNT_PANIC_LOCKED",
          targetId: keyRow.userId,
          details: jsonValue({
            triggeredByCanaryId: keyRow.id,
            keyPrefix: keyRow.keyPrefix,
            revokedSessions,
          }),
        },
      });
    }

    await tx.riskEvent.create({
      data: {
        userId: keyRow.userId,
        kind: "CANARY_HONEYTOKEN_TRIPPED",
        detail: `Canary honeytoken ${keyRow.keyPrefix}... accessed (${keyRow.canaryAutoFreeze ? "AUTO_FREEZE" : "ALERT_ONLY"})`,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: keyRow.userId,
        action: "CANARY_HONEYTOKEN_TRIPPED",
        targetId: keyRow.id,
        details: jsonValue({
          keyPrefix: keyRow.keyPrefix,
          label: keyRow.label,
          autoFreeze: keyRow.canaryAutoFreeze,
          revokedSessions,
          sourceIpPresent: Boolean(ip),
        }),
      },
    });
    await notifyUser(tx, {
      userId: keyRow.userId,
      kind: "SECURITY",
      titleKey: "notifCanaryHoneytokenTripped",
      bodyParams: { prefix: keyRow.keyPrefix },
      href: "/app/security?tab=audit",
    });
    const emergency = await issueEmergencyActionTokenTx(
      tx,
      keyRow.userId,
      "CANARY_HONEYTOKEN_TRIPPED",
    );
    await queueEncryptedSecurityMailLeafTx(tx, keyRow.user, "CANARY_HONEYTOKEN_TRIPPED", {
      keyPrefix: keyRow.keyPrefix,
      label: keyRow.label,
      autoFreeze: keyRow.canaryAutoFreeze ? "true" : "false",
      trippedAt: now.toISOString(),
      notMeUrl: emergency.url,
      url: `${appOrigin()}/app/security?tab=audit`,
    });
  });

  throw new AppError("INVALID_VIEW_KEY", "Watch-only view key is invalid or expired.", 401);
}

/**
 * Creates a persistent Forensic Export Watermark (`FWM-XXXXXXXXXXXX`) without exposing PII in the code.
 * Enforces the rolling Export Burst Anomaly Shield (10 exports / 10 min) fail-closed before creating.
 */
export async function stampForensicWatermark(
  userId: string,
  exportKind: string,
  artifactSha256?: string | null,
  metadata?: Record<string, unknown>,
): Promise<{ code: string; createdAt: string }> {
  const { enforceExportBurstShield } = await import("./pass26-primitives");
  await enforceExportBurstShield(userId, exportKind);
  const randHex = randomBytes(6).toString("hex").toUpperCase();
  const code = `${FORENSIC_WATERMARK_PREFIX}${randHex}`;
  const row = await db.forensicExportWatermark.create({
    data: {
      code,
      userId,
      exportKind: exportKind.slice(0, 64),
      artifactSha256: artifactSha256 ?? null,
      metadata: metadata ? jsonValue(metadata) : undefined,
    },
  });
  return { code: row.code, createdAt: row.createdAt.toISOString() };
}

export function extractAdminAllowedCidrs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/**
 * Enforces an admin's configured IP/CIDR allowlist fail-closed before privileged routes execute.
 */
export async function assertAdminIpAllowed(
  admin: Pick<User, "id" | "adminAllowedCidrs">,
  ip: string | null | undefined,
): Promise<void> {
  const cidrs = extractAdminAllowedCidrs(admin.adminAllowedCidrs);
  if (cidrs.length === 0) return;

  if (!ipMatchesAnyCidr(ip, cidrs)) {
    const normalized = normalizeIpAddress(ip)?.canonical ?? "unknown";
    await Promise.all([
      db.auditLog.create({
        data: {
          actorId: admin.id,
          action: "ADMIN_IP_BLOCKED",
          targetId: admin.id,
          details: jsonValue({
            blockedIpPrefix: deriveNetworkPrefix(ip),
            configuredCount: cidrs.length,
          }),
        },
      }),
      db.riskEvent.create({
        data: {
          userId: admin.id,
          kind: "ADMIN_IP_BLOCKED",
          detail: `Admin request blocked outside CIDR allowlist (${normalized.slice(0, 32)})`,
        },
      }),
    ]);
    throw new AppError(
      "ADMIN_IP_NOT_ALLOWED",
      "Your current network address is not included in the configured administrator IP/CIDR allowlist.",
      403,
    );
  }
}
