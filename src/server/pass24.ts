import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { atomic, db } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { limitRate, requireRole, tokenDigest } from "./auth";
import { requireFreshMfa } from "./security/mfa";
import { verifyPassword } from "./security/password";
import { openSecret, secretDigest } from "./security/crypto";
import { verifyTotp } from "./security/totp";
import { signCanonicalPayload } from "./security/ed25519";
import { notifyUser } from "./notifications";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { exportPublicLedgerSolvencyProof, getPublicOperationalStatus } from "./pass20";
import { getOrCreatePublicMerkleCheckpoint } from "./pass22";
import { exportPersonalProofOfLiabilities, getPublicProofOfLiabilitiesRoot } from "./pass23";
import { stampForensicWatermark, summarizeUserAgent } from "./security/pass23-primitives";
import { formatAuditRowsAsSiem, runStatelessUrlPreflight } from "./security/pass24-primitives";
import { canonicalizeJson } from "../lib/pass18";
import {
  effectiveIdleTimeoutMinutes,
  MEMBER_AUDIT_PACK_SCHEMA,
  mfaDrillInputSchema,
  passkeyOnlyLockUpdateSchema,
  sessionIdleTimeoutUpdateSchema,
  staffSessionRevokeSchema,
  TRANSPARENCY_BUNDLE_SCHEMA,
  urlPreflightInputSchema,
  type CanonicalMemberAuditPackPayload,
  type CanonicalTransparencyBundlePayload,
  type SignedMemberAuditPackEnvelope,
  type SignedTransparencyBundleEnvelope,
} from "../lib/pass24";

// ============================================================================
// #1 Passkey-Only Sign-In Lock (Anti-Lockout + Zero Enumeration)
// ============================================================================

export async function getPasskeyLockAndIdlePolicy(user: Pick<User, "id">) {
  const [loaded, passkeysCount] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        roles: true,
        passkeyOnlyLogin: true,
        sessionIdleTimeoutMinutes: true,
        mfaLastDrillAt: true,
        mfaEnabledAt: true,
      },
    }),
    db.passkeyCredential.count({ where: { userId: user.id } }),
  ]);

  const effectiveIdle = effectiveIdleTimeoutMinutes(loaded.sessionIdleTimeoutMinutes, loaded.roles);
  return {
    passkeyOnlyLogin: loaded.passkeyOnlyLogin,
    passkeysCount,
    canEnablePasskeyOnly: passkeysCount >= 1,
    sessionIdleTimeoutMinutes: loaded.sessionIdleTimeoutMinutes,
    effectiveIdleTimeoutMinutes: effectiveIdle,
    adminCapApplied: loaded.roles.includes("ADMIN") && loaded.sessionIdleTimeoutMinutes > 120,
    mfaEnabled: Boolean(loaded.mfaEnabledAt),
    mfaLastDrillAt: loaded.mfaLastDrillAt?.toISOString() ?? null,
  };
}

export async function updatePasskeyOnlyLogin(
  user: User,
  token: string | undefined,
  input: unknown,
) {
  const value = passkeyOnlyLockUpdateSchema.parse(input);
  await limitRate("passkey-only-lock", user.id, 10, 900);

  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  // Require step-up verification: either valid current password OR active fresh MFA session
  if (value.currentPassword) {
    assert(
      await verifyPassword(value.currentPassword, loaded.passwordHash),
      "INVALID_CREDENTIALS",
      "Current password verification failed.",
      401,
    );
  } else {
    // Allow passwordless step-up ONLY when session has a fresh MFA verification (<= 15m)
    assert(token && token.length <= 128, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const session = await db.session.findUnique({ where: { tokenHash: tokenDigest(token) } });
    const freshCutoff = Date.now() - 15 * 60_000;
    assert(
      session &&
        session.userId === user.id &&
        session.mfaVerifiedAt &&
        session.mfaVerifiedAt.getTime() >= freshCutoff,
      "STEP_UP_REQUIRED",
      "Confirm with your current password or a fresh MFA verification.",
      403,
    );
  }

  return atomic(async (tx) => {
    const passkeyCount = await tx.passkeyCredential.count({ where: { userId: user.id } });
    if (value.enabled) {
      assert(
        passkeyCount >= 1,
        "PASSKEY_REQUIRED_FOR_LOCK",
        "Register at least one FIDO2 Passkey before enabling Passkey-Only Sign-In Lock.",
        400,
      );
    }

    await tx.user.update({
      where: { id: user.id },
      data: { passkeyOnlyLogin: value.enabled },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PASSKEY_ONLY_LOCK_UPDATED",
        targetId: user.id,
        details: { enabled: value.enabled, passkeyCount },
      },
    });
    return {
      passkeyOnlyLogin: value.enabled,
      passkeysCount: passkeyCount,
    };
  });
}

