import { z } from "zod";

// ============================================================================
// #1 Ed25519 Detached Cryptographic Signatures (Client & Server Shared Types)
// ============================================================================

export interface Ed25519SignatureBlock {
  algorithm: "Ed25519";
  keyId: string;
  publicKeySpkiBase64: string;
  publicKeyFingerprintSha256?: string;
  signatureBase64Url: string;
}

export interface PublicSigningKeyDocument {
  schema: "ruvora.signing_key.v1";
  algorithm: "Ed25519";
  keyId: string;
  publicKeySpkiBase64: string;
  publicKeyFingerprintSha256: string;
  publicKeyPem: string;
  wellKnownPath: "/.well-known/ruvora-signing-key.json";
  verificationTarget: "/economy#sha256-verifier";
  generatedAt: string;
}

export function extractEd25519Signature(raw: unknown): Ed25519SignatureBlock | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const sig =
    obj.signature && typeof obj.signature === "object" && !Array.isArray(obj.signature)
      ? (obj.signature as Record<string, unknown>)
      : null;
  if (!sig) return null;
  if (
    sig.algorithm !== "Ed25519" ||
    typeof sig.keyId !== "string" ||
    sig.keyId.length < 4 ||
    typeof sig.publicKeySpkiBase64 !== "string" ||
    sig.publicKeySpkiBase64.length < 32 ||
    typeof sig.signatureBase64Url !== "string" ||
    sig.signatureBase64Url.length < 64
  ) {
    return null;
  }
  return {
    algorithm: "Ed25519",
    keyId: sig.keyId,
    publicKeySpkiBase64: sig.publicKeySpkiBase64,
    ...(typeof sig.publicKeyFingerprintSha256 === "string" &&
    /^[a-f0-9]{64}$/i.test(sig.publicKeyFingerprintSha256)
      ? { publicKeyFingerprintSha256: sig.publicKeyFingerprintSha256.toLowerCase() }
      : {}),
    signatureBase64Url: sig.signatureBase64Url,
  };
}

function decodeBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export type Ed25519VerifyStatus = "VERIFIED" | "INVALID" | "UNSUPPORTED";

/**
 * Verifies a detached Ed25519 signature 100% offline in the browser (or Node 22+ WebCrypto)
 * over the exact canonical JSON UTF-8 bytes. Zero network calls required.
 */
export async function verifyEd25519SignatureWebCrypto(
  canonicalText: string,
  signature: Ed25519SignatureBlock,
  overridePublicKeySpkiBase64?: string,
): Promise<{ status: Ed25519VerifyStatus; keyId: string }> {
  const subtle = typeof globalThis !== "undefined" ? globalThis.crypto?.subtle : undefined;
  if (!subtle) {
    return { status: "UNSUPPORTED", keyId: signature.keyId };
  }
  try {
    const spkiBytes = decodeBase64ToBytes(
      overridePublicKeySpkiBase64?.trim() || signature.publicKeySpkiBase64,
    );
    const sigBytes = decodeBase64ToBytes(signature.signatureBase64Url);
    const dataBytes = new TextEncoder().encode(canonicalText);
    const key = await subtle.importKey("spki", spkiBytes, { name: "Ed25519" }, false, ["verify"]);
    const valid = await subtle.verify("Ed25519", key, sigBytes, dataBytes);
    return { status: valid ? "VERIFIED" : "INVALID", keyId: signature.keyId };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotSupportedError") {
      return { status: "UNSUPPORTED", keyId: signature.keyId };
    }
    return { status: "INVALID", keyId: signature.keyId };
  }
}

// ============================================================================
// #2 Local Zero-External-Call Compromised & Weak Password Denylist
// ============================================================================

