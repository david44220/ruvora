import { z } from "zod";
import { canonicalizeJson, normalizeSha256Hex } from "./pass18";
import type { Ed25519SignatureBlock } from "./pass21";

// ============================================================================
// #1 Concurrent IP-Jump Anomaly Detector (Zero Plaintext IP, < 15m Window)
// ============================================================================

export const IP_JUMP_WINDOW_MS = 15 * 60_000;
export const IP_JUMP_NOTIFY_DEDUPE_MS = 60 * 60_000;

export interface IpJumpDetectionResult {
  jumped: boolean;
  elapsedSeconds: number | null;
}

/**
 * Pure detector for rapid session network jumps (< 15 minutes) across distinct
 * HMAC-hashed IP network fingerprints. Never touches or stores plaintext IPs.
 */
export function detectIpJumpAnomaly(
  previousIpHash: string | null | undefined,
  previousIpSeenAt: Date | string | number | null | undefined,
  currentIpHash: string | null | undefined,
  nowMs: number = Date.now(),
): IpJumpDetectionResult {
  if (!previousIpHash || !currentIpHash || !previousIpSeenAt) {
    return { jumped: false, elapsedSeconds: null };
  }
  if (previousIpHash === currentIpHash) {
    return { jumped: false, elapsedSeconds: null };
  }
  const prevMs =
    previousIpSeenAt instanceof Date
      ? previousIpSeenAt.getTime()
      : typeof previousIpSeenAt === "number"
        ? previousIpSeenAt
        : Date.parse(previousIpSeenAt);
  if (!Number.isFinite(prevMs)) {
    return { jumped: false, elapsedSeconds: null };
  }
  const deltaMs = nowMs - prevMs;
  if (deltaMs < 0) {
    return { jumped: false, elapsedSeconds: 0 };
  }
  return {
    jumped: deltaMs < IP_JUMP_WINDOW_MS,
    elapsedSeconds: Math.floor(deltaMs / 1000),
  };
}

// ============================================================================
// #2 Export Burst Anomaly Shield (10 Forensic Exports / 10 Min Rolling Cap)
// ============================================================================

export const EXPORT_BURST_MAX_PER_WINDOW = 10;
export const EXPORT_BURST_WINDOW_MINUTES = 10;
export const EXPORT_BURST_WINDOW_MS = EXPORT_BURST_WINDOW_MINUTES * 60_000;

export function isExportBurstExceeded(recentCount: number): boolean {
  return recentCount >= EXPORT_BURST_MAX_PER_WINDOW;
}

// ============================================================================
// #3 RFC 9530 Content-Digest, Strong 64-Hex ETag & Ed25519 SHA-256 Key Pinning
// ============================================================================

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function bytesToBase64Pure(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triplet >> 18) & 0x3f]!;
    out += BASE64_ALPHABET[(triplet >> 12) & 0x3f]!;
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triplet >> 6) & 0x3f]! : "=";
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triplet & 0x3f]! : "=";
  }
  return out;
}

