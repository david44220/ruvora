import { z } from "zod";
import type { Ed25519SignatureBlock } from "./pass21";
import type { MerkleSumStep as ProofOfLiabilitiesStep } from "./pass23";
import { detectMixedScriptIdnHomoglyph } from "./pass25";

// ============================================================================
// #1 Passkey-Only Sign-In Lock & #2 Custom Member Idle Timeout (Admin 2h Cap)
// ============================================================================

export const ALLOWED_IDLE_TIMEOUT_MINUTES = [15, 60, 1440, 10080] as const;
export type AllowedIdleTimeoutMinutes = (typeof ALLOWED_IDLE_TIMEOUT_MINUTES)[number];

export const ADMIN_MAX_IDLE_TIMEOUT_MINUTES = 120;

export const passkeyOnlyLockUpdateSchema = z
  .object({
    enabled: z.boolean(),
    currentPassword: z.string().min(1).max(256).optional(),
  })
  .strict();

export const sessionIdleTimeoutUpdateSchema = z
  .object({
    idleTimeoutMinutes: z
      .number()
      .int()
      .refine((v): v is AllowedIdleTimeoutMinutes =>
        (ALLOWED_IDLE_TIMEOUT_MINUTES as readonly number[]).includes(v),
      ),
  })
  .strict();

export const mfaDrillInputSchema = z
  .object({
    method: z.enum(["TOTP", "RECOVERY"]),
    code: z.string().trim().min(4).max(32),
  })
  .strict();

export const staffSessionRevokeSchema = z
  .object({
    reason: z.string().trim().min(6).max(240),
  })
  .strict();

export const urlPreflightInputSchema = z
  .object({
    url: z.string().trim().min(4).max(2048),
  })
  .strict();

/**
 * Computes the effective server-enforced session idle timeout in minutes.
 * Accounts carrying the ADMIN role are unconditionally capped at 120 minutes (2h),
 * regardless of user preference.
 */
export function effectiveIdleTimeoutMinutes(
  configuredMinutes: number | null | undefined,
  roles: readonly string[],
): number {
  const base =
    typeof configuredMinutes === "number" &&
    (ALLOWED_IDLE_TIMEOUT_MINUTES as readonly number[]).includes(configuredMinutes)
      ? configuredMinutes
      : 10080;
  if (roles.includes("ADMIN")) {
    return Math.min(base, ADMIN_MAX_IDLE_TIMEOUT_MINUTES);
  }
  return base;
}

// ============================================================================
// #3 Pull-Based Admin SIEM Exporters (NDJSON & ArcSight CEF 0)
// ============================================================================

export interface SiemAuditEventInput {
  id: string;
  createdAtIso: string;
  action: string;
  actorPseudonym: string | null;
  targetId: string | null;
  severity: number; // CEF 0..10
  summary: string;
}

/**
 * Maps an AuditLog action into a standardized CEF severity (0..10).
 */
export function classifyAuditSeverity(action: string): number {
  const upper = action.toUpperCase();
  if (
    upper.includes("PANIC_LOCK") ||
    upper.includes("CANARY_HONEYTOKEN") ||
    upper.includes("CIRCUIT_BREAKER") ||
    upper.includes("ADMIN_IP_BLOCKED") ||
    upper.includes("WITHDRAWAL_STRUCTURING_BLOCKED") ||
    upper.includes("CONCURRENT_IP_JUMP") ||
    upper.includes("DEVICE_CHALLENGE_LOCKED") ||
    upper.includes("UA_MISMATCH")
  ) {
    return 9;
  }
  if (
    upper.includes("BRUTE_FORCE") ||
    upper.includes("SSRF") ||
    upper.includes("COOLDOWN_BLOCKED") ||
    upper.includes("GUARD_BLOCKED") ||
    upper.includes("STAFF_SESSION_REVOKED") ||
    upper.includes("PASSKEY_ONLY") ||
    upper.includes("LOGIN_BLOCKED") ||
    upper.includes("TRAVEL_LOCK_ACTION_BLOCKED") ||
    upper.includes("MEMBER_IP_BLOCKED") ||
    upper.includes("EXPORT_BURST_BLOCKED") ||
    upper.includes("PAYOUT_LOOKALIKE") ||
    upper.includes("IDN_HOMOGLYPH")
  ) {
    return 7;
  }
  if (
    upper.includes("MFA") ||
    upper.includes("PASSWORD") ||
    upper.includes("ALLOWLIST") ||
    upper.includes("WATERMARK") ||
    upper.includes("VIEW_KEY") ||
    upper.includes("TRAVEL_LOCK") ||
    upper.includes("ADMIN")
  ) {
    return 5;
  }
  return 3;
}