const COMPROMISED_PASSWORD_DENYLIST = new Set<string>([
  "123456789012",
  "1234567890123",
  "12345678901234",
  "123456789012345",
  "1234567890123456",
  "000000000000",
  "111111111111",
  "999999999999",
  "password1234",
  "password12345",
  "password123456",
  "password1234!",
  "password2024",
  "password2025",
  "password2026",
  "motdepasse12",
  "motdepasse123",
  "motdepasse1234",
  "motdepasse2025",
  "motdepasse2026",
  "qwerty123456",
  "qwertyuiop12",
  "qwertyuiopas",
  "qwertyuiopasd",
  "azerty123456",
  "azertyuiop12",
  "azertyuiopqs",
  "azertyuiopqsd",
  "letmein12345",
  "letmein123456",
  "welcome12345",
  "welcome123456",
  "iloveyou1234",
  "iloveyou12345",
  "admin1234567",
  "admin12345678",
  "administrator1",
  "administrator12",
  "changeme1234",
  "changeme12345",
  "football1234",
  "princess1234",
  "dragon123456",
  "monkey123456",
  "sunshine1234",
  "master123456",
  "trustno12345",
  "passw0rd1234",
  "p@ssword1234",
  "p@ssw0rd1234",
  "ruvora123456",
  "ruvora123456!",
  "ruvora20252026",
  "ruvorapassword",
  "abcdefghijkl",
  "abcdefghijklm",
  "zyxwvutsrqpo",
]);

const KEYBOARD_WALK_PATTERNS = [
  "qwertyuiopas",
  "azertyuiopqs",
  "123456789012",
  "098765432109",
  "abcdefghijkl",
];

export interface PasswordDenylistResult {
  compromised: boolean;
  reason: "DENYLIST" | "REPEATED_CHAR" | "KEYBOARD_WALK" | "CONTAINS_EMAIL" | "BRAND_WEAK" | null;
}

/**
 * Deterministic zero-network password denylist checking top leaked >=12-char passwords,
 * single-character repetitions, keyboard walks, brand-only weak variants, and email reuse.
 */
export function checkPasswordDenylist(password: string, email?: string): PasswordDenylistResult {
  const trimmed = password.trim();
  if (!trimmed) return { compromised: false, reason: null };
  const lower = trimmed.toLowerCase();
  const compact = lower.replace(/[\s._-]+/g, "");

  if (COMPROMISED_PASSWORD_DENYLIST.has(lower) || COMPROMISED_PASSWORD_DENYLIST.has(compact)) {
    return { compromised: true, reason: "DENYLIST" };
  }

  // Single repeated character (e.g. "aaaaaaaaaaaa") or 2-char repetition ("abababababab")
  if (new Set(lower).size <= 2 && lower.length >= 12) {
    return { compromised: true, reason: "REPEATED_CHAR" };
  }

  for (const walk of KEYBOARD_WALK_PATTERNS) {
    if (compact.includes(walk)) {
      return { compromised: true, reason: "KEYBOARD_WALK" };
    }
  }

  // Pure brand + digits/simple suffix (e.g. "ruvora12345678", "Ruvora2026!!!")
  if (/^ruvora[0-9!?.@#$_-]*$/.test(compact)) {
    return { compromised: true, reason: "BRAND_WEAK" };
  }

  if (email) {
    const cleanEmail = email.trim().toLowerCase();
    const localPart = cleanEmail.split("@")[0] ?? "";
    if (cleanEmail.length >= 6 && lower.includes(cleanEmail)) {
      return { compromised: true, reason: "CONTAINS_EMAIL" };
    }
    if (localPart.length >= 5 && compact === localPart.replace(/[\s._-]+/g, "")) {
      return { compromised: true, reason: "CONTAINS_EMAIL" };
    }
  }

  return { compromised: false, reason: null };
}

// ============================================================================
// #3 Global Withdrawals Circuit Breaker & Panic Lock State Helpers
// ============================================================================

export const CIRCUIT_BREAKER_TRIPPED_ACTION = "PAYOUT_CIRCUIT_BREAKER_TRIPPED";
export const CIRCUIT_BREAKER_RESET_ACTION = "PAYOUT_CIRCUIT_BREAKER_RESET";
export const CIRCUIT_BREAKER_BLOCKED_ACTION = "PAYOUT_CIRCUIT_BREAKER_BLOCKED";

export interface WithdrawalsCircuitBreakerState {
  active: boolean;
  updatedAt: string | null;
  reason: string | null;
  actorId: string | null;
}

export function deriveCircuitBreakerState(
  latestAudit:
    | {
        action: string;
        createdAt: Date | string;
        actorId?: string | null;
        details?: unknown;
      }
    | null
    | undefined,
): WithdrawalsCircuitBreakerState {
  if (!latestAudit) {
    return { active: false, updatedAt: null, reason: null, actorId: null };
  }
  const active = latestAudit.action === CIRCUIT_BREAKER_TRIPPED_ACTION;
  const details =
    latestAudit.details &&
    typeof latestAudit.details === "object" &&
    !Array.isArray(latestAudit.details)
      ? (latestAudit.details as Record<string, unknown>)
      : {};
  const updatedAt =
    latestAudit.createdAt instanceof Date
      ? latestAudit.createdAt.toISOString()
      : String(latestAudit.createdAt);
  return {
    active,
    updatedAt,
    reason: typeof details.reason === "string" ? details.reason : null,
    actorId: latestAudit.actorId ?? null,
  };
}

export const panicLockRequestSchema = z
  .object({
    password: z.string().min(12).max(128),
    confirmation: z.literal("LOCK"),
  })
  .strict();

export const circuitBreakerToggleSchema = z
  .object({
    active: z.boolean(),
    reason: z.string().trim().min(10).max(300),
  })
  .strict();

export const adminUnlockPanicSchema = z
  .object({
    reason: z.string().trim().min(10).max(300),
  })
  .strict();

export const passkeyRenameSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
  })
  .strict();

