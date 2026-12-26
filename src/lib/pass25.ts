import { z } from "zod";
import type { Ed25519SignatureBlock } from "./pass21";

// ============================================================================
// #1 Travel / Vacation Vault Lock (24h .. 336h + 12h Early-Lift Ratchet)
// ============================================================================

export const TRAVEL_LOCK_MIN_HOURS = 24;
export const TRAVEL_LOCK_MAX_HOURS = 336;
export const TRAVEL_LOCK_EARLY_LIFT_MS = 12 * 60 * 60 * 1000;

export const travelLockActivateSchema = z
  .object({
    hours: z.number().int().min(TRAVEL_LOCK_MIN_HOURS).max(TRAVEL_LOCK_MAX_HOURS),
    reason: z
      .string()
      .trim()
      .max(160)
      .optional()
      .default("")
      .refine((v) => !/[\r\n<>]/.test(v), "Reason cannot contain line breaks or HTML brackets."),
    currentPassword: z.string().min(12).max(128),
  })
  .strict();

export const travelLockLiftSchema = z
  .object({
    mode: z.enum(["SCHEDULE_12H", "CANCEL_LIFT", "IMMEDIATE_STRONG"]),
    currentPassword: z.string().min(12).max(128).optional(),
  })
  .strict();

export interface TravelLockStateView {
  active: boolean;
  effectiveState: "INACTIVE" | "ACTIVE" | "LIFT_SCHEDULED";
  lockedUntil: string | null;
  reason: string | null;
  liftScheduledAt: string | null;
  remainingHours: number;
}

export function evaluateTravelLockState(
  input: {
    travelLockUntil?: Date | string | null;
    travelLockReason?: string | null;
    travelLockLiftAt?: Date | string | null;
  },
  nowMs = Date.now(),
): TravelLockStateView {
  const untilMs = input.travelLockUntil ? new Date(input.travelLockUntil).getTime() : 0;
  if (!untilMs || !Number.isFinite(untilMs) || untilMs <= nowMs) {
    return {
      active: false,
      effectiveState: "INACTIVE",
      lockedUntil: null,
      reason: null,
      liftScheduledAt: null,
      remainingHours: 0,
    };
  }
  const liftMs = input.travelLockLiftAt ? new Date(input.travelLockLiftAt).getTime() : 0;
  if (liftMs && Number.isFinite(liftMs) && liftMs <= nowMs) {
    return {
      active: false,
      effectiveState: "INACTIVE",
      lockedUntil: null,
      reason: null,
      liftScheduledAt: null,
      remainingHours: 0,
    };
  }
  const effectiveEndMs = liftMs && liftMs < untilMs ? liftMs : untilMs;
  const remainingHours = Math.max(1, Math.ceil((effectiveEndMs - nowMs) / 3_600_000));
  return {
    active: true,
    effectiveState: liftMs && liftMs > nowMs ? "LIFT_SCHEDULED" : "ACTIVE",
    lockedUntil: new Date(untilMs).toISOString(),
    reason: input.travelLockReason?.trim() || null,
    liftScheduledAt: liftMs && liftMs > nowMs ? new Date(liftMs).toISOString() : null,
    remainingHours,
  };
}

// ============================================================================
// #2 Member Personal IP/CIDR Allowlist Input Schema
// ============================================================================

export const memberIpAllowlistInputSchema = z
  .object({
    entries: z.string().max(4000),
    currentPassword: z.string().min(12).max(128),
  })
  .strict();

export interface MemberIpAllowlistView {
  enabled: boolean;
  cidrs: string[];
  currentIp: string;
  currentIpAllowed: boolean;
  autoClearsOnPasswordReset: true;
}

// ============================================================================
// #3 Withdrawal Structuring Shield & First-Pay Lookalike Shield
// ============================================================================

export const WITHDRAWAL_STRUCTURING_WINDOW_MS = 60 * 60 * 1000;
export const WITHDRAWAL_STRUCTURING_MAX_PER_HOUR = 3;