export function auditSeverityLabel(score: number): "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" {
  if (score >= 9) return "CRITICAL";
  if (score >= 7) return "HIGH";
  if (score >= 5) return "MEDIUM";
  return "LOW";
}

/**
 * Escapes CEF header fields (`\` and `|`) and strips CR/LF to prevent log forging.
 */
export function escapeCefHeader(raw: string): string {
  return raw
    .replace(/[\r\n\0]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .trim();
}

/**
 * Escapes CEF extension values (`\`, `=`, CR/LF) to prevent SIEM attribute injection.
 */
export function escapeCefExtension(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/=/g, "\\=")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\0/g, "")
    .trim();
}

export function formatCefAuditLine(ev: SiemAuditEventInput): string {
  const sev = Math.max(0, Math.min(10, Math.trunc(ev.severity)));
  const extParts: string[] = [
    `externalId=${escapeCefExtension(ev.id)}`,
    `rt=${escapeCefExtension(ev.createdAtIso)}`,
    `act=${escapeCefExtension(ev.action)}`,
  ];
  if (ev.actorPseudonym) extParts.push(`suser=${escapeCefExtension(ev.actorPseudonym)}`);
  if (ev.targetId) extParts.push(`duid=${escapeCefExtension(ev.targetId)}`);
  if (ev.summary) extParts.push(`msg=${escapeCefExtension(ev.summary.slice(0, 240))}`);

  return [
    "CEF:0",
    "Ruvora",
    "Platform",
    "1.0",
    escapeCefHeader(ev.action),
    escapeCefHeader(ev.action.replace(/_/g, " ")),
    String(sev),
    extParts.join(" "),
  ].join("|");
}

export function formatNdjsonAuditLine(ev: SiemAuditEventInput): string {
  return JSON.stringify({
    schema: "ruvora.siem_event.v1",
    id: ev.id,
    timestamp: ev.createdAtIso,
    action: ev.action,
    severity: Math.max(0, Math.min(10, Math.trunc(ev.severity))),
    actorPseudonym: ev.actorPseudonym,
    targetId: ev.targetId,
    summary: ev.summary.slice(0, 240),
  });
}

// ============================================================================
// #6 Member Consolidated Period Audit Pack (13th Schema)
// & #7 Unified Public Transparency Bundle (14th Schema)
// ============================================================================

export const MEMBER_AUDIT_PACK_SCHEMA = "ruvora.member_audit_pack.v1" as const;
export const TRANSPARENCY_BUNDLE_SCHEMA = "ruvora.transparency_bundle.v1" as const;

export interface CanonicalMemberAuditPackPayload {
  schema: typeof MEMBER_AUDIT_PACK_SCHEMA;
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  period: {
    fromIso: string;
    toIso: string;
  };
  holderPseudonym: string;
  holderHandle: string | null;
  currency: "EUR";
  openingBalanceMinor: string;
  periodNetDeltaMinor: string;
  closingBalanceMinor: string;
  entriesCount: number;
  entries: {
    entryId: string;
    transactionId: string;
    kind: string;
    signedAmountMinor: string;
    createdAt: string;
  }[];
  merkleCheckpointRef: {
    sequence: number;
    rootHash: string;
    entryCount: number;
  };
  proofOfLiabilities: {
    accountCommitment: string;
    leafBalanceMinor: string;
    leafHash: string;
    rootHash: string;
    totalLiabilitiesMinor: string;
    includedAccountsCount: number;
    steps: ProofOfLiabilitiesStep[];
  };
  zeroPiiGuarantee: true;
  balanceIdentityVerified: true;
}