// ============================================================================
// #4 CSP Violation Report Sanitizer (Zero-PII, Bounded Payload <= 8 KB)
// ============================================================================

export const MAX_CSP_REPORT_BYTES = 8192;

export interface SanitizedCspViolation {
  documentUri: string;
  blockedUri: string;
  violatedDirective: string;
  effectiveDirective: string;
  disposition: string;
  statusCode: number | null;
}

function stripUrlQueryAndFragment(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    trimmed === "inline" ||
    trimmed === "eval" ||
    trimmed === "self" ||
    trimmed === "data" ||
    trimmed === "blob"
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return `${parsed.origin}${parsed.pathname}`.slice(0, 160);
  } catch {
    return trimmed.split(/[?#]/)[0]!.slice(0, 160);
  }
}

function cleanToken(raw: unknown, maxLen = 80): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Parses both legacy `application/csp-report` and W3C `application/reports+json`,
 * stripping query strings & fragments so zero tokens/PII ever reach `AuditLog`.
 */
export function sanitizeCspViolationReport(rawText: string): SanitizedCspViolation[] {
  if (!rawText || rawText.length > MAX_CSP_REPORT_BYTES) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return [];
  }

  const out: SanitizedCspViolation[] = [];

  const pushBody = (body: Record<string, unknown>) => {
    const effective = cleanToken(
      body.effectiveDirective ?? body["effective-directive"] ?? body.violatedDirective ?? "",
      64,
    );
    const violated = cleanToken(
      body.violatedDirective ?? body["violated-directive"] ?? effective,
      64,
    );
    const documentUri = stripUrlQueryAndFragment(body.documentURL ?? body["document-uri"]);
    const blockedUri = stripUrlQueryAndFragment(body.blockedURL ?? body["blocked-uri"]);
    if (!effective && !violated && !blockedUri) return;
    const statusRaw = body.statusCode ?? body["status-code"];
    const statusCode =
      typeof statusRaw === "number" && Number.isInteger(statusRaw) ? statusRaw : null;
    out.push({
      documentUri,
      blockedUri,
      violatedDirective: violated || effective || "unknown",
      effectiveDirective: effective || violated || "unknown",
      disposition: cleanToken(body.disposition, 24) || "enforce",
      statusCode,
    });
  };

  if (Array.isArray(parsed)) {
    for (const item of parsed.slice(0, 5)) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (rec.type === "csp-violation" && rec.body && typeof rec.body === "object") {
          pushBody(rec.body as Record<string, unknown>);
        }
      }
    }
  } else if (parsed && typeof parsed === "object") {
    const rec = parsed as Record<string, unknown>;
    const legacy = rec["csp-report"];
    if (legacy && typeof legacy === "object" && !Array.isArray(legacy)) {
      pushBody(legacy as Record<string, unknown>);
    } else if (rec.body && typeof rec.body === "object" && !Array.isArray(rec.body)) {
      pushBody(rec.body as Record<string, unknown>);
    } else if ("violated-directive" in rec || "effective-directive" in rec) {
      pushBody(rec);
    }
  }

  return out.slice(0, 5);
}

