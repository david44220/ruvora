import { z } from "zod";
import type { Ed25519SignatureBlock } from "./pass21";

// ============================================================================
// #1 Forensic Export Watermarks (FWM-...)
// ============================================================================

export const FORENSIC_WATERMARK_PREFIX = "FWM-";

export const forensicWatermarkCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^FWM-[A-F0-9]{12}$/, "Watermark code must match FWM-XXXXXXXXXXXX.");

export interface ForensicWatermarkLookupResult {
  found: boolean;
  watermark: {
    code: string;
    exportKind: string;
    artifactSha256: string | null;
    createdAt: string;
    actorId: string;
    actorHandle: string | null;
    actorDisplayName: string;
    actorRoles: string[];
    metadata: Record<string, unknown> | null;
  } | null;
}

// ============================================================================
// #2 Admin IP/CIDR Allowlist — RFC-Compliant IPv4 & IPv6 BigInt Matcher
// ============================================================================

export const adminIpAllowlistSchema = z
  .object({
    cidrs: z
      .array(z.string().trim().min(3).max(64))
      .max(20, "At most 20 CIDR entries are permitted."),
    reason: z.string().trim().min(6).max(300),
  })
  .strict();

export interface ParsedIpAddress {
  family: 4 | 6;
  value: bigint;
  canonical: string;
}

function parseIpv4ToBigInt(raw: string): bigint | null {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

function formatIpv4(value: bigint): string {
  return [
    Number((value >> 24n) & 255n),
    Number((value >> 16n) & 255n),
    Number((value >> 8n) & 255n),
    Number(value & 255n),
  ].join(".");
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  const lower = raw.toLowerCase();
  const zoneIdx = lower.indexOf("%");
  const clean = zoneIdx >= 0 ? lower.slice(0, zoneIdx) : lower;

  // Handle IPv4-embedded suffix (e.g. ::ffff:127.0.0.1)
  let expandedInput = clean;
  const lastColon = clean.lastIndexOf(":");
  if (lastColon >= 0 && clean.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4ToBigInt(clean.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = Number((v4 >> 16n) & 0xffffn).toString(16);
    const lo = Number(v4 & 0xffffn).toString(16);
    expandedInput = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblSplit = expandedInput.split("::");
  if (dblSplit.length > 2) return null;

  let groups: string[];
  if (dblSplit.length === 2) {
    const left = dblSplit[0] ? dblSplit[0].split(":") : [];
    const right = dblSplit[1] ? dblSplit[1].split(":") : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  } else {
    groups = expandedInput.split(":");
    if (groups.length !== 8) return null;
  }

  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  return value;
}

export function normalizeIpAddress(raw: string | null | undefined): ParsedIpAddress | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  if (cleaned.toLowerCase() === "loopback") {
    cleaned = "127.0.0.1";
  }
  // Strip optional brackets [::1]
  if (cleaned.startsWith("[") && cleaned.endsWith("]")) {
    cleaned = cleaned.slice(1, -1);
  }
  // If IPv4:port, strip port
  if (/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(cleaned)) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf(":"));
  }

  const v4 = parseIpv4ToBigInt(cleaned);
  if (v4 !== null) {
    return { family: 4, value: v4, canonical: formatIpv4(v4) };
  }

  const v6 = parseIpv6ToBigInt(cleaned);
  if (v6 !== null) {
    // Normalize IPv4-mapped IPv6 (::ffff:0:0/96) directly to IPv4 so 127.0.0.1/32 matches ::ffff:127.0.0.1
    const v4MappedPrefix = 0xffffn << 32n;
    if (v6 >> 32n === 0xffffn) {
      const mapped = v6 ^ v4MappedPrefix;
      return { family: 4, value: mapped, canonical: formatIpv4(mapped) };
    }
    return { family: 6, value: v6, canonical: cleaned.toLowerCase() };
  }

  return null;
}

export interface ParsedCidr {
  family: 4 | 6;
  network: bigint;
  prefixLen: number;
  canonical: string;
}