const CONFUSABLE_TO_LATIN: Record<string, string> = {
  // Cyrillic lookalikes
  а: "a",
  в: "b",
  с: "c",
  е: "e",
  н: "h",
  і: "i",
  ї: "i",
  ј: "j",
  к: "k",
  м: "m",
  о: "o",
  р: "p",
  ѕ: "s",
  т: "t",
  х: "x",
  у: "y",
  // Greek lookalikes
  α: "a",
  β: "b",
  ε: "e",
  ι: "i",
  κ: "k",
  ν: "v",
  ο: "o",
  ρ: "p",
  τ: "t",
  υ: "u",
  χ: "x",
};

export function normalizeAccountForLookalike(raw: string): string {
  const nfkc = raw.normalize("NFKC").toLowerCase();
  let folded = "";
  for (const ch of nfkc) {
    if (/[\s\-_./]/.test(ch)) continue;
    folded += CONFUSABLE_TO_LATIN[ch] ?? ch;
  }
  return folded;
}

export function extractAccountLast4(raw: string): string {
  const compact = raw
    .normalize("NFKC")
    .replace(/[\s\-_./]+/g, "")
    .toUpperCase();
  return compact.slice(-4);
}

export function levenshteinDistance(a: string, b: string, maxCap = 4): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxCap) return maxCap + 1;
  const n = a.length;
  const m = b.length;
  if (n === 0) return Math.min(m, maxCap + 1);
  if (m === 0) return Math.min(n, maxCap + 1);

  let prev = new Array<number>(m + 1);
  let curr = new Array<number>(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;

  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxCap) return maxCap + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m]!;
}

export interface LookalikeCheckResult {
  isLookalike: boolean;
  exactMatchId: string | null;
  matchedLabel: string | null;
  matchedMask: string | null;
  distance: number | null;
  requiredLast4: string;
}

export function detectPayoutLookalike(
  candidateAccount: string,
  savedDestinations: readonly {
    id: string;
    label: string;
    accountMask: string;
    plaintextAccount: string;
  }[],
): LookalikeCheckResult {
  const normCandidate = normalizeAccountForLookalike(candidateAccount);
  const requiredLast4 = extractAccountLast4(candidateAccount);

  for (const dest of savedDestinations) {
    const normSaved = normalizeAccountForLookalike(dest.plaintextAccount);
    if (normCandidate === normSaved) {
      return {
        isLookalike: false,
        exactMatchId: dest.id,
        matchedLabel: dest.label,
        matchedMask: dest.accountMask,
        distance: 0,
        requiredLast4,
      };
    }
  }

  let best: { label: string; mask: string; distance: number } | null = null;
  for (const dest of savedDestinations) {
    const normSaved = normalizeAccountForLookalike(dest.plaintextAccount);
    if (normCandidate.length < 6 || normSaved.length < 6) continue;
    const dist = levenshteinDistance(normCandidate, normSaved, 2);
    if (dist >= 1 && dist <= 2) {
      if (!best || dist < best.distance) {
        best = { label: dest.label, mask: dest.accountMask, distance: dist };
      }
    }
  }

  if (best) {
    return {
      isLookalike: true,
      exactMatchId: null,
      matchedLabel: best.label,
      matchedMask: best.mask,
      distance: best.distance,
      requiredLast4,
    };
  }

  return {
    isLookalike: false,
    exactMatchId: null,
    matchedLabel: null,
    matchedMask: null,
    distance: null,
    requiredLast4,
  };
}

// ============================================================================
// #4 Selective Session Revocation Schema
// ============================================================================

export const selectiveSessionRevokeSchema = z
  .object({
    sessionIds: z.array(z.string().trim().min(4).max(128)).min(1).max(50),
  })
  .strict();

// ============================================================================
// #5 Mixed-Script IDN Homoglyph Shield (with RFC 3492 Punycode Decoder) & Blocked Domains
// ============================================================================

const BIDI_OR_ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;

/**
 * Pure RFC 3492 Punycode decoder (zero external dependencies) so `xn--...` labels
 * produced by WHATWG `new URL(...)` are still inspected for mixed-script homoglyphs.
 */