// ============================================================================
// #5 Admin Zero-Trust Threat Radar Summarizer (24h / 7d)
// ============================================================================

export type ThreatRadarWindow = "24h" | "7d";

export interface ThreatRadarCounts {
  loginBurstCount: number;
  payoutCooldownBlockedCount: number;
  ssrfBlockedCount: number;
  cspViolationCount: number;
  panicLockCount: number;
  circuitBreakerBlockedCount: number;
  canaryHoneypotTrips?: number;
  adminIpBlocks?: number;
  withdrawalStructuringBlocks?: number;
  memberIpBlocks?: number;
  concurrentIpJumps?: number;
  exportBurstBlocks?: number;
  commerceVelocityBlocks?: number;
  apiKeyAnomalies?: number;
}

export interface ThreatRadarSummary extends ThreatRadarCounts {
  window: ThreatRadarWindow;
  canaryHoneypotTrips: number;
  adminIpBlocks: number;
  withdrawalStructuringBlocks: number;
  memberIpBlocks: number;
  concurrentIpJumps: number;
  exportBurstBlocks: number;
  commerceVelocityBlocks: number;
  apiKeyAnomalies: number;
  totalAlerts: number;
  severity: "CALM" | "ELEVATED" | "CRITICAL";
  circuitBreakerActive: boolean;
}

export function summarizeThreatRadar(
  window: ThreatRadarWindow,
  counts: ThreatRadarCounts,
  circuitBreakerActive: boolean,
): ThreatRadarSummary {
  const canaryHoneypotTrips = counts.canaryHoneypotTrips ?? 0;
  const adminIpBlocks = counts.adminIpBlocks ?? 0;
  const withdrawalStructuringBlocks = counts.withdrawalStructuringBlocks ?? 0;
  const memberIpBlocks = counts.memberIpBlocks ?? 0;
  const concurrentIpJumps = counts.concurrentIpJumps ?? 0;
  const exportBurstBlocks = counts.exportBurstBlocks ?? 0;
  const commerceVelocityBlocks = counts.commerceVelocityBlocks ?? 0;
  const apiKeyAnomalies = counts.apiKeyAnomalies ?? 0;
  const totalAlerts =
    counts.loginBurstCount +
    counts.payoutCooldownBlockedCount +
    counts.ssrfBlockedCount +
    counts.cspViolationCount +
    counts.panicLockCount +
    counts.circuitBreakerBlockedCount +
    canaryHoneypotTrips +
    adminIpBlocks +
    withdrawalStructuringBlocks +
    memberIpBlocks +
    concurrentIpJumps +
    exportBurstBlocks +
    commerceVelocityBlocks +
    apiKeyAnomalies;

  const severity: "CALM" | "ELEVATED" | "CRITICAL" =
    circuitBreakerActive ||
    counts.panicLockCount > 0 ||
    canaryHoneypotTrips > 0 ||
    withdrawalStructuringBlocks > 0 ||
    commerceVelocityBlocks >= 2 ||
    apiKeyAnomalies >= 3 ||
    concurrentIpJumps >= 2 ||
    exportBurstBlocks >= 2 ||
    counts.loginBurstCount >= 3 ||
    counts.ssrfBlockedCount >= 3 ||
    adminIpBlocks >= 3
      ? "CRITICAL"
      : totalAlerts > 0
        ? "ELEVATED"
        : "CALM";

  return {
    window,
    ...counts,
    canaryHoneypotTrips,
    adminIpBlocks,
    withdrawalStructuringBlocks,
    memberIpBlocks,
    concurrentIpJumps,
    exportBurstBlocks,
    commerceVelocityBlocks,
    apiKeyAnomalies,
    totalAlerts,
    severity,
    circuitBreakerActive,
  };
}