export function parseCidr(raw: string): ParsedCidr | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const slashIdx = trimmed.indexOf("/");
  const ipPart = slashIdx >= 0 ? trimmed.slice(0, slashIdx) : trimmed;
  const prefixPart = slashIdx >= 0 ? trimmed.slice(slashIdx + 1) : null;

  const parsedIp = normalizeIpAddress(ipPart);
  if (!parsedIp) return null;

  const maxBits = parsedIp.family === 4 ? 32 : 128;
  let prefixLen = maxBits;
  if (prefixPart !== null) {
    if (!/^\d{1,3}$/.test(prefixPart)) return null;
    prefixLen = Number(prefixPart);
    if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > maxBits) return null;
  }

  const shift = BigInt(maxBits - prefixLen);
  const fullMask = (1n << BigInt(maxBits)) - 1n;
  const mask = prefixLen === 0 ? 0n : (fullMask << shift) & fullMask;
  const network = parsedIp.value & mask;

  const canonicalIp = parsedIp.family === 4 ? formatIpv4(network) : parsedIp.canonical;
  return {
    family: parsedIp.family,
    network,
    prefixLen,
    canonical: `${canonicalIp}/${prefixLen}`,
  };
}

export function ipMatchesCidr(ipRaw: string | null | undefined, cidrRaw: string): boolean {
  const ip = normalizeIpAddress(ipRaw);
  const cidr = parseCidr(cidrRaw);
  if (!ip || !cidr) return false;

  // Treat IPv4 loopback (127.0.0.1) and IPv6 loopback (::1) cleanly only via explicit family match
  if (ip.family !== cidr.family) return false;
  const maxBits = ip.family === 4 ? 32 : 128;
  if (cidr.prefixLen === 0) return true;
  const shift = BigInt(maxBits - cidr.prefixLen);
  return ip.value >> shift === cidr.network >> shift;
}

export function ipMatchesAnyCidr(
  ipRaw: string | null | undefined,
  cidrs: readonly string[],
): boolean {
  if (cidrs.length === 0) return true;
  return cidrs.some((c) => ipMatchesCidr(ipRaw, c));
}

// ============================================================================
// #3 New-Device Step-Up Challenge & Safe-GET "Not Me" Schemas
// ============================================================================

export const deviceStepUpPolicySchema = z
  .object({
    requireNewDeviceStepUp: z.boolean(),
  })
  .strict();

export const deviceChallengeVerifySchema = z
  .object({
    challengeToken: z.string().trim().min(16).max(160),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Verification code must be a 6-digit number."),
    method: z.enum(["EMAIL_OTP", "TOTP"]).default("EMAIL_OTP"),
  })
  .strict();

export interface TrustedDeviceItem {
  id: string;
  label: string;
  lastSeenAt: string;
  createdAt: string;
  current: boolean;
}

export interface EmergencyAlertInspection {
  valid: boolean;
  expired: boolean;
  consumed: boolean;
  triggerEvent: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
}

// ============================================================================
// #4 Proof of Liabilities — Privacy-Preserving Merkle-Sum Tree (BigInt)
// ============================================================================

export const POL_MERKLE_SUM_SCHEMA = "ruvora.pol_merkle_sum.v1" as const;

export interface MerkleSumStep {
  position: "left" | "right";
  siblingHash: string;
  siblingSumMinor: string;
}

export interface CanonicalProofOfLiabilitiesPayload {
  schema: typeof POL_MERKLE_SUM_SCHEMA;
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  currency: "EUR";
  algorithm: "MERKLE_SUM_SHA256_BIGINT_V1";
  accountPseudonym: string;
  accountCommitment: string;
  leafIndex: number;
  leafBalanceMinor: string;
  leafHash: string;
  rootHash: string;
  totalLiabilitiesMinor: string;
  includedAccountsCount: number;
  steps: MerkleSumStep[];
  zeroPiiGuarantee: true;
  privacyNotice: string;
}