export interface SignedMemberAuditPackEnvelope {
  schema: typeof MEMBER_AUDIT_PACK_SCHEMA;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: CanonicalMemberAuditPackPayload;
}

export interface CanonicalTransparencyBundlePayload {
  schema: typeof TRANSPARENCY_BUNDLE_SCHEMA;
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  systemStatus: {
    operational: boolean;
    withdrawalsPaused: boolean;
    ledgerBalanced: boolean;
    ed25519KeyId: string;
  };
  solvency: {
    netSumMinor: string;
    transactionCount: number;
    unbalancedTransactions: number;
    balanced: boolean;
    solvencyPayloadSha256: string;
  };
  merkleCheckpoint: {
    sequence: number;
    rootHash: string;
    previousRootHash: string | null;
    entryCount: number;
    ledgerZeroSumVerified: boolean;
  };
  proofOfLiabilitiesRoot: {
    rootHash: string;
    totalLiabilitiesMinor: string;
    includedAccountsCount: number;
    currency: "EUR";
  };
  zeroPiiGuarantee: true;
}

export interface SignedTransparencyBundleEnvelope {
  schema: typeof TRANSPARENCY_BUNDLE_SCHEMA;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: CanonicalTransparencyBundlePayload;
}

// ============================================================================
// #8 A/B Statistical Significance Z-Test (95% / 99% Two-Proportion Z-Test)
// ============================================================================

export interface AbSignificanceResult {
  rateA: number;
  rateB: number;
  relativeLiftPct: number;
  zScore: number;
  pValue: number;
  confidence: "99%" | "95%" | "INSUFFICIENT" | "NO_DIFF";
  winner: "A" | "B" | null;
  sampleAdequate: boolean;
}

/**
 * Abramowitz & Stegun 7.1.26 rational approximation for erf(x), |err| < 1.5e-7.
 */
function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

/**
 * Deterministic two-proportion Z-test for A/B campaign comparison (0 EUR / 0 RU).
 */