// ============================================================================
// #6 New Verifiable Artifact Schemas (Balance Attestation, Bundle, Changelog)
// ============================================================================

export interface CanonicalBalanceAttestationPayload {
  schema: "ruvora.balance_attestation.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  currency: "EUR";
  holderHandle: string | null;
  accountPseudonymSha256: string;
  availableMinor: string;
  reservedMinor: string;
  settledPayoutsCount: number;
  settledPayoutsTotalMinor: string;
  ledgerEntriesCount: number;
  disclaimer: string;
}

export interface SignedBalanceAttestationEnvelope {
  payload: CanonicalBalanceAttestationPayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: "/economy#sha256-verifier";
}

export interface BundledLedgerReceiptItem {
  entryId: string;
  transactionId: string;
  kind: string;
  createdAt: string;
  actorSignedAmountMinor: string;
  totalDebitMinor: string;
  totalCreditMinor: string;
  netSumMinor: "0";
  entriesCount: number;
}

export interface CanonicalReceiptsBundlePayload {
  schema: "ruvora.receipts_bundle.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  currency: "EUR";
  holderHandle: string | null;
  accountPseudonymSha256: string;
  fromDate: string | null;
  toDate: string | null;
  receiptCount: number;
  netSignedMinor: string;
  allTransactionsZeroSum: true;
  receipts: BundledLedgerReceiptItem[];
  disclaimer: string;
}

export interface SignedReceiptsBundleEnvelope {
  payload: CanonicalReceiptsBundlePayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: "/economy#sha256-verifier";
}

export interface PublicGovernanceRuleEntry {
  version: string;
  active: boolean;
  createdAt: string;
  marginReserveBps: number | null;
  marginMode: string | null;
  referralDirectBps: number | null;
  referralMaxCount: number | null;
  summaryNote: string;
}

export interface CanonicalGovernanceChangelogPayload {
  schema: "ruvora.governance_changelog.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  checkedAt: string;
  rulesCount: number;
  rules: PublicGovernanceRuleEntry[];
  disclaimer: string;
}

export interface SignedGovernanceChangelogEnvelope {
  payload: CanonicalGovernanceChangelogPayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: "/economy#sha256-verifier";
}

// ============================================================================
// #7 RFC 9116 /.well-known/security.txt Builder & Smart Table Toolbar Helper
// ============================================================================

export function buildSecurityTxtBody(origin: string, now: Date = new Date()): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const expires = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
  return [
    "# Ruvora Security Disclosure Policy (RFC 9116)",
    "Contact: mailto:security@ruvora.example",
    `Expires: ${expires}`,
    "Preferred-Languages: fr, en",
    `Canonical: ${cleanOrigin}/.well-known/security.txt`,
    `Policy: ${cleanOrigin}/privacy`,
    `Encryption: ${cleanOrigin}/.well-known/ruvora-signing-key.json`,
    `Hiring: ${cleanOrigin}/status`,
    "",
  ].join("\n");
}

export function filterTableRows<T>(
  rows: readonly T[],
  query: string,
  extractSearchText: (row: T) => string,
): { items: T[]; total: number; visible: number } {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return { items: [...rows], total: rows.length, visible: rows.length };
  }
  const items = rows.filter((row) => extractSearchText(row).toLowerCase().includes(needle));
  return { items, total: rows.length, visible: items.length };
}