export interface SignedProofOfLiabilitiesEnvelope {
  schema: typeof POL_MERKLE_SUM_SCHEMA;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: CanonicalProofOfLiabilitiesPayload;
}

export interface PublicProofOfLiabilitiesRoot {
  schema: "ruvora.pol_root.v1";
  issuedAt: string;
  currency: "EUR";
  algorithm: "MERKLE_SUM_SHA256_BIGINT_V1";
  rootHash: string;
  totalLiabilitiesMinor: string;
  includedAccountsCount: number;
  zeroPiiGuarantee: true;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256PrefixedWebCrypto(prefixByte: number, text: string): Promise<string> {
  const textBytes = new TextEncoder().encode(text);
  const buf = new Uint8Array(1 + textBytes.length);
  buf[0] = prefixByte;
  buf.set(textBytes, 1);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyMerkleSumProofWebCrypto(input: {
  accountCommitment: string;
  leafBalanceMinor: string;
  expectedLeafHash?: string;
  expectedRootHash: string;
  expectedTotalLiabilitiesMinor: string;
  steps: readonly MerkleSumStep[];
}): Promise<{
  valid: boolean;
  computedRootHash: string;
  computedTotalLiabilitiesMinor: string;
  reason?: string;
}> {
  let currentSum: bigint;
  let expectedTotal: bigint;
  try {
    currentSum = BigInt(input.leafBalanceMinor);
    expectedTotal = BigInt(input.expectedTotalLiabilitiesMinor);
  } catch {
    return {
      valid: false,
      computedRootHash: "",
      computedTotalLiabilitiesMinor: "0",
      reason: "INVALID_BIGINT",
    };
  }

  // Critical solvency invariant: negative balances MUST be rejected fail-closed!
  if (currentSum < 0n || expectedTotal < 0n) {
    return {
      valid: false,
      computedRootHash: "",
      computedTotalLiabilitiesMinor: currentSum.toString(),
      reason: "NEGATIVE_BALANCE_FORBIDDEN",
    };
  }

  let currentHash = await sha256PrefixedWebCrypto(
    0x00,
    `${input.accountCommitment}:${currentSum.toString()}`,
  );

  if (input.expectedLeafHash && currentHash !== input.expectedLeafHash.toLowerCase()) {
    return {
      valid: false,
      computedRootHash: currentHash,
      computedTotalLiabilitiesMinor: currentSum.toString(),
      reason: "LEAF_HASH_MISMATCH",
    };
  }

  for (const step of input.steps) {
    let siblingSum: bigint;
    try {
      siblingSum = BigInt(step.siblingSumMinor);
    } catch {
      return {
        valid: false,
        computedRootHash: currentHash,
        computedTotalLiabilitiesMinor: currentSum.toString(),
        reason: "INVALID_SIBLING_SUM",
      };
    }
    if (siblingSum < 0n) {
      return {
        valid: false,
        computedRootHash: currentHash,
        computedTotalLiabilitiesMinor: currentSum.toString(),
        reason: "NEGATIVE_SIBLING_SUM_FORBIDDEN",
      };
    }
    const sibHash = step.siblingHash.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sibHash)) {
      return {
        valid: false,
        computedRootHash: currentHash,
        computedTotalLiabilitiesMinor: currentSum.toString(),
        reason: "INVALID_SIBLING_HASH",
      };
    }

    const leftHash = step.position === "left" ? sibHash : currentHash;
    const leftSum = step.position === "left" ? siblingSum : currentSum;
    const rightHash = step.position === "left" ? currentHash : sibHash;
    const rightSum = step.position === "left" ? currentSum : siblingSum;

    currentSum = leftSum + rightSum;
    currentHash = await sha256PrefixedWebCrypto(
      0x01,
      `${leftHash}|${leftSum.toString()}|${rightHash}|${rightSum.toString()}`,
    );
  }