export function evaluateAbSignificance(input: {
  trialsA: number;
  conversionsA: number;
  trialsB: number;
  conversionsB: number;
}): AbSignificanceResult {
  const nA = Math.max(0, Math.trunc(input.trialsA));
  const nB = Math.max(0, Math.trunc(input.trialsB));
  const cA = Math.max(0, Math.min(nA, Math.trunc(input.conversionsA)));
  const cB = Math.max(0, Math.min(nB, Math.trunc(input.conversionsB)));

  const rateA = nA > 0 ? cA / nA : 0;
  const rateB = nB > 0 ? cB / nB : 0;
  const relativeLiftPct = rateA > 0 ? ((rateB - rateA) / rateA) * 100 : rateB > 0 ? 100 : 0;

  const sampleAdequate = nA >= 30 && nB >= 30 && cA + cB >= 5;
  if (!sampleAdequate) {
    return {
      rateA,
      rateB,
      relativeLiftPct: Math.round(relativeLiftPct * 10) / 10,
      zScore: 0,
      pValue: 1,
      confidence: "INSUFFICIENT",
      winner: null,
      sampleAdequate: false,
    };
  }

  const pooled = (cA + cB) / (nA + nB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  if (se <= 0 || !Number.isFinite(se)) {
    return {
      rateA,
      rateB,
      relativeLiftPct: 0,
      zScore: 0,
      pValue: 1,
      confidence: "NO_DIFF",
      winner: null,
      sampleAdequate: true,
    };
  }

  const zScore = (rateB - rateA) / se;
  const absZ = Math.abs(zScore);
  // Two-tailed p-value = 2 * (1 - Phi(|z|)) = erfc(|z| / sqrt(2))
  const pValue = Math.max(0, Math.min(1, 1 - erfApprox(absZ / Math.SQRT2)));
  const confidence: AbSignificanceResult["confidence"] =
    pValue < 0.01 ? "99%" : pValue < 0.05 ? "95%" : "NO_DIFF";
  const winner: "A" | "B" | null =
    confidence === "99%" || confidence === "95%" ? (rateB > rateA ? "B" : "A") : null;

  return {
    rateA,
    rateB,
    relativeLiftPct: Math.round(relativeLiftPct * 10) / 10,
    zScore: Math.round(zScore * 100) / 100,
    pValue: Math.round(pValue * 10000) / 10000,
    confidence,
    winner,
    sampleAdequate: true,
  };
}

// ============================================================================
// #10 Offline CLI Verification Command Builder (Safe Shell Escaping)
// ============================================================================

function shellSingleQuoteSafe(raw: string): string {
  const safe = raw.replace(/[\r\n\0]/g, "").slice(0, 160);
  return `'${safe.replace(/'/g, "'\\''")}'`;
}

export function buildOfflineCliVerifyCommand(input: {
  filename: string;
  expectedSha256: string;
  keyId?: string | null;
}): string {
  const safeFile = shellSingleQuoteSafe(input.filename || "ruvora-artifact.json");
  const safeSha = input.expectedSha256
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, "");
  const keyComment = input.keyId
    ? ` # Ed25519 keyId=${input.keyId.replace(/[^a-zA-Z0-9_-]/g, "")}`
    : "";
  return `node -e "const fs=require('fs'),c=require('crypto');const j=JSON.parse(fs.readFileSync(${safeFile},'utf8'));const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canon).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';const h=c.createHash('sha256').update(canon(j.payload||j)).digest('hex');console.log(h==='${safeSha}'?'OK SHA-256 MATCH':'MISMATCH',h);"${keyComment}`;
}

// ============================================================================
// #11 Stateless Zero-SSRF URL Pre-Flight Pure Analyzer (0..100)
// ============================================================================

export interface UrlPreflightCheck {
  id: "https" | "publicHost" | "noCredentials" | "cleanUtm" | "mobileFriendly";
  passed: boolean;
}

export interface UrlPreflightResult {
  valid: boolean;
  score: number;
  normalizedUrl: string | null;
  hostname: string | null;
  checks: UrlPreflightCheck[];
  rejectionReason: string | null;
}