function hexToBytesPure(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64ToBytesPure(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * Formats an exact RFC 9530 `Content-Digest` header value (`sha-256=:<base64>:`)
 * from a 64-character lowercase hexadecimal SHA-256 digest.
 */
export function formatRfc9530ContentDigestSha256(sha256Hex: string): string {
  const normalized = normalizeSha256Hex(sha256Hex);
  if (!normalized) {
    throw new RangeError("Expected a 64-character hexadecimal SHA-256 digest.");
  }
  return `sha-256=:${bytesToBase64Pure(hexToBytesPure(normalized))}:`;
}

/**
 * Formats a strong 64-hex RFC 9110 entity tag (`"<64-hex>"`).
 */
export function formatStrongHexEtag(sha256Hex: string): string {
  const normalized = normalizeSha256Hex(sha256Hex);
  if (!normalized) {
    throw new RangeError("Expected a 64-character hexadecimal SHA-256 digest.");
  }
  return `"${normalized}"`;
}

/**
 * Evaluates an HTTP `If-None-Match` header against a strong 64-hex ETag per RFC 9110 §13.1.2.
 */
export function etagMatchesIfNoneMatch(
  ifNoneMatchHeader: string | null | undefined,
  strongEtag: string,
): boolean {
  if (!ifNoneMatchHeader) return false;
  const trimmed = ifNoneMatchHeader.trim();
  if (!trimmed) return false;
  if (trimmed === "*") return true;
  const target = strongEtag.trim().replace(/^W\//i, "");
  return trimmed
    .split(",")
    .map((part) => part.trim().replace(/^W\//i, ""))
    .some((candidate) => candidate.length > 0 && candidate === target);
}

/**
 * Normalizes a pasted SHA-256 public key fingerprint (accepts raw 64-hex, `sha256:` prefix,
 * or colon/space-separated hex pairs).
 */
export function normalizeKeyPinFingerprint(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const stripped = raw
    .trim()
    .replace(/^sha-?256\s*[:=]\s*/i, "")
    .replace(/[:\s-]+/g, "")
    .toLowerCase();
  return normalizeSha256Hex(stripped);
}

/**
 * Computes the exact 64-hex SHA-256 fingerprint of an Ed25519 SPKI DER public key
 * 100% offline via WebCrypto (browser or Node 22+). Matches server `sha256(spkiDer)`.
 */
export async function computeSpkiFingerprintSha256WebCrypto(
  publicKeySpkiBase64: string,
): Promise<string | null> {
  const subtle = typeof globalThis !== "undefined" ? globalThis.crypto?.subtle : undefined;
  if (!subtle) return null;
  try {
    const der = base64ToBytesPure(publicKeySpkiBase64);
    const digest = await subtle.digest("SHA-256", der);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

export async function sha256BytesWebCrypto(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto subtle API is unavailable.");
  }
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256TextWebCrypto(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const copy = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  copy.set(encoded);
  return sha256BytesWebCrypto(copy);
}

// ============================================================================
// #4 Signed Audit Chain Proof (17th Verifiable Schema: ruvora.audit_chain_proof.v1)
// ============================================================================

export const AUDIT_CHAIN_GENESIS_HASH = "0".repeat(64);

export interface CanonicalAuditChainEntry {
  sequence: number;
  createdAt: string;
  action: string;
  actorPseudonym: string;
  targetRef: string;
  previousHash: string;
  entryHash: string;
}

export interface CanonicalAuditChainProofPayload {
  schema: "ruvora.audit_chain_proof.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  generatedAt: string;
  zeroPiiGuarantee: true;
  genesisHash: string;
  entryCount: number;
  chainHeadHash: string;
  entries: CanonicalAuditChainEntry[];
}

export interface SignedAuditChainProofEnvelope {
  payload: CanonicalAuditChainProofPayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: "/verify-receipt";
}

export function buildAuditChainLinkInput(
  entry: Omit<CanonicalAuditChainEntry, "entryHash">,
): string {
  return canonicalizeJson({
    sequence: entry.sequence,
    createdAt: entry.createdAt,
    action: entry.action,
    actorPseudonym: entry.actorPseudonym,
    targetRef: entry.targetRef,
    previousHash: entry.previousHash,
  });
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedLinks: number;
  brokenAtSequence: number | null;
  reason: string | null;
}

/**
 * Recomputes every SHA-256 link in a `ruvora.audit_chain_proof.v1` payload 100% offline.
 */
export async function verifyAuditChainProofWebCrypto(
  payload: CanonicalAuditChainProofPayload,
): Promise<AuditChainVerificationResult> {
  if (!payload || payload.schema !== "ruvora.audit_chain_proof.v1") {
    return { valid: false, checkedLinks: 0, brokenAtSequence: null, reason: "INVALID_SCHEMA" };
  }
  if (!Array.isArray(payload.entries) || payload.entries.length !== payload.entryCount) {
    return {
      valid: false,
      checkedLinks: 0,
      brokenAtSequence: null,
      reason: "ENTRY_COUNT_MISMATCH",
    };
  }
  const genesis = normalizeSha256Hex(payload.genesisHash);
  if (!genesis) {
    return { valid: false, checkedLinks: 0, brokenAtSequence: null, reason: "INVALID_GENESIS" };
  }
  let expectedPrev = genesis;
  for (let i = 0; i < payload.entries.length; i++) {
    const e = payload.entries[i]!;
    const expectedSeq = i + 1;
    if (e.sequence !== expectedSeq) {
      return {
        valid: false,
        checkedLinks: i,
        brokenAtSequence: expectedSeq,
        reason: "SEQUENCE_GAP",
      };
    }
    if (e.previousHash !== expectedPrev) {
      return {
        valid: false,
        checkedLinks: i,
        brokenAtSequence: e.sequence,
        reason: "PREVIOUS_HASH_MISMATCH",
      };
    }
    const recomputed = await sha256TextWebCrypto(
      buildAuditChainLinkInput({
        sequence: e.sequence,
        createdAt: e.createdAt,
        action: e.action,
        actorPseudonym: e.actorPseudonym,
        targetRef: e.targetRef,
        previousHash: e.previousHash,
      }),
    );
    if (recomputed !== e.entryHash) {
      return {
        valid: false,
        checkedLinks: i,
        brokenAtSequence: e.sequence,
        reason: "ENTRY_HASH_TAMPERED",
      };
    }
    expectedPrev = e.entryHash;
  }
  if (payload.chainHeadHash !== expectedPrev) {
    return {
      valid: false,
      checkedLinks: payload.entries.length,
      brokenAtSequence: payload.entries.length,
      reason: "CHAIN_HEAD_MISMATCH",
    };
  }
  return {
    valid: true,
    checkedLinks: payload.entries.length,
    brokenAtSequence: null,
    reason: null,
  };
}

// ============================================================================
// #5 Read-Only Admin Security Policy Dry-Run Simulator (0 DB Writes)
// ============================================================================

export const ADMIN_POLICY_DRY_RUN_KINDS = [
  "BLOCK_DOMAIN",
  "WITHDRAWAL_STRUCTURING",
  "MEMBER_IP_ENFORCEMENT",
  "CIRCUIT_BREAKER_TRIP",
] as const;
export type AdminPolicyDryRunKind = (typeof ADMIN_POLICY_DRY_RUN_KINDS)[number];

export const adminPolicyDryRunSchema = z
  .object({
    policyKind: z.enum(ADMIN_POLICY_DRY_RUN_KINDS),
    domain: z.string().trim().max(200).optional(),
    structuringMaxPerHour: z.number().int().min(1).max(20).optional(),
    windowMinutes: z.number().int().min(10).max(1440).optional(),
  })
  .strict();

export type AdminPolicyDryRunInput = z.infer<typeof adminPolicyDryRunSchema>;

export interface AdminPolicyDryRunFinding {
  code: string;
  count: number;
  severity: "info" | "warn" | "blocked";
}

export interface AdminPolicyDryRunResult {
  dryRunOnly: true;
  zeroDbWrites: true;
  policyKind: AdminPolicyDryRunKind;
  evaluatedAt: string;
  impactLevel: "LOW" | "MEDIUM" | "HIGH";
  affectedPrimaryCount: number;
  findings: AdminPolicyDryRunFinding[];
  normalizedTarget: string | null;
}

// ============================================================================
// #6 Zero-Upload Document Anchor (18th Verifiable Schema: ruvora.document_anchor.v1)
// ============================================================================

export const DOCUMENT_ANCHOR_CATEGORIES = [
  "CONTRACT",
  "BRIEF",
  "DELIVERABLE",
  "EVIDENCE",
  "RECEIPT",
] as const;
export type DocumentAnchorCategory = (typeof DOCUMENT_ANCHOR_CATEGORIES)[number];

export const MAX_DOCUMENT_ANCHORS_PER_USER = 50;

export const createDocumentAnchorSchema = z
  .object({
    label: z.string().trim().min(2).max(120),
    category: z.enum(DOCUMENT_ANCHOR_CATEGORIES).default("CONTRACT"),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .transform((v) => v.replace(/[/\\]+/g, "_").replace(/[\r\n\t]+/g, " ")),
    fileSizeBytes: z.number().int().min(0).max(10_000_000_000),
    sha256Hex: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/i, "SHA-256 digest must be 64 hexadecimal characters.")
      .transform((v) => v.toLowerCase()),
    note: z.string().trim().max(240).optional().default(""),
  })
  .strict();

export type CreateDocumentAnchorInput = z.infer<typeof createDocumentAnchorSchema>;

export interface DocumentAnchorView {
  id: string;
  label: string;
  category: DocumentAnchorCategory;
  fileName: string;
  fileSizeBytes: string;
  sha256Hex: string;
  note: string;
  createdAt: string;
}

export interface CanonicalDocumentAnchorPayload {
  schema: "ruvora.document_anchor.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  zeroUploadGuarantee: true;
  zeroPiiGuarantee: true;
  anchorId: string;
  holderHandle: string | null;
  holderPseudonymSha256: string;
  label: string;
  category: DocumentAnchorCategory;
  fileName: string;
  fileSizeBytes: string;
  documentSha256: string;
  anchoredAt: string;
  issuedAt: string;
}

export interface SignedDocumentAnchorEnvelope {
  payload: CanonicalDocumentAnchorPayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: "/verify-receipt";
}

// ============================================================================
// #8 Saved Campaign Private Note Schema (Anti-IDOR, 0 EUR / 0 RU)
// ============================================================================

export const savedCampaignNoteSchema = z
  .object({
    privateNote: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v.replace(/[\r\n]+/g, " ")),
  })
  .strict();

// ============================================================================
// #10 Sponsored Event Pre-Flight & Integrity Readiness Scorer (0–100, 0 DB Writes)
// ============================================================================

export const eventPreflightInputSchema = z
  .object({
    title: z.string().trim().max(160).default(""),
    summary: z.string().trim().max(600).default(""),
    rulesText: z.string().trim().max(2000).default(""),
    startAt: z.string().trim().default(""),
    endAt: z.string().trim().default(""),
    reserveMinor: z.union([z.string(), z.number()]).default("0"),
    tiersBps: z.array(z.number().int().min(0).max(10000)).max(20).default([]),
    referenceUrl: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export type EventPreflightInput = z.infer<typeof eventPreflightInputSchema>;

export interface EventPreflightCheck {
  id:
    | "datesCoherent"
    | "tiersSum10000Bps"
    | "escrowCovered"
    | "urlsSafeAndNotBlocked"
    | "twoMfaApproversAvailable"
    | "rulesAndTitleComplete";
  passed: boolean;
  weight: number;
  detail: string;
}

export interface EventPreflightResult {
  score: number;
  grade: "READY" | "ATTENTION" | "BLOCKED";
  checks: EventPreflightCheck[];
}

export function evaluateEventPreflightReadiness(params: {
  title: string;
  summary: string;
  rulesText: string;
  startAtIso: string;
  endAtIso: string;
  reserveMinor: bigint;
  availableBalanceMinor: bigint;
  tiersBps: number[];
  urlSafe: boolean;
  urlRejectionReason: string | null;
  mfaAdminCount: number;
  nowMs?: number;
}): EventPreflightResult {
  const nowMs = params.nowMs ?? Date.now();
  const startMs = Date.parse(params.startAtIso);
  const endMs = Date.parse(params.endAtIso);
  const datesCoherent =
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    endMs > startMs &&
    endMs - startMs >= 60 * 60_000 &&
    endMs > nowMs;

  const tiersSum = params.tiersBps.reduce((acc, n) => acc + n, 0);
  const tiersValid =
    params.tiersBps.length >= 1 &&
    params.tiersBps.every((n) => Number.isInteger(n) && n > 0) &&
    tiersSum === 10_000;

  const escrowCovered =
    params.reserveMinor > 0n && params.availableBalanceMinor >= params.reserveMinor;

  const rulesComplete =
    params.title.trim().length >= 4 &&
    params.summary.trim().length >= 12 &&
    params.rulesText.trim().length >= 12;

  const twoApprovers = params.mfaAdminCount >= 2;

  const checks: EventPreflightCheck[] = [
    {
      id: "datesCoherent",
      passed: datesCoherent,
      weight: 20,
      detail: datesCoherent ? "Window valid (>= 1h)" : "End must be after start and in the future",
    },
    {
      id: "tiersSum10000Bps",
      passed: tiersValid,
      weight: 25,
      detail: `${tiersSum} / 10000 bps`,
    },
    {
      id: "escrowCovered",
      passed: escrowCovered,
      weight: 20,
      detail: escrowCovered
        ? "Balance covers reserve"
        : "Reserve exceeds available balance or is 0",
    },
    {
      id: "urlsSafeAndNotBlocked",
      passed: params.urlSafe,
      weight: 15,
      detail: params.urlSafe
        ? "No SSRF, IDN homoglyph or blocked domain"
        : (params.urlRejectionReason ?? "URL_BLOCKED"),
    },
    {
      id: "twoMfaApproversAvailable",
      passed: twoApprovers,
      weight: 10,
      detail: `${params.mfaAdminCount} MFA admins`,
    },
    {
      id: "rulesAndTitleComplete",
      passed: rulesComplete,
      weight: 10,
      detail: rulesComplete
        ? "Title, summary & rules present"
        : "Complete title, summary and rules",
    },
  ];

  const score = checks.reduce((acc, c) => acc + (c.passed ? c.weight : 0), 0);
  const hasCriticalBlocker = !tiersValid || !datesCoherent || !params.urlSafe;
  const grade: EventPreflightResult["grade"] = hasCriticalBlocker
    ? "BLOCKED"
    : score >= 90
      ? "READY"
      : "ATTENTION";

  return { score, grade, checks };
}

// ============================================================================
// #14 & #15 Operational Safety Banner & WCAG AAA Double-Encoded Signal Glyphs
// ============================================================================

export type SignalSeverity = "ok" | "warn" | "blocked" | "info";

export function signalGlyph(severity: SignalSeverity): string {
  switch (severity) {
    case "ok":
      return "●";
    case "warn":
      return "▲";
    case "blocked":
      return "■";
    case "info":
      return "◆";
  }
}

export interface OperationalSafetyBannerItem {
  kind: "TRAVEL_LOCK" | "CIRCUIT_BREAKER" | "GUARD_RATCHET_PENDING" | "MEMBER_IP_ALLOWLIST";
  severity: SignalSeverity;
  untilIso: string | null;
  href: string;
}

export interface OperationalSafetyBannerState {
  active: boolean;
  items: OperationalSafetyBannerItem[];
}