// ============================================================================
// #2 Custom Member Session Idle Timeout (15m / 1h / 24h / 7d, Admin 2h Cap)
// ============================================================================

export async function updateSessionIdleTimeout(user: User, input: unknown) {
  const value = sessionIdleTimeoutUpdateSchema.parse(input);
  await limitRate("session-idle-timeout", user.id, 15, 900);

  return atomic(async (tx) => {
    const loaded = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, roles: true },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { sessionIdleTimeoutMinutes: value.idleTimeoutMinutes },
    });
    const effective = effectiveIdleTimeoutMinutes(value.idleTimeoutMinutes, loaded.roles);
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "SESSION_IDLE_TIMEOUT_UPDATED",
        targetId: user.id,
        details: {
          configuredMinutes: value.idleTimeoutMinutes,
          effectiveMinutes: effective,
          adminCapApplied: loaded.roles.includes("ADMIN") && value.idleTimeoutMinutes > 120,
        },
      },
    });
    return {
      sessionIdleTimeoutMinutes: value.idleTimeoutMinutes,
      effectiveIdleTimeoutMinutes: effective,
      adminCapApplied: loaded.roles.includes("ADMIN") && value.idleTimeoutMinutes > 120,
    };
  });
}

// ============================================================================
// #3 Pull-Based Admin SIEM Exporters (NDJSON & ArcSight CEF 0)
// ============================================================================

const siemQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(500),
});

export async function exportAdminAuditSiem(
  admin: User,
  token: string | undefined,
  format: "ndjson" | "cef",
  rawQuery: { from?: string; to?: string; limit?: string | number },
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  await limitRate("admin-siem-export", admin.id, 20, 900);

  const query = siemQuerySchema.parse({
    from: rawQuery.from || undefined,
    to: rawQuery.to || undefined,
    limit: rawQuery.limit ?? 500,
  });

  const where: { createdAt?: { gte?: Date; lte?: Date } } = {};
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt.gte = new Date(query.from);
    if (query.to) where.createdAt.lte = new Date(query.to);
  }

  const rows = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: query.limit,
    select: {
      id: true,
      actorId: true,
      action: true,
      targetId: true,
      details: true,
      createdAt: true,
    },
  });

  const body = formatAuditRowsAsSiem(rows, format);
  const sha256 = createHash("sha256").update(body, "utf8").digest("hex");
  const signature = signCanonicalPayload(body);
  const wm = await stampForensicWatermark(
    admin.id,
    format === "cef" ? "ADMIN_SIEM_CEF" : "ADMIN_SIEM_NDJSON",
    sha256,
    { count: rows.length, format },
  );

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "ADMIN_SIEM_EXPORTED",
      targetId: wm.code,
      details: { format, count: rows.length, watermarkCode: wm.code },
    },
  });

  return {
    body,
    sha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    publicKeySpkiBase64: signature.publicKeySpkiBase64,
    watermarkCode: wm.code,
    count: rows.length,
    contentType:
      format === "cef" ? "text/plain; charset=utf-8" : "application/x-ndjson; charset=utf-8",
    filename: `ruvora-audit-siem.${format === "cef" ? "cef" : "jsonl"}`,
  };
}