  const valid =
    currentHash === input.expectedRootHash.trim().toLowerCase() && currentSum === expectedTotal;
  return {
    valid,
    computedRootHash: currentHash,
    computedTotalLiabilitiesMinor: currentSum.toString(),
    ...(valid ? {} : { reason: "ROOT_OR_SUM_MISMATCH" }),
  };
}

// ============================================================================
// #5 Signed Creator Performance Attestation (0 EUR / 0 RU, Zero Private PII)
// ============================================================================

export const CREATOR_PERFORMANCE_ATTESTATION_SCHEMA =
  "ruvora.creator_performance_attestation.v1" as const;

export interface CanonicalCreatorPerformancePayload {
  schema: typeof CREATOR_PERFORMANCE_ATTESTATION_SCHEMA;
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  issuedAt: string;
  creatorHandle: string | null;
  accountPseudonym: string;
  trustScore: number;
  verifiedAudienceFollowers: number;
  verifiedAudiencePlatform: string | null;
  totalTrackedClicks: number;
  qualifiedSessions: number;
  validatedActivitiesCount: number;
  validationRatePct: number;
  xpTotal: number;
  zeroEurDisclosureGuarantee: true;
  zeroPiiGuarantee: true;
  disclaimer: string;
}

export interface SignedCreatorPerformanceEnvelope {
  schema: typeof CREATOR_PERFORMANCE_ATTESTATION_SCHEMA;
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: CanonicalCreatorPerformancePayload;
}

// ============================================================================
// #6 Public Sponsored Event Prize & Tier Simulator (Exact BigInt 10,000 bps)
// ============================================================================

export type PublicEventTierPresetKey = "TOP_1" | "TOP_3" | "TOP_10" | "TOP_25";

export interface PublicEventTierRow {
  rankFrom: number;
  rankTo: number;
  shareBps: number;
  winnersCount: number;
  tierPoolMinor: bigint;
  perWinnerMinor: bigint;
  remainderMinor: bigint;
}

export interface PublicEventPrizeSimulation {
  preset: PublicEventTierPresetKey;
  poolMinor: bigint;
  totalBps: number;
  participants: number;
  totalAwardedMinor: bigint;
  unallocatedMinor: bigint;
  tiers: PublicEventTierRow[];
}

export const PUBLIC_EVENT_TIER_PRESETS: Record<
  PublicEventTierPresetKey,
  { rankFrom: number; rankTo: number; shareBps: number }[]
> = {
  TOP_1: [{ rankFrom: 1, rankTo: 1, shareBps: 10000 }],
  TOP_3: [
    { rankFrom: 1, rankTo: 1, shareBps: 5000 },
    { rankFrom: 2, rankTo: 2, shareBps: 3000 },
    { rankFrom: 3, rankTo: 3, shareBps: 2000 },
  ],
  TOP_10: [
    { rankFrom: 1, rankTo: 1, shareBps: 3000 },
    { rankFrom: 2, rankTo: 3, shareBps: 3000 },
    { rankFrom: 4, rankTo: 10, shareBps: 4000 },
  ],
  TOP_25: [
    { rankFrom: 1, rankTo: 1, shareBps: 2000 },
    { rankFrom: 2, rankTo: 5, shareBps: 3000 },
    { rankFrom: 6, rankTo: 15, shareBps: 3000 },
    { rankFrom: 16, rankTo: 25, shareBps: 2000 },
  ],
};

/**
 * Exact BigInt largest-remainder tier distribution summing strictly to `poolMinor`
 * when participants >= highest winning rank (0 EUR / 0 RU pedagogical simulation).
 */