export function decodePunycodeLabel(encoded: string): string | null {
  const lower = encoded.toLowerCase();
  if (!lower.startsWith("xn--")) return lower;
  const input = lower.slice(4);
  const base = 36;
  const tMin = 1;
  const tMax = 26;
  const skew = 38;
  const damp = 700;
  let n = 128;
  let bias = 72;
  let i = 0;

  const output: number[] = [];
  const delim = input.lastIndexOf("-");
  const basicEnd = delim > 0 ? delim : 0;
  for (let j = 0; j < basicEnd; j++) {
    const code = input.charCodeAt(j);
    if (code >= 0x80) return null;
    output.push(code);
  }

  let idx = delim > 0 ? delim + 1 : 0;
  const len = input.length;

  const digitVal = (cp: number): number => {
    if (cp >= 48 && cp <= 57) return cp - 48 + 26; // 0-9 -> 26-35
    if (cp >= 97 && cp <= 122) return cp - 97; // a-z -> 0-25
    return -1;
  };

  const adapt = (deltaRaw: number, numPoints: number, firstTime: boolean): number => {
    let delta = firstTime ? Math.floor(deltaRaw / damp) : deltaRaw >> 1;
    delta += Math.floor(delta / numPoints);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) {
      delta = Math.floor(delta / (base - tMin));
      k += base;
    }
    return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
  };

  while (idx < len) {
    const oldI = i;
    let w = 1;
    for (let k = base; ; k += base) {
      if (idx >= len) return null;
      const digit = digitVal(input.charCodeAt(idx++));
      if (digit < 0) return null;
      if (digit > Math.floor((0x7fffffff - i) / w)) return null;
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    const outLen = output.length + 1;
    bias = adapt(i - oldI, outLen, oldI === 0);
    n += Math.floor(i / outLen);
    if (n > 0x10ffff) return null;
    i %= outLen;
    output.splice(i++, 0, n);
  }

  try {
    return String.fromCodePoint(...output);
  } catch {
    return null;
  }
}

function classifyCharScript(cp: number): "Latin" | "Cyrillic" | "Greek" | "OtherNonAscii" | null {
  if ((cp >= 0x0041 && cp <= 0x005a) || (cp >= 0x0061 && cp <= 0x007a)) return "Latin";
  if ((cp >= 0x00c0 && cp <= 0x024f) || (cp >= 0x1e00 && cp <= 0x1eff)) return "Latin";
  if (cp >= 0x0400 && cp <= 0x052f) return "Cyrillic";
  if ((cp >= 0x0370 && cp <= 0x03ff) || (cp >= 0x1f00 && cp <= 0x1fff)) return "Greek";
  if (cp > 0x7f) return "OtherNonAscii";
  return null;
}

export interface IdnHomoglyphResult {
  suspicious: boolean;
  reason: "MIXED_SCRIPTS" | "BIDI_OR_ZERO_WIDTH" | "INVALID_PUNYCODE" | null;
  scripts: string[];
  decodedHostname: string;
}