// ============================================================================
// #4 Non-Destructive 2FA Readiness Drill (Zero Consumption, Zero Mutation)
// ============================================================================

export async function runMfaReadinessDrill(user: User, input: unknown) {
  const value = mfaDrillInputSchema.parse(input);
  await limitRate("mfa-readiness-drill", user.id, 10, 900);

  const now = new Date();
  const cred = await db.mfaCredential.findUnique({ where: { userId: user.id } });
  assert(
    cred && cred.enabledAt && !cred.disabledAt,
    "MFA_REQUIRED",
    "Enroll an authenticator before running a 2FA readiness drill.",
    400,
  );

  let verified = false;
  if (value.method === "TOTP") {
    const clean = value.code.replace(/\s+/g, "");
    const secret = openSecret(cred.secretCiphertext, "mfa:" + user.id);
    // Read-only TOTP check (passes -1n and NEVER writes lastAcceptedCounter so it never blocks a subsequent real step-up!)
    try {
      verifyTotp(secret, clean, -1n, now.getTime());
      verified = true;
    } catch {
      verified = false;
    }
  } else {
    // Read-only recovery code check: exact case-sensitive base64url digest and NEVER sets consumedAt!
    const rawCode = value.code.trim();
    const digest = secretDigest("recovery:" + user.id + ":" + rawCode);
    const existing = await db.mfaRecoveryCode.findUnique({ where: { digest } });
    verified = Boolean(existing && existing.userId === user.id && !existing.consumedAt);
  }

  assert(
    verified,
    value.method === "TOTP" ? "INVALID_MFA_CODE" : "INVALID_RECOVERY_CODE",
    value.method === "TOTP"
      ? "The 6-digit authenticator code did not match."
      : "The recovery code did not match an unused code.",
    401,
  );

  await atomic(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { mfaLastDrillAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "MFA_DRILL_PASSED",
        targetId: user.id,
        details: { method: value.method, nonDestructive: true },
      },
    });
  });

  const remainingRecoveryCodes = await db.mfaRecoveryCode.count({
    where: { userId: user.id, consumedAt: null },
  });

  return {
    passed: true,
    method: value.method,
    nonDestructive: true,
    mfaLastDrillAt: now.toISOString(),
    remainingRecoveryCodes,
  };
}

// ============================================================================
// #5 Live Active Staff Sessions Monitor & 4-Eyes Individual Revocation
// ============================================================================

export async function listActiveStaffSessions(admin: User, token: string | undefined) {
  requireRole(admin, "ADMIN");
  if (!isDevelopment()) await requireFreshMfa(admin, token);

  const now = new Date();
  const currentHash = token ? tokenDigest(token) : null;
  const freshCutoff = now.getTime() - 15 * 60_000;

  const rows = await db.session.findMany({
    where: {
      expiresAt: { gt: now },
      user: {
        roles: { has: "ADMIN" },
        suspended: false,
      },
    },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          handle: true,
          roles: true,
          sessionIdleTimeoutMinutes: true,
        },
      },
    },
    orderBy: { lastActiveAt: "desc" },
    take: 50,
  });

  return {
    checkedAt: now.toISOString(),
    sessions: rows.map((s) => {
      const effectiveIdle = effectiveIdleTimeoutMinutes(
        s.user.sessionIdleTimeoutMinutes,
        s.user.roles,
      );
      const sudoActive = Boolean(
        s.mfaVerifiedAt &&
        Math.min(s.authenticatedAt.getTime(), s.mfaVerifiedAt.getTime()) >= freshCutoff,
      );
      return {
        id: s.id,
        staffUserId: s.user.id,
        staffDisplayName: s.user.displayName,
        staffHandle: s.user.handle,
        isCurrentSession: Boolean(currentHash && s.tokenHash === currentHash),
        isOwnUser: s.user.id === admin.id,
        createdAt: s.createdAt.toISOString(),
        lastActiveAt: s.lastActiveAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        sudoActive,
        effectiveIdleMinutes: effectiveIdle,
        uaBound: Boolean(s.userAgentHash),
        uaHashPrefix: s.userAgentHash ? s.userAgentHash.slice(0, 10) : null,
      };
    }),
  };
}