export function simulatePublicEventPrizes(input: {
  poolEur: number;
  preset: PublicEventTierPresetKey;
  participants: number;
}): PublicEventPrizeSimulation {
  const safePoolEur = Number.isFinite(input.poolEur)
    ? Math.max(50, Math.min(250_000, Math.round(input.poolEur)))
    : 500;
  const poolMinor = BigInt(safePoolEur) * 100n;
  const participants = Number.isFinite(input.participants)
    ? Math.max(1, Math.min(100_000, Math.round(input.participants)))
    : 50;
  const spec = PUBLIC_EVENT_TIER_PRESETS[input.preset];

  // Largest remainder across tiers
  const raw = spec.map((t) => {
    const num = poolMinor * BigInt(t.shareBps);
    return {
      ...t,
      floor: num / 10000n,
      rem: num % 10000n,
    };
  });
  let allocated = raw.reduce((acc, r) => acc + r.floor, 0n);
  const leftover = poolMinor - allocated;
  const byRem = raw
    .map((r, idx) => ({ idx, rem: r.rem }))
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
  for (let i = 0n; i < leftover; i += 1n) {
    const slot = byRem[Number(i % BigInt(byRem.length))];
    if (slot) raw[slot.idx]!.floor += 1n;
  }

  let totalAwardedMinor = 0n;
  const tiers: PublicEventTierRow[] = raw.map((r) => {
    const maxSlots = r.rankTo - r.rankFrom + 1;
    const activeWinners = Math.max(0, Math.min(maxSlots, participants - r.rankFrom + 1));
    if (activeWinners <= 0) {
      return {
        rankFrom: r.rankFrom,
        rankTo: r.rankTo,
        shareBps: r.shareBps,
        winnersCount: 0,
        tierPoolMinor: r.floor,
        perWinnerMinor: 0n,
        remainderMinor: r.floor,
      };
    }
    const perWinnerMinor = r.floor / BigInt(activeWinners);
    const remainderMinor = r.floor % BigInt(activeWinners);
    totalAwardedMinor += perWinnerMinor * BigInt(activeWinners) + remainderMinor;
    return {
      rankFrom: r.rankFrom,
      rankTo: r.rankTo,
      shareBps: r.shareBps,
      winnersCount: activeWinners,
      tierPoolMinor: r.floor,
      perWinnerMinor,
      remainderMinor,
    };
  });

  allocated = totalAwardedMinor;
  return {
    preset: input.preset,
    poolMinor,
    totalBps: spec.reduce((acc, s) => acc + s.shareBps, 0),
    participants,
    totalAwardedMinor: allocated,
    unallocatedMinor: poolMinor - allocated,
    tiers,
  };
}

// ============================================================================
// #7 Advertiser Campaign Pre-Flight Readiness Scorer (0–100)
// ============================================================================

export interface CampaignPreflightCheckItem {
  id: "budgetCapacity" | "targeting" | "brief" | "destinationUrl" | "schedule" | "webhook";
  passed: boolean;
  weight: number;
}

export interface CampaignPreflightReadiness {
  score: number;
  status: "READY" | "NEEDS_ATTENTION" | "INCOMPLETE";
  checks: CampaignPreflightCheckItem[];
}

export function evaluateCampaignPreflightReadiness(input: {
  budgetEur: number;
  unitPriceEur: number;
  hasAbVariant: boolean;
  targetCountriesCount: number;
  targetPlatformsCount: number;
  briefLength: number;
  destinationUrl: string;
  startsAt?: string;
  endsAt?: string;
  hasWebhookConfigured: boolean;
}): CampaignPreflightReadiness {
  const maxActivities =
    input.unitPriceEur > 0 ? Math.floor(input.budgetEur / input.unitPriceEur) : 0;
  const minCapacity = input.hasAbVariant ? 40 : 20;
  const budgetCapacity = input.budgetEur >= 20 && maxActivities >= minCapacity;

  const targeting = input.targetCountriesCount > 0 || input.targetPlatformsCount > 0;
  const brief = input.briefLength >= 25;

  let destinationUrl = false;
  try {
    const parsed = new URL(input.destinationUrl.trim());
    destinationUrl =
      parsed.protocol === "https:" &&
      Boolean(parsed.hostname) &&
      parsed.hostname !== "localhost" &&
      !parsed.hostname.endsWith(".local");
  } catch {
    destinationUrl = false;
  }

  let schedule = true;
  if (input.startsAt && input.endsAt) {
    const s = Date.parse(input.startsAt);
    const e = Date.parse(input.endsAt);
    schedule = Number.isFinite(s) && Number.isFinite(e) && e > s;
  }

  const checks: CampaignPreflightCheckItem[] = [
    { id: "budgetCapacity", passed: budgetCapacity, weight: 25 },
    { id: "destinationUrl", passed: destinationUrl, weight: 20 },
    { id: "brief", passed: brief, weight: 20 },
    { id: "targeting", passed: targeting, weight: 15 },
    { id: "schedule", passed: schedule, weight: 10 },
    { id: "webhook", passed: input.hasWebhookConfigured, weight: 10 },
  ];

  const score = checks.reduce((acc, c) => acc + (c.passed ? c.weight : 0), 0);
  const status: CampaignPreflightReadiness["status"] =
    score >= 80 ? "READY" : score >= 50 ? "NEEDS_ATTENTION" : "INCOMPLETE";

  return { score, status, checks };
}