const PRIVATE_OR_LOCAL_HOST_RE =
  /^(localhost|.*\.local|.*\.localhost|.*\.home\.arpa|.*\.lan|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|\[?fe80:.*|\[?fc[0-9a-f]{2}:.*|\[?fd[0-9a-f]{2}:.*|\[?::ffff:.*|metadata\.google\.internal)$/i;

export function validateUrlPreflightPure(rawUrl: string): UrlPreflightResult {
  const trimmed = rawUrl.trim();
  const idnCheck = detectMixedScriptIdnHomoglyph(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      score: 0,
      normalizedUrl: null,
      hostname: null,
      checks: [
        { id: "https", passed: false },
        { id: "publicHost", passed: false },
        { id: "noCredentials", passed: true },
        { id: "cleanUtm", passed: false },
        { id: "mobileFriendly", passed: false },
      ],
      rejectionReason: idnCheck.suspicious ? "SUSPICIOUS_IDN_HOMOGLYPH" : "INVALID_URL_SYNTAX",
    };
  }

  const isHttps = parsed.protocol === "https:";
  const host = parsed.hostname.toLowerCase();
  const hostIdn = idnCheck.suspicious ? idnCheck : detectMixedScriptIdnHomoglyph(host);
  const isPublicHost =
    Boolean(host) &&
    host.includes(".") &&
    !PRIVATE_OR_LOCAL_HOST_RE.test(host) &&
    !hostIdn.suspicious;
  const noCredentials = !parsed.username && !parsed.password;
  const suspiciousParams = ["token", "secret", "password", "apikey", "api_key", "auth"];
  const hasLeakedParam = Array.from(parsed.searchParams.keys()).some((k) =>
    suspiciousParams.includes(k.toLowerCase()),
  );
  const cleanUtm = !hasLeakedParam && parsed.href.length <= 512;
  const mobileFriendly = (!parsed.port || parsed.port === "443") && parsed.pathname.length <= 180;

  const checks: UrlPreflightCheck[] = [
    { id: "https", passed: isHttps },
    { id: "publicHost", passed: isPublicHost },
    { id: "noCredentials", passed: noCredentials },
    { id: "cleanUtm", passed: cleanUtm },
    { id: "mobileFriendly", passed: mobileFriendly },
  ];

  const weights: Record<UrlPreflightCheck["id"], number> = {
    https: 30,
    publicHost: 30,
    noCredentials: 15,
    cleanUtm: 15,
    mobileFriendly: 10,
  };
  const score = checks.reduce((acc, c) => acc + (c.passed ? weights[c.id] : 0), 0);
  const valid = isHttps && isPublicHost && noCredentials && !hostIdn.suspicious;

  let rejectionReason: string | null = null;
  if (hostIdn.suspicious) rejectionReason = "SUSPICIOUS_IDN_HOMOGLYPH";
  else if (!isHttps) rejectionReason = "HTTPS_REQUIRED";
  else if (!isPublicHost) rejectionReason = "PRIVATE_OR_LOCAL_HOST_BLOCKED";
  else if (!noCredentials) rejectionReason = "URL_CREDENTIALS_FORBIDDEN";

  return {
    valid,
    score: valid ? score : Math.min(score, 45),
    normalizedUrl: valid ? parsed.toString() : null,
    hostname: host || null,
    checks,
    rejectionReason,
  };
}

// ============================================================================
// #14 Zen Reading Mode External Store (Zero Hydration Mismatch)
// ============================================================================

const ZEN_STORAGE_KEY = "ruvora_zen_reading_mode";
export const SERVER_ZEN_MODE = false;

let cachedZenMode = false;
const zenListeners = new Set<() => void>();

function syncZenDomAttribute(active: boolean) {
  if (typeof document === "undefined") return;
  if (active) {
    document.documentElement.setAttribute("data-zen", "true");
  } else {
    document.documentElement.removeAttribute("data-zen");
  }
}

export function getZenModeSnapshot(): boolean {
  if (typeof window === "undefined") return SERVER_ZEN_MODE;
  try {
    const next = window.localStorage.getItem(ZEN_STORAGE_KEY) === "1";
    if (next !== cachedZenMode) {
      cachedZenMode = next;
    }
    syncZenDomAttribute(cachedZenMode);
    return cachedZenMode;
  } catch {
    return cachedZenMode;
  }
}

export function setZenMode(active: boolean): void {
  cachedZenMode = active;
  if (typeof window !== "undefined") {
    try {
      if (active) window.localStorage.setItem(ZEN_STORAGE_KEY, "1");
      else window.localStorage.removeItem(ZEN_STORAGE_KEY);
    } catch {
      // Ignore restricted storage
    }
  }
  syncZenDomAttribute(active);
  for (const listener of zenListeners) listener();
}

export function toggleZenMode(): boolean {
  const next = !getZenModeSnapshot();
  setZenMode(next);
  return next;
}

export function subscribeZenMode(listener: () => void): () => void {
  zenListeners.add(listener);
  return () => {
    zenListeners.delete(listener);
  };
}