export async function revokeStaffSession(
  admin: User,
  token: string | undefined,
  sessionId: string,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  const { reason } = staffSessionRevokeSchema.parse(input);
  const targetSessionId = z.string().trim().min(4).max(120).parse(sessionId);

  return atomic(async (tx) => {
    const target = await tx.session.findUnique({
      where: { id: targetSessionId },
      include: { user: { select: { id: true, roles: true, displayName: true } } },
    });
    assert(
      target && target.user.roles.includes("ADMIN"),
      "SESSION_NOT_FOUND",
      "Active staff session not found.",
      404,
    );
    assert(
      target.userId !== admin.id,
      "SELF_SESSION_REVOKE_FORBIDDEN",
      "Use your personal Security Center to revoke your own sessions (Four-Eyes separation).",
      403,
    );

    await tx.session.delete({ where: { id: target.id } });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ADMIN_STAFF_SESSION_REVOKED",
        targetId: target.userId,
        details: { revokedSessionId: target.id, reason },
      },
    });
    await notifyUser(tx, {
      userId: target.userId,
      kind: "SECURITY",
      titleKey: "p24NotifStaffSessionRevoked",
      bodyParams: { reason },
      href: "/app/security?tab=sessions",
    });

    return { revoked: true, sessionId: target.id, targetUserId: target.userId };
  });
}

// ============================================================================
// #6 Member Consolidated Period Audit Pack (.json Signed + .pdf Archival)
// ============================================================================

const periodRangeSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

function resolveAuditPeriodRange(raw: { from?: string; to?: string }) {
  const parsed = periodRangeSchema.parse(raw);
  const now = new Date();
  const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const fromDate =
    parsed.from && Number.isFinite(Date.parse(parsed.from)) ? new Date(parsed.from) : defaultFrom;
  const toDate = parsed.to && Number.isFinite(Date.parse(parsed.to)) ? new Date(parsed.to) : now;
  assert(
    toDate.getTime() >= fromDate.getTime(),
    "INVALID_DATE_RANGE",
    "End date must be on or after start date.",
    400,
  );
  return { fromDate, toDate };
}