// ============================================================================
// #8 Cockpit View Mode Store ("full" | "essential", Zero Hydration Mismatch)
// ============================================================================

export type CockpitViewMode = "full" | "essential";
export const SERVER_COCKPIT_MODE: CockpitViewMode = "full";
const COCKPIT_MODE_KEY = "ruvora_cockpit_mode";

let cachedCockpitMode: CockpitViewMode = "full";
const cockpitListeners = new Set<() => void>();

function readCockpitModeFromStorage(): CockpitViewMode {
  if (typeof window === "undefined") return "full";
  try {
    return window.localStorage.getItem(COCKPIT_MODE_KEY) === "essential" ? "essential" : "full";
  } catch {
    return "full";
  }
}

export function getCockpitModeSnapshot(): CockpitViewMode {
  if (typeof window === "undefined") return SERVER_COCKPIT_MODE;
  const next = readCockpitModeFromStorage();
  if (next !== cachedCockpitMode) cachedCockpitMode = next;
  return cachedCockpitMode;
}

export function setCockpitMode(mode: CockpitViewMode): void {
  cachedCockpitMode = mode;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COCKPIT_MODE_KEY, mode);
    } catch {
      // Ignore private-mode storage restrictions
    }
  }
  for (const listener of cockpitListeners) listener();
}

export function toggleCockpitMode(): CockpitViewMode {
  const next: CockpitViewMode = getCockpitModeSnapshot() === "essential" ? "full" : "essential";
  setCockpitMode(next);
  return next;
}

export function subscribeCockpitMode(listener: () => void): () => void {
  cockpitListeners.add(listener);
  return () => {
    cockpitListeners.delete(listener);
  };
}

// ============================================================================
// #9 Smart Command Palette V8 Entity Jump Parser (@handle, FWM-...)
// ============================================================================

export interface SmartEntityJump {
  kind: "HANDLE" | "WATERMARK";
  label: string;
  href: string;
  badge: string;
}

export function parseSmartCommandJump(rawQuery: string, isAdmin: boolean): SmartEntityJump | null {
  const q = rawQuery.trim();
  if (!q) return null;

  const handleMatch = /^@([a-zA-Z0-9_-]{2,32})$/.exec(q);
  if (handleMatch) {
    const handle = handleMatch[1]!.toLowerCase();
    return {
      kind: "HANDLE",
      label: `/@${handle}`,
      href: `/@${handle}`,
      badge: "Profile",
    };
  }

  const wmMatch = /^(FWM-[A-Fa-f0-9]{4,16})$/i.exec(q);
  if (wmMatch && isAdmin) {
    const code = wmMatch[1]!.toUpperCase();
    return {
      kind: "WATERMARK",
      label: code,
      href: `/admin?tab=audit&watermark=${encodeURIComponent(code)}`,
      badge: "Forensic",
    };
  }

  return null;
}