export function detectMixedScriptIdnHomoglyph(rawUrlOrHost: string): IdnHomoglyphResult {
  const trimmed = rawUrlOrHost.trim();
  if (!trimmed) {
    return { suspicious: false, reason: null, scripts: [], decodedHostname: "" };
  }
  if (BIDI_OR_ZERO_WIDTH_RE.test(trimmed)) {
    return {
      suspicious: true,
      reason: "BIDI_OR_ZERO_WIDTH",
      scripts: ["Control"],
      decodedHostname: trimmed,
    };
  }

  let host = trimmed;
  if (trimmed.includes("://")) {
    try {
      host = new URL(trimmed).hostname;
    } catch {
      host = trimmed.split("://")[1]?.split(/[/?#:]/)[0] ?? trimmed;
    }
  } else {
    host = trimmed.split(/[/?#:]/)[0] ?? trimmed;
  }

  const labels = host.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  const decodedLabels: string[] = [];
  const allScripts = new Set<string>();

  for (const label of labels) {
    let decoded = label;
    if (label.startsWith("xn--")) {
      const puny = decodePunycodeLabel(label);
      if (puny === null) {
        return {
          suspicious: true,
          reason: "INVALID_PUNYCODE",
          scripts: ["Invalid"],
          decodedHostname: host,
        };
      }
      decoded = puny;
    }
    if (BIDI_OR_ZERO_WIDTH_RE.test(decoded)) {
      return {
        suspicious: true,
        reason: "BIDI_OR_ZERO_WIDTH",
        scripts: ["Control"],
        decodedHostname: decodedLabels.concat(decoded).join("."),
      };
    }
    decodedLabels.push(decoded);

    const labelScripts = new Set<string>();
    for (const ch of decoded) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      const script = classifyCharScript(cp);
      if (script) {
        labelScripts.add(script);
        allScripts.add(script);
      }
    }
    const hasLatin = labelScripts.has("Latin");
    const hasCyrillic = labelScripts.has("Cyrillic");
    const hasGreek = labelScripts.has("Greek");
    if ((hasLatin && hasCyrillic) || (hasLatin && hasGreek) || (hasCyrillic && hasGreek)) {
      return {
        suspicious: true,
        reason: "MIXED_SCRIPTS",
        scripts: [...labelScripts].sort(),
        decodedHostname: decodedLabels.join("."),
      };
    }
  }

  return {
    suspicious: false,
    reason: null,
    scripts: [...allScripts].sort(),
    decodedHostname: decodedLabels.join("."),
  };
}

export function normalizeDomainEntry(raw: string): string | null {
  let clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes("://")) {
    try {
      clean = new URL(clean).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    clean = clean.split(/[/?#:]/)[0] ?? "";
  }
  clean = clean
    .replace(/^\*\./, "")
    .replace(/^www\./, "")
    .replace(/\.$/, "");
  if (clean.length < 4 || clean.length > 253 || !clean.includes(".")) return null;
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(clean)
  ) {
    return null;
  }
  return clean;
}

export function hostMatchesBlockedDomain(hostname: string, blockedDomain: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  const d = blockedDomain.trim().toLowerCase().replace(/\.$/, "");
  if (!h || !d) return false;
  return h === d || h.endsWith(`.${d}`);
}

export const blockedDomainCreateSchema = z
  .object({
    domain: z.string().trim().min(4).max(253),
    reason: z.string().trim().min(6).max(300),
  })
  .strict();

export interface BlockedDomainItem {
  id: string;
  domain: string;
  reason: string;
  createdById: string | null;
  createdAt: string;
}

// ============================================================================
// #6 Account Closure Read-Only Pre-Flight View
// ============================================================================

export interface AccountClosurePreflightCheck {
  id:
    | "notAdmin"
    | "noPendingPayouts"
    | "notTravelLocked"
    | "noActiveCampaigns"
    | "noActiveEvents"
    | "zeroBalanceRecommended";
  severity: "BLOCKER" | "WARNING" | "OK";
  passed: boolean;
  countOrValue: string;
}

export interface AccountClosurePreflightView {
  eligible: boolean;
  zeroDbWrites: true;
  checkedAt: string;
  checks: AccountClosurePreflightCheck[];
  metrics: {
    isAdmin: boolean;
    travelLockActive: boolean;
    pendingPayoutCount: number;
    activeCampaignCount: number;
    activeEventCount: number;
    availableBalanceMinor: string;
    mfaEnabled: boolean;
  };
}

// ============================================================================
// #8 Withdrawal Guard Read-Only Dry-Run Simulator Schema & View
// ============================================================================

export const withdrawalGuardSimulateSchema = z
  .object({
    amountMinor: z.coerce.bigint().min(1n).max(50_000_000n),
    destinationAccount: z.string().trim().min(8).max(160),
    confirmLast4: z.string().trim().min(4).max(4).optional(),
  })
  .strict();

export interface WithdrawalGuardSimCheck {
  id:
    | "accountStatus"
    | "travelLock"
    | "circuitBreaker"
    | "antiAtoCooldown"
    | "structuringVelocity"
    | "personalGuard"
    | "lookalikeShield"
    | "availableBalance";
  passed: boolean;
  code: string;
  detail: string;
}

export interface WithdrawalGuardSimulationResult {
  wouldAllow: boolean;
  zeroDbWrites: true;
  simulatedAt: string;
  amountMinor: string;
  maskedDestination: string;
  firstBlockerCode: string | null;
  firstBlockerDetail: string | null;
  checks: WithdrawalGuardSimCheck[];
}

// ============================================================================
// #9 Staff User 360° Dossier & Signed Backup/Schema Attestation (#15 & #16)
// ============================================================================

export interface BackupAttestationPayload {
  schema: "ruvora.backup_attestation.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  generatedAt: string;
  zeroPiiGuarantee: true;
  prismaMigrationsCount: number;
  latestMigrationName: string | null;
  migrationsFingerprintSha256: string;
  ledgerBalanced: boolean;
  ledgerNetSumMinor: string;
  ledgerTransactionCount: number;
  ledgerUnbalancedTransactions: number;
  latestMerkleCheckpointSequence: number | null;
  latestMerkleRootHash: string | null;
  blockedDomainsCount: number;
  ed25519KeyId: string;
  ed25519PublicKeySha256: string;
}

export interface SignedBackupAttestationEnvelope {
  schema: "ruvora.backup_attestation.v1";
  payload: BackupAttestationPayload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  watermarkCode: string;
}

export interface UserDossier360Payload {
  schema: "ruvora.user_dossier_360.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  generatedAt: string;
  zeroSecretGuarantee: true;
  account: {
    id: string;
    handle: string | null;
    displayName: string;
    roles: string[];
    locale: string;
    kycStatus: string;
    emailVerified: boolean;
    suspended: boolean;
    economicHold: boolean;
    isDemo: boolean;
    createdAt: string;
  };
  securityPosture: {
    mfaEnabled: boolean;
    passkeyCount: number;
    passkeyOnlyLogin: boolean;
    travelLockActive: boolean;
    travelLockUntil: string | null;
    memberIpAllowlistCount: number;
    adminIpAllowlistCount: number;
    activeSessionsCount: number;
    trustedDevicesCount: number;
    activeWatchOnlyKeysCount: number;
    activeCanaryKeysCount: number;
    antiPhishingConfigured: boolean;
    sessionIdleTimeoutMinutes: number;
    mfaLastDrillAt: string | null;
  };
  balancesAndTotals: {
    availableBalanceMinor: string;
    pendingPayoutMinor: string;
    ledgerEntriesCount: number;
    payoutRequestsCount: number;
    validatedActivitiesCount: number;
    disputesCount: number;
    riskEventsLast30d: number;
  };
  recentAuditActions: {
    action: string;
    severity: string;
    createdAt: string;
  }[];
}

export interface SignedUserDossier360Envelope {
  schema: "ruvora.user_dossier_360.v1";
  payload: UserDossier360Payload;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  watermarkCode: string;
}

// ============================================================================
// #10 Offline Checkpoint Anti-Rollback Comparator (A -> B)
// ============================================================================

export interface AntiRollbackCheckItem {
  id:
    | "bothCheckpoints"
    | "sequenceMonotonic"
    | "entryCountMonotonic"
    | "timestampMonotonic"
    | "hashChainLink"
    | "ledgerZeroSum";
  passed: boolean;
  detail: string;
}

export interface CheckpointAntiRollbackResult {
  valid: boolean;
  chainLinkStatus:
    "EXACT_CONSECUTIVE" | "MULTI_STEP_MONOTONIC" | "BROKEN_CHAIN" | "ROLLBACK_DETECTED";
  sequenceA: number | null;
  sequenceB: number | null;
  deltaSequence: number | null;
  deltaEntries: number | null;
  checks: AntiRollbackCheckItem[];
}

export function compareMerkleCheckpointsAntiRollback(
  rawJsonA: string,
  rawJsonB: string,
): CheckpointAntiRollbackResult {
  let parsedA: Record<string, unknown> | null = null;
  let parsedB: Record<string, unknown> | null = null;
  try {
    const a = JSON.parse(rawJsonA);
    const b = JSON.parse(rawJsonB);
    if (a && typeof a === "object" && !Array.isArray(a)) parsedA = a as Record<string, unknown>;
    if (b && typeof b === "object" && !Array.isArray(b)) parsedB = b as Record<string, unknown>;
  } catch {
    // Handled below
  }

  const payloadA =
    parsedA &&
    parsedA.schema === "ruvora.ledger_merkle_checkpoint.v1" &&
    parsedA.payload &&
    typeof parsedA.payload === "object"
      ? (parsedA.payload as Record<string, unknown>)
      : null;
  const payloadB =
    parsedB &&
    parsedB.schema === "ruvora.ledger_merkle_checkpoint.v1" &&
    parsedB.payload &&
    typeof parsedB.payload === "object"
      ? (parsedB.payload as Record<string, unknown>)
      : null;

  if (!payloadA || !payloadB) {
    return {
      valid: false,
      chainLinkStatus: "ROLLBACK_DETECTED",
      sequenceA: null,
      sequenceB: null,
      deltaSequence: null,
      deltaEntries: null,
      checks: [
        {
          id: "bothCheckpoints",
          passed: false,
          detail: "Both inputs must be valid ruvora.ledger_merkle_checkpoint.v1 documents.",
        },
      ],
    };
  }

  const seqA = Number(payloadA.sequence);
  const seqB = Number(payloadB.sequence);
  const countA = Number(payloadA.entryCount);
  const countB = Number(payloadB.entryCount);
  const tsA = Date.parse(String(payloadA.createdAt ?? ""));
  const tsB = Date.parse(String(payloadB.createdAt ?? ""));
  const rootA = typeof payloadA.rootHash === "string" ? payloadA.rootHash.toLowerCase() : "";
  const rootB = typeof payloadB.rootHash === "string" ? payloadB.rootHash.toLowerCase() : "";
  const prevRootB =
    typeof payloadB.previousRootHash === "string" ? payloadB.previousRootHash.toLowerCase() : null;

  const seqOk = Number.isInteger(seqA) && Number.isInteger(seqB) && seqB > seqA;
  const countOk = Number.isInteger(countA) && Number.isInteger(countB) && countB >= countA;
  const tsOk = Number.isFinite(tsA) && Number.isFinite(tsB) && tsB >= tsA;
  const zeroSumOk =
    payloadA.ledgerZeroSumVerified === true && payloadB.ledgerZeroSumVerified === true;

  let chainOk = false;
  let chainStatus: CheckpointAntiRollbackResult["chainLinkStatus"] = "ROLLBACK_DETECTED";
  let chainDetail = "";

  if (!seqOk || !countOk || !tsOk) {
    chainOk = false;
    chainStatus = "ROLLBACK_DETECTED";
    chainDetail = "Monotonic sequence, entry count, or timestamp violated (possible rollback).";
  } else if (seqB === seqA + 1) {
    chainOk = Boolean(rootA && prevRootB && prevRootB === rootA);
    chainStatus = chainOk ? "EXACT_CONSECUTIVE" : "BROKEN_CHAIN";
    chainDetail = chainOk
      ? `Consecutive link verified: Checkpoint #${seqB}.previousRootHash === Checkpoint #${seqA}.rootHash.`
      : `Chain mismatch: Checkpoint #${seqB}.previousRootHash does not match Checkpoint #${seqA}.rootHash.`;
  } else {
    const validHashes = /^[a-f0-9]{64}$/.test(rootA) && /^[a-f0-9]{64}$/.test(rootB);
    const sameEntriesSameRoot = countB > countA || rootA === rootB;
    chainOk = validHashes && sameEntriesSameRoot;
    chainStatus = chainOk ? "MULTI_STEP_MONOTONIC" : "BROKEN_CHAIN";
    chainDetail = chainOk
      ? `Multi-step monotonic progression verified (#${seqA} -> #${seqB}, +${countB - countA} entries).`
      : "Inconsistent root hash for unchanged entry count across checkpoints.";
  }

  const checks: AntiRollbackCheckItem[] = [
    {
      id: "bothCheckpoints",
      passed: true,
      detail: `Comparing Checkpoint #${seqA} -> #${seqB}`,
    },
    {
      id: "sequenceMonotonic",
      passed: seqOk,
      detail: `Sequence ${seqA} -> ${seqB}`,
    },
    {
      id: "entryCountMonotonic",
      passed: countOk,
      detail: `Entries ${countA} -> ${countB}`,
    },
    {
      id: "timestampMonotonic",
      passed: tsOk,
      detail: `${String(payloadA.createdAt)} -> ${String(payloadB.createdAt)}`,
    },
    {
      id: "hashChainLink",
      passed: chainOk,
      detail: chainDetail,
    },
    {
      id: "ledgerZeroSum",
      passed: zeroSumOk,
      detail: zeroSumOk
        ? "Both checkpoints attest zero-sum ledger balance."
        : "Zero-sum flag missing.",
    },
  ];

  const valid = checks.every((c) => c.passed);
  return {
    valid,
    chainLinkStatus: chainStatus,
    sequenceA: Number.isInteger(seqA) ? seqA : null,
    sequenceB: Number.isInteger(seqB) ? seqB : null,
    deltaSequence: seqOk ? seqB - seqA : null,
    deltaEntries: countOk ? countB - countA : null,
    checks,
  };
}

// ============================================================================
// #11 Wallet Period-over-Period N vs N-1 Exact BigInt Delta & Advertiser Runway
// ============================================================================

export interface PeriodMetricDelta {
  current: string;
  previous: string;
  delta: string;
  direction: "UP" | "DOWN" | "FLAT";
  pctChange: number | null;
}

export interface WalletPeriodDeltaView {
  windowDays: 30;
  currentRange: { start: string; end: string };
  previousRange: { start: string; end: string };
  moneyNetMinor: PeriodMetricDelta;
  ruValidatedMicros: PeriodMetricDelta;
  xpEarned: PeriodMetricDelta;
}

export function computeExactPeriodDelta(current: bigint, previous: bigint): PeriodMetricDelta {
  const delta = current - previous;
  const direction: PeriodMetricDelta["direction"] =
    delta > 0n ? "UP" : delta < 0n ? "DOWN" : "FLAT";
  let pctChange: number | null = null;
  if (previous === 0n) {
    pctChange = current === 0n ? 0 : null;
  } else {
    const absPrev = previous < 0n ? -previous : previous;
    const scaled = (delta * 1000n) / absPrev;
    pctChange = Number(scaled) / 10;
  }
  return {
    current: current.toString(),
    previous: previous.toString(),
    delta: delta.toString(),
    direction,
    pctChange,
  };
}

export const ADVERTISER_HORIZON_DAYS = [7, 30, 90] as const;
export type AdvertiserHorizonDays = (typeof ADVERTISER_HORIZON_DAYS)[number];

export interface AdvertiserHorizonRunway {
  horizonDays: AdvertiserHorizonDays;
  spendMinorInHorizon: string;
  burnRateDailyMinor: string;
  remainingEscrowMinor: string;
  estimatedRunwayDays: number | null;
}

export function computeAdvertiserHorizonRunway(input: {
  horizonDays: AdvertiserHorizonDays;
  spendMinorInHorizon: bigint;
  remainingEscrowMinor: bigint;
}): AdvertiserHorizonRunway {
  const safeDays = BigInt(input.horizonDays);
  const spend = input.spendMinorInHorizon > 0n ? input.spendMinorInHorizon : 0n;
  const escrow = input.remainingEscrowMinor > 0n ? input.remainingEscrowMinor : 0n;
  const burnRateDaily = spend / safeDays;
  const estimatedRunwayDays = burnRateDaily > 0n ? Number(escrow / burnRateDaily) : null;
  return {
    horizonDays: input.horizonDays,
    spendMinorInHorizon: spend.toString(),
    burnRateDailyMinor: burnRateDaily.toString(),
    remainingEscrowMinor: escrow.toString(),
    estimatedRunwayDays,
  };
}

// ============================================================================
// #14 Admin Queue SLA Aging Classifier (< 6h, 6-24h, > 24h)
// ============================================================================

export type SlaAgingBucket = "FRESH" | "AGING" | "OVERDUE";

export interface SlaAgingInfo {
  bucket: SlaAgingBucket;
  hoursElapsed: number;
  compactAge: string;
}

export function classifySlaAging(createdAt: Date | string, nowMs = Date.now()): SlaAgingInfo {
  const createdMs = new Date(createdAt).getTime();
  const elapsedMs = Number.isFinite(createdMs) ? Math.max(0, nowMs - createdMs) : 0;
  const hoursElapsed = Math.floor(elapsedMs / 3_600_000);
  const bucket: SlaAgingBucket =
    hoursElapsed < 6 ? "FRESH" : hoursElapsed <= 24 ? "AGING" : "OVERDUE";
  const compactAge =
    hoursElapsed < 1
      ? `${Math.max(1, Math.floor(elapsedMs / 60_000))}m`
      : hoursElapsed < 48
        ? `${hoursElapsed}h`
        : `${Math.floor(hoursElapsed / 24)}d`;
  return { bucket, hoursElapsed, compactAge };
}

// ============================================================================
// #12 & #15 Table Compact External Store & Cmd+K V10 Prefixes + Recent Pages
// ============================================================================

const TABLE_COMPACT_KEY = "ruvora:table-compact";
export const SERVER_TABLE_COMPACT = false;
let cachedTableCompact = false;
const tableCompactListeners = new Set<() => void>();

export function getTableCompactSnapshot(): boolean {
  if (typeof window === "undefined") return SERVER_TABLE_COMPACT;
  try {
    const next = window.localStorage.getItem(TABLE_COMPACT_KEY) === "1";
    if (next !== cachedTableCompact) cachedTableCompact = next;
    return cachedTableCompact;
  } catch {
    return cachedTableCompact;
  }
}

export function setTableCompact(compact: boolean): void {
  cachedTableCompact = compact;
  if (typeof window !== "undefined") {
    try {
      if (compact) window.localStorage.setItem(TABLE_COMPACT_KEY, "1");
      else window.localStorage.removeItem(TABLE_COMPACT_KEY);
    } catch {
      // ignore storage errors
    }
  }
  for (const listener of tableCompactListeners) listener();
}

export function toggleTableCompact(): boolean {
  const next = !getTableCompactSnapshot();
  setTableCompact(next);
  return next;
}

export function subscribeTableCompact(listener: () => void): () => void {
  tableCompactListeners.add(listener);
  return () => {
    tableCompactListeners.delete(listener);
  };
}

export const PALETTE_PREFIXES = ["@sec", "@wallet", "@admin", "@verify"] as const;
export type PalettePrefix = (typeof PALETTE_PREFIXES)[number];

export function parsePalettePrefixQuery(raw: string): {
  prefix: PalettePrefix | null;
  rest: string;
} {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  for (const p of PALETTE_PREFIXES) {
    if (lower === p) return { prefix: p, rest: "" };
    if (lower.startsWith(`${p} `)) {
      return { prefix: p, rest: trimmed.slice(p.length).trim() };
    }
  }
  return { prefix: null, rest: trimmed };
}

const RECENT_PAGES_STORAGE_KEY = "ruvora_recent_pages_v1";
const MAX_RECENT_PAGES = 5;

export interface RecentPageEntry {
  href: string;
  label: string;
  visitedAt: number;
}

export function recordRecentPage(href: string, label: string): RecentPageEntry[] {
  if (typeof window === "undefined") return [];
  const cleanHref = href.trim();
  if (!cleanHref.startsWith("/") || cleanHref.startsWith("//") || cleanHref.includes("#token=")) {
    return getRecentPages();
  }
  const existing = getRecentPages().filter((item) => item.href !== cleanHref);
  const next: RecentPageEntry[] = [
    { href: cleanHref, label: label.trim().slice(0, 60) || cleanHref, visitedAt: Date.now() },
    ...existing,
  ].slice(0, MAX_RECENT_PAGES);
  try {
    window.localStorage.setItem(RECENT_PAGES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function getRecentPages(): RecentPageEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentPageEntry =>
          Boolean(x) &&
          typeof x === "object" &&
          typeof (x as Record<string, unknown>).href === "string" &&
          String((x as Record<string, unknown>).href).startsWith("/") &&
          typeof (x as Record<string, unknown>).label === "string",
      )
      .slice(0, MAX_RECENT_PAGES);
  } catch {
    return [];
  }
}