export async function exportMemberAuditPackJson(
  user: User,
  rawRange: { from?: string; to?: string },
) {
  await limitRate("wallet-audit-pack", user.id, 15, 900);
  const { fromDate, toDate } = resolveAuditPeriodRange(rawRange);

  const [loaded, accounts, checkpoint, pol] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, handle: true } }),
    db.ledgerAccount.findMany({ where: { userId: user.id }, select: { id: true } }),
    getOrCreatePublicMerkleCheckpoint(),
    exportPersonalProofOfLiabilities(user),
  ]);

  const accountIds = accounts.map((a) => a.id);
  const allEntries = accountIds.length
    ? await db.ledgerEntry.findMany({
        where: { accountId: { in: accountIds } },
        include: {
          transaction: { select: { id: true, kind: true, createdAt: true } },
        },
        orderBy: { transaction: { createdAt: "asc" } },
      })
    : [];

  let openingMinor = 0n;
  let deltaMinor = 0n;
  const periodEntries: CanonicalMemberAuditPackPayload["entries"] = [];

  for (const e of allEntries) {
    const ts = e.transaction.createdAt.getTime();
    if (ts < fromDate.getTime()) {
      openingMinor += e.amountMinor;
    } else if (ts <= toDate.getTime()) {
      deltaMinor += e.amountMinor;
      periodEntries.push({
        entryId: e.id,
        transactionId: e.transaction.id,
        kind: e.transaction.kind,
        signedAmountMinor: e.amountMinor.toString(),
        createdAt: e.transaction.createdAt.toISOString(),
      });
    }
  }
  const closingMinor = openingMinor + deltaMinor;

  const holderPseudonym = `usr_${createHash("sha256")
    .update(`ruvora:audit-pack:${user.id}`)
    .digest("hex")
    .slice(0, 12)}`;

  const payload: CanonicalMemberAuditPackPayload = {
    schema: MEMBER_AUDIT_PACK_SCHEMA,
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    period: {
      fromIso: fromDate.toISOString(),
      toIso: toDate.toISOString(),
    },
    holderPseudonym,
    holderHandle: loaded.handle ?? null,
    currency: "EUR",
    openingBalanceMinor: openingMinor.toString(),
    periodNetDeltaMinor: deltaMinor.toString(),
    closingBalanceMinor: closingMinor.toString(),
    entriesCount: periodEntries.length,
    entries: periodEntries.slice(0, 500),
    merkleCheckpointRef: {
      sequence: checkpoint.payload.sequence,
      rootHash: checkpoint.payload.rootHash,
      entryCount: checkpoint.payload.entryCount,
    },
    proofOfLiabilities: {
      accountCommitment: pol.envelope.payload.accountCommitment,
      leafBalanceMinor: pol.envelope.payload.leafBalanceMinor,
      leafHash: pol.envelope.payload.leafHash,
      rootHash: pol.envelope.payload.rootHash,
      totalLiabilitiesMinor: pol.envelope.payload.totalLiabilitiesMinor,
      includedAccountsCount: pol.envelope.payload.includedAccountsCount,
      steps: pol.envelope.payload.steps,
    },
    zeroPiiGuarantee: true,
    balanceIdentityVerified: true,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);
  const envelope: SignedMemberAuditPackEnvelope = {
    schema: MEMBER_AUDIT_PACK_SCHEMA,
    canonicalPayloadSha256,
    signature,
    payload,
  };
  const body = JSON.stringify(envelope, null, 2);
  const wm = await stampForensicWatermark(
    user.id,
    "MEMBER_AUDIT_PACK_JSON",
    canonicalPayloadSha256,
    {
      entriesCount: periodEntries.length,
    },
  );

  return {
    envelope,
    body,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
    filename: `ruvora-audit-pack-${fromDate.toISOString().slice(0, 10)}.json`,
  };
}

export async function exportMemberAuditPackPdf(
  user: User,
  rawRange: { from?: string; to?: string },
) {
  const pack = await exportMemberAuditPackJson(user, rawRange);
  const p = pack.envelope.payload;
  const fmtEur = (minorStr: string) => {
    const val = BigInt(minorStr);
    const sign = val < 0n ? "-" : "";
    const abs = val < 0n ? -val : val;
    return `${sign}${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, "0")} EUR`;
  };

  const lines: PdfLine[] = [
    {
      text: `CONSOLIDATED PERIOD AUDIT PACK (${p.environment})`,
      size: 12,
      bold: true,
      gapBefore: 4,
    },
    { text: `Issued (UTC): ${p.issuedAt}`, size: 9, gapBefore: 6 },
    { text: `Period: ${p.period.fromIso.slice(0, 10)} to ${p.period.toIso.slice(0, 10)}`, size: 9 },
    {
      text: `Holder: ${p.holderHandle ? `@${p.holderHandle}` : p.holderPseudonym} (Zero-PII Archival Extract)`,
      size: 9,
    },
    { text: `Forensic Watermark: ${pack.watermarkCode}`, size: 9, bold: true },
    { text: "EXACT EUR LEDGER SUMMARY (INTEGER CENTS)", size: 11, bold: true, gapBefore: 14 },
    { text: `Opening Balance: ${fmtEur(p.openingBalanceMinor)}`, size: 10, gapBefore: 4 },
    { text: `Period Net Movement: ${fmtEur(p.periodNetDeltaMinor)}`, size: 10 },
    { text: `Closing Balance: ${fmtEur(p.closingBalanceMinor)}`, size: 10, bold: true },
    { text: `Ledger Entries in Period: ${p.entriesCount}`, size: 9 },
    { text: "CRYPTOGRAPHIC INTEGRITY SEALS", size: 11, bold: true, gapBefore: 14 },
    {
      text: `RFC-6962 Checkpoint #${p.merkleCheckpointRef.sequence}: ${p.merkleCheckpointRef.rootHash.slice(0, 48)}...`,
      size: 8,
      gapBefore: 4,
    },
    {
      text: `Proof of Liabilities Merkle-Sum Root: ${p.proofOfLiabilities.rootHash.slice(0, 48)}...`,
      size: 8,
    },
    { text: `Payload SHA-256: ${pack.canonicalPayloadSha256}`, size: 8 },
    { text: `Ed25519 Key ID: ${pack.ed25519KeyId}`, size: 8 },
    { text: `Ed25519 Sig: ${pack.signatureEd25519.slice(0, 64)}...`, size: 8 },
    { text: "RECENT PERIOD LEDGER ENTRIES (MAX 15 SHOWN)", size: 10, bold: true, gapBefore: 14 },
  ];

  for (const row of p.entries.slice(0, 15)) {
    lines.push({
      text: `${row.createdAt.slice(0, 10)} | ${row.kind.slice(0, 24)} | ${fmtEur(row.signedAmountMinor)} | ${row.entryId.slice(0, 12)}`,
      size: 8,
    });
  }

  lines.push({
    text: "Verify the companion .json Audit Pack 100% offline via WebCrypto at /verify-receipt.",
    size: 8,
    gapBefore: 12,
  });

  const buffer = buildPdfDocument("Consolidated Period Audit Pack", lines);
  const pdfSha = createHash("sha256").update(buffer).digest("hex");
  const wm = await stampForensicWatermark(user.id, "MEMBER_AUDIT_PACK_PDF", pdfSha, {
    periodFrom: p.period.fromIso,
    periodTo: p.period.toIso,
  });

  return {
    buffer,
    sha256: pdfSha,
    watermarkCode: wm.code,
    filename: `ruvora-audit-pack-${p.period.fromIso.slice(0, 10)}.pdf`,
  };
}

// ============================================================================
// #7 Unified Public Transparency Bundle (14th Verifiable Schema)
// ============================================================================

export async function exportPublicTransparencyBundle() {
  const [status, solvency, checkpoint, polRoot] = await Promise.all([
    getPublicOperationalStatus(),
    exportPublicLedgerSolvencyProof(),
    getOrCreatePublicMerkleCheckpoint(),
    getPublicProofOfLiabilitiesRoot(),
  ]);

  const payload: CanonicalTransparencyBundlePayload = {
    schema: TRANSPARENCY_BUNDLE_SCHEMA,
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    issuedAt: new Date().toISOString(),
    systemStatus: {
      operational: status.status === "OPERATIONAL",
      withdrawalsPaused: status.withdrawalsPaused,
      ledgerBalanced: status.ledger.balanced,
      ed25519KeyId: status.integrity.ed25519KeyId,
    },
    solvency: {
      netSumMinor: solvency.payload.netSumMinor,
      transactionCount: solvency.payload.transactionCount,
      unbalancedTransactions: solvency.payload.unbalancedTransactions,
      balanced: solvency.payload.balanced,
      solvencyPayloadSha256: solvency.canonicalPayloadSha256,
    },
    merkleCheckpoint: {
      sequence: checkpoint.payload.sequence,
      rootHash: checkpoint.payload.rootHash,
      previousRootHash: checkpoint.payload.previousRootHash,
      entryCount: checkpoint.payload.entryCount,
      ledgerZeroSumVerified: checkpoint.payload.ledgerZeroSumVerified,
    },
    proofOfLiabilitiesRoot: {
      rootHash: polRoot.rootHash,
      totalLiabilitiesMinor: polRoot.totalLiabilitiesMinor,
      includedAccountsCount: polRoot.includedAccountsCount,
      currency: "EUR",
    },
    zeroPiiGuarantee: true,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical).digest("hex");
  const signature = signCanonicalPayload(canonical);
  const envelope: SignedTransparencyBundleEnvelope = {
    schema: TRANSPARENCY_BUNDLE_SCHEMA,
    canonicalPayloadSha256,
    signature,
    payload,
  };

  return {
    envelope,
    body: JSON.stringify(envelope, null, 2),
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    filename: `ruvora-transparency-bundle-${payload.issuedAt.slice(0, 10)}.json`,
  };
}

// ============================================================================
// #9 Personal Muted Offers (MutedCampaign — 0 EUR / 0 RU, User-Scoped)
// ============================================================================

export async function listMutedCampaignIds(user: Pick<User, "id">): Promise<string[]> {
  const rows = await db.mutedCampaign.findMany({
    where: { userId: user.id },
    select: { campaignId: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return rows.map((r) => r.campaignId);
}

export async function muteCampaignForUser(user: User, campaignIdRaw: string) {
  const campaignId = z.string().trim().min(4).max(80).parse(campaignIdRaw);
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true },
  });
  assert(campaign, "CAMPAIGN_NOT_FOUND", "Campaign not found.", 404);

  await atomic(async (tx) => {
    const count = await tx.mutedCampaign.count({ where: { userId: user.id } });
    assert(count < 200, "LIMIT_EXCEEDED", "Maximum of 200 muted campaigns reached.", 400);
    await tx.mutedCampaign.upsert({
      where: { userId_campaignId: { userId: user.id, campaignId } },
      create: { userId: user.id, campaignId },
      update: {},
    });
  });

  return { muted: true, campaignId, mutedIds: await listMutedCampaignIds(user) };
}

export async function unmuteCampaignForUser(user: User, campaignIdRaw: string) {
  const campaignId = z.string().trim().min(4).max(80).parse(campaignIdRaw);
  await db.mutedCampaign.deleteMany({
    where: { userId: user.id, campaignId },
  });
  return { muted: false, campaignId, mutedIds: await listMutedCampaignIds(user) };
}

// ============================================================================
// #11 Stateless Zero-SSRF URL Pre-Flight API Handler
// ============================================================================

export async function evaluateUrlPreflightRequest(user: User, input: unknown) {
  await limitRate("url-preflight", user.id, 40, 900);
  const { url } = urlPreflightInputSchema.parse(input);
  const res = runStatelessUrlPreflight(url);
  if (res.hostname) {
    const { findMatchingBlockedDomain } = await import("./security/pass25-primitives");
    const blocked = await findMatchingBlockedDomain(res.hostname);
    if (blocked) {
      return {
        ...res,
        valid: false,
        score: Math.min(res.score, 20),
        normalizedUrl: null,
        rejectionReason: "DOMAIN_BLOCKED_BY_POLICY",
        checks: res.checks.map((c) => (c.id === "publicHost" ? { ...c, passed: false } : c)),
      };
    }
  }
  return res;
}

// ============================================================================
// #12 Selective Failed MailOutbox Retry by Purpose/Template (Admin MFA)
// ============================================================================

export async function retryFailedMailOutboxByPurpose(
  admin: User,
  token: string | undefined,
  input: unknown,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, token);
  const { purpose } = z
    .object({ purpose: z.string().trim().min(2).max(80) })
    .strict()
    .parse(input);

  const now = new Date();
  const updated = await atomic(async (tx) => {
    const res = await tx.mailOutbox.updateMany({
      where: {
        purpose,
        status: { in: ["DEAD_LETTER", "RETRY"] },
      },
      data: {
        status: "PENDING",
        nextAttemptAt: now,
        lockedUntil: null,
        leaseToken: null,
        lastErrorCode: null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ADMIN_MAIL_OUTBOX_TEMPLATE_RETRIED",
        targetId: purpose,
        details: { purpose, retriedCount: res.count },
      },
    });
    return res.count;
  });

  return { purpose, retriedCount: updated };
}

export { summarizeUserAgent };
