import { z } from "zod";
import type { Ed25519SignatureBlock } from "./pass21";

// ============================================================================
// Constants & Shared Security Schemas (Pass 22)
// ============================================================================

export const WITHDRAWAL_GUARD_RATCHET_MS = 24 * 60 * 60 * 1000;
export const PAYOUT_DESTINATION_QUARANTINE_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_HISTORY_DEPTH = 5;
export const VIEW_KEY_PREFIX = "ruv_vk_";

export const antiPhishingPhraseSchema = z
  .object({
    phrase: z
      .string()
      .trim()
      .min(6, "Anti-phishing phrase must be at least 6 characters.")
      .max(64, "Anti-phishing phrase must be at most 64 characters.")
      .refine((v) => !/[\r\n<>]/.test(v), "Phrase cannot contain line breaks or HTML brackets."),
    currentPassword: z.string().min(12).max(128),
  })
  .strict();

export const sessionPolicySchema = z
  .object({
    maxConcurrentSessions: z.number().int().min(1).max(10).nullable(),
    strictUserAgentBinding: z.boolean(),
  })
  .strict();

export const withdrawalGuardInputSchema = z
  .object({
    paused: z.boolean(),
    dailyLimitMinor: z.string().trim().regex(/^\d+$/).nullable().optional(),
    maxSingleMinor: z.string().trim().regex(/^\d+$/).nullable().optional(),
    blockedStartHourUtc: z.number().int().min(0).max(23).nullable().optional(),
    blockedEndHourUtc: z.number().int().min(0).max(23).nullable().optional(),
    allowlistOnly: z.boolean(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasStart = val.blockedStartHourUtc !== null && val.blockedStartHourUtc !== undefined;
    const hasEnd = val.blockedEndHourUtc !== null && val.blockedEndHourUtc !== undefined;
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both start and end UTC hours must be specified together.",
        path: ["blockedStartHourUtc"],
      });
    }
    if (val.dailyLimitMinor !== null && val.dailyLimitMinor !== undefined) {
      const limit = BigInt(val.dailyLimitMinor);
      if (limit < 500n || limit > 5_000_000n) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Daily limit must be between €5.00 (500) and €50,000.00 (5000000).",
          path: ["dailyLimitMinor"],
        });
      }
    }
    if (val.maxSingleMinor !== null && val.maxSingleMinor !== undefined) {
      const single = BigInt(val.maxSingleMinor);
      if (single < 500n || single > 5_000_000n) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Single-withdrawal cap must be between €5.00 (500) and €50,000.00 (5000000).",
          path: ["maxSingleMinor"],
        });
      }
    }
  });

export const savedDestinationCreateSchema = z
  .object({
    label: z.string().trim().min(3).max(80),
    account: z.string().trim().min(8).max(160),
    currentPassword: z.string().min(12).max(128),
    confirmLast4: z.string().trim().min(4).max(4).optional(),
  })
  .strict();

export const watchOnlyViewKeyCreateSchema = z
  .object({
    label: z.string().trim().min(2).max(80),
    ttlDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    isCanary: z.boolean().optional().default(false),
    canaryAutoFreeze: z.boolean().optional().default(false),
  })
  .strict();

// ============================================================================
// #2 Withdrawal Guard + 24h Banking Ratchet Pure Logic
// ============================================================================

export interface NormalizedWithdrawalGuard {
  paused: boolean;
  dailyLimitMinor: bigint | null;
  maxSingleMinor?: bigint | null;
  blockedStartHourUtc: number | null;
  blockedEndHourUtc: number | null;
  allowlistOnly: boolean;
}

export interface WithdrawalGuardView {
  paused: boolean;
  dailyLimitMinor: string | null;
  maxSingleMinor?: string | null;
  blockedStartHourUtc: number | null;
  blockedEndHourUtc: number | null;
  allowlistOnly: boolean;
  pendingRelaxation: {
    paused: boolean;
    dailyLimitMinor: string | null;
    maxSingleMinor?: string | null;
    blockedStartHourUtc: number | null;
    blockedEndHourUtc: number | null;
    allowlistOnly: boolean;
  } | null;
  pendingEffectiveAt: string | null;
  updatedAt: string | null;
}

export interface SavedDestinationView {
  id: string;
  label: string;
  accountMask: string;
  quarantineEndsAt: string;
  active: boolean;
  createdAt: string;
}

export interface WatchOnlyViewKeyItem {
  id: string;
  label: string;
  keyPrefix: string;
  isCanary?: boolean;
  canaryAutoFreeze?: boolean;
  canaryTrippedCount?: number;
  lastTrippedAt?: string | null;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  active: boolean;
}

export interface SessionPolicyView {
  maxConcurrentSessions: number | null;
  strictUserAgentBinding: boolean;
}

/**
 * Checks whether an hour (0..23 UTC) falls within a blocked UTC window.
 * Supports both same-day windows (e.g. 09..17) and overnight wrap-around windows (e.g. 22..06).
 * If start === end, all 24 hours are treated as blocked.
 */
export function isHourInBlockedUtcWindow(
  hourUtc: number,
  startUtc: number | null,
  endUtc: number | null,
): boolean {
  if (startUtc === null || endUtc === null) return false;
  if (startUtc === endUtc) return true;
  if (startUtc < endUtc) {
    return hourUtc >= startUtc && hourUtc < endUtc;
  }
  // Overnight wrap-around (e.g. 22:00..06:00 UTC)
  return hourUtc >= startUtc || hourUtc < endUtc;
}

/**
 * Returns true if `next` weakens ANY protection compared to `current`.
 * Tightening applies immediately; relaxing requires a 24h Banking Ratchet cooldown.
 */
export function isGuardRelaxation(
  current: NormalizedWithdrawalGuard,
  next: NormalizedWithdrawalGuard,
): boolean {
  if (current.paused && !next.paused) return true;
  if (current.allowlistOnly && !next.allowlistOnly) return true;
  if (current.dailyLimitMinor !== null) {
    if (next.dailyLimitMinor === null) return true;
    if (next.dailyLimitMinor > current.dailyLimitMinor) return true;
  }
  const curSingle = current.maxSingleMinor ?? null;
  const nextSingle = next.maxSingleMinor ?? null;
  if (curSingle !== null) {
    if (nextSingle === null) return true;
    if (nextSingle > curSingle) return true;
  }
  if (current.blockedStartHourUtc !== null && current.blockedEndHourUtc !== null) {
    if (next.blockedStartHourUtc === null || next.blockedEndHourUtc === null) return true;
    for (let h = 0; h < 24; h++) {
      const wasBlocked = isHourInBlockedUtcWindow(
        h,
        current.blockedStartHourUtc,
        current.blockedEndHourUtc,
      );
      const stillBlocked = isHourInBlockedUtcWindow(
        h,
        next.blockedStartHourUtc,
        next.blockedEndHourUtc,
      );
      if (wasBlocked && !stillBlocked) return true;
    }
  }
  return false;
}

export type WithdrawalGuardBlockReason =
  | "PAUSED"
  | "OVERNIGHT_WINDOW"
  | "SINGLE_LIMIT_EXCEEDED"
  | "DAILY_LIMIT_EXCEEDED"
  | "DESTINATION_NOT_ALLOWLISTED"
  | "DESTINATION_QUARANTINED";

export function evaluateWithdrawalGuardForPayout(
  guard: NormalizedWithdrawalGuard,
  ctx: {
    amountMinor: bigint;
    todayRequestedMinor: bigint;
    now: Date;
    matchedDestination: { quarantineEndsAt: Date } | null;
  },
): { allowed: true } | { allowed: false; reason: WithdrawalGuardBlockReason; detail: string } {
  if (guard.paused) {
    return {
      allowed: false,
      reason: "PAUSED",
      detail: "Personal withdrawal guard pause is active.",
    };
  }
  const hourUtc = ctx.now.getUTCHours();
  if (isHourInBlockedUtcWindow(hourUtc, guard.blockedStartHourUtc, guard.blockedEndHourUtc)) {
    return {
      allowed: false,
      reason: "OVERNIGHT_WINDOW",
      detail: `Withdrawals are blocked during your configured UTC quiet window (${guard.blockedStartHourUtc}:00–${guard.blockedEndHourUtc}:00 UTC).`,
    };
  }
  const maxSingle = guard.maxSingleMinor ?? null;
  if (maxSingle !== null && ctx.amountMinor > maxSingle) {
    return {
      allowed: false,
      reason: "SINGLE_LIMIT_EXCEEDED",
      detail: `Requested payout exceeds your per-transaction single withdrawal cap (${(Number(maxSingle) / 100).toFixed(2)} EUR).`,
    };
  }
  if (guard.dailyLimitMinor !== null) {
    const projected = ctx.todayRequestedMinor + ctx.amountMinor;
    if (projected > guard.dailyLimitMinor) {
      return {
        allowed: false,
        reason: "DAILY_LIMIT_EXCEEDED",
        detail: `Requested payout exceeds your personal daily withdrawal limit (${(Number(guard.dailyLimitMinor) / 100).toFixed(2)} EUR).`,
      };
    }
  }
  if (guard.allowlistOnly) {
    if (!ctx.matchedDestination) {
      return {
        allowed: false,
        reason: "DESTINATION_NOT_ALLOWLISTED",
        detail:
          "Only pre-registered allowlisted payout destinations are accepted while destination allowlist mode is active.",
      };
    }
    if (ctx.matchedDestination.quarantineEndsAt.getTime() > ctx.now.getTime()) {
      return {
        allowed: false,
        reason: "DESTINATION_QUARANTINED",
        detail: `This payout destination is still in its 24h security quarantine until ${ctx.matchedDestination.quarantineEndsAt.toISOString()}.`,
      };
    }
  }
  return { allowed: true };
}

// ============================================================================
// #6 RFC-6962 Binary Merkle Proof Types & Offline WebCrypto Verification
// ============================================================================

export interface MerkleLeafRecord {
  id: string;
  transactionId: string;
  accountId: string;
  amountMinor: string;
  createdAt: string;
}

export interface MerkleProofStep {
  position: "left" | "right";
  hash: string;
}

export interface SignedMerkleCheckpointEnvelope {
  schema: "ruvora.ledger_merkle_checkpoint.v1";
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: {
    sequence: number;
    entryCount: number;
    lastEntryId: string | null;
    rootHash: string;
    previousRootHash: string | null;
    createdAt: string;
    ledgerZeroSumVerified: boolean;
    algorithm: "RFC6962-SHA256";
  };
}

export interface SignedMerkleProofEnvelope {
  schema: "ruvora.ledger_merkle_proof.v1";
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: {
    checkpointSequence: number;
    checkpointCreatedAt: string;
    entryCount: number;
    leafIndex: number;
    leafCanonical: string;
    leafHash: string;
    rootHash: string;
    previousRootHash: string | null;
    steps: MerkleProofStep[];
    algorithm: "RFC6962-SHA256";
  };
}

export interface SignedViewKeyPortfolioEnvelope {
  schema: "ruvora.view_key_portfolio.v1";
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  payload: {
    issuedAt: string;
    keyPrefix: string;
    keyLabel: string;
    accountPseudonym: string;
    handle: string | null;
    currency: "EUR";
    ledgerDerivedBalanceMinor: string;
    totalLedgerEntries: number;
    rewardUnitsMicros: string;
    xpTotal: number;
    eventPointsTotal: number;
    recentEntries: Array<{
      entryId: string;
      transactionId: string;
      kind: string;
      amountMinor: string;
      createdAt: string;
    }>;
    merkleCheckpointRoot: string | null;
    merkleCheckpointSequence: number | null;
    zeroPiiGuarantee: true;
  };
}

export function formatMerkleLeafCanonical(leaf: MerkleLeafRecord): string {
  return `${leaf.id}|${leaf.transactionId}|${leaf.accountId}|${leaf.amountMinor}|${leaf.createdAt}`;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256WebCryptoHex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Verifies an RFC-6962 SHA-256 Merkle inclusion proof 100% offline in the browser (or Node WebCrypto).
 * Leaf hash = SHA256(0x00 || utf8(leafCanonical))
 * Interior node = SHA256(0x01 || leftBytes || rightBytes)
 */
export async function verifyMerkleInclusionProofWebCrypto(input: {
  leafCanonical: string;
  expectedLeafHash?: string;
  rootHash: string;
  steps: MerkleProofStep[];
}): Promise<{ valid: boolean; leafHashHex: string; computedRootHex: string }> {
  const leafPayload = new TextEncoder().encode(input.leafCanonical);
  const leafPreimage = new Uint8Array(1 + leafPayload.byteLength);
  leafPreimage[0] = 0x00;
  leafPreimage.set(leafPayload, 1);

  const leafHashHex = await sha256WebCryptoHex(leafPreimage);
  if (input.expectedLeafHash && leafHashHex !== input.expectedLeafHash.toLowerCase()) {
    return { valid: false, leafHashHex, computedRootHex: "" };
  }

  let currentHex = leafHashHex;
  for (const step of input.steps) {
    if (!/^[a-f0-9]{64}$/i.test(step.hash)) {
      return { valid: false, leafHashHex, computedRootHex: "" };
    }
    const leftBytes = hexToBytes(step.position === "left" ? step.hash : currentHex);
    const rightBytes = hexToBytes(step.position === "left" ? currentHex : step.hash);
    const nodePreimage = new Uint8Array(1 + leftBytes.byteLength + rightBytes.byteLength);
    nodePreimage[0] = 0x01;
    nodePreimage.set(leftBytes, 1);
    nodePreimage.set(rightBytes, 1 + leftBytes.byteLength);
    currentHex = await sha256WebCryptoHex(nodePreimage);
  }

  return {
    valid: currentHex === input.rootHash.trim().toLowerCase(),
    leafHashHex,
    computedRootHex: currentHex,
  };
}

// ============================================================================
// #9 Verify-Receipt Fragment Permalink Helpers (Zero Server Logs)
// ============================================================================

export function buildVerifyReceiptPermalink(params: {
  sha256: string;
  keyId?: string | null;
  label?: string | null;
}): string {
  const qs = new URLSearchParams();
  if (/^[a-f0-9]{64}$/i.test(params.sha256.trim())) {
    qs.set("sha256", params.sha256.trim().toLowerCase());
  }
  if (params.keyId?.trim()) qs.set("keyId", params.keyId.trim());
  if (params.label?.trim()) qs.set("label", params.label.trim().slice(0, 80));
  const hash = qs.toString();
  return hash ? `/verify-receipt#${hash}` : "/verify-receipt";
}

export function parseVerifyReceiptFragment(hash: string): {
  sha256: string;
  keyId: string;
  label: string;
} {
  const clean = hash.replace(/^#/, "");
  if (!clean) return { sha256: "", keyId: "", label: "" };
  const qs = new URLSearchParams(clean);
  const rawSha = (qs.get("sha256") ?? "").trim().toLowerCase();
  const sha256 = /^[a-f0-9]{64}$/.test(rawSha) ? rawSha : "";
  const keyId = (qs.get("keyId") ?? "").trim().slice(0, 64);
  const label = (qs.get("label") ?? "").trim().slice(0, 80);
  return { sha256, keyId, label };
}

// ============================================================================
// #10 Presentation-Only Indicative Multi-Currency & Vector SVG Export
// ============================================================================

export type DisplayCurrencyCode = "EUR" | "USD" | "GBP" | "CHF";

export const INDICATIVE_DISPLAY_CURRENCIES: ReadonlyArray<{
  code: DisplayCurrencyCode;
  symbol: string;
  /** Fixed pedagogical conversion rate in basis points relative to 1 EUR (10000 = 1.0000) */
  rateBpsFromEur: bigint;
}> = [
  { code: "EUR", symbol: "€", rateBpsFromEur: 10_000n },
  { code: "USD", symbol: "$", rateBpsFromEur: 10_800n },
  { code: "GBP", symbol: "£", rateBpsFromEur: 8_500n },
  { code: "CHF", symbol: "CHF", rateBpsFromEur: 9_400n },
];

/**
 * Pure presentation-only currency display formatter using BigInt basis-points math.
 * Internal accounting is ALWAYS 100% exact EUR minor cents.
 */
export function formatIndicativeCurrencyFromEurMinor(
  eurMinor: bigint | string,
  code: DisplayCurrencyCode,
  locale: "en" | "fr" = "fr",
): string {
  const minor = typeof eurMinor === "bigint" ? eurMinor : BigInt(eurMinor || "0");
  const entry =
    INDICATIVE_DISPLAY_CURRENCIES.find((c) => c.code === code) ?? INDICATIVE_DISPLAY_CURRENCIES[0]!;
  const convertedMinor = (minor * entry.rateBpsFromEur + 5_000n) / 10_000n;
  const amount = Number(convertedMinor) / 100;
  try {
    return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
      style: "currency",
      currency: entry.code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${entry.symbol}`;
  }
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface VectorChartBar {
  label: string;
  value: number;
  displayValue: string;
  accent?: string;
}

/**
 * Generates a self-contained, XSS-safe Luxury Warm Futurism SVG chart (no external fonts or scripts).
 */
export function buildVectorBarChartSvg(input: {
  title: string;
  subtitle: string;
  bars: VectorChartBar[];
  generatedAtIso?: string;
}): string {
  const width = 820;
  const bars = input.bars.slice(0, 12);
  const rowH = 44;
  const topPad = 92;
  const bottomPad = 48;
  const height = Math.max(240, topPad + Math.max(1, bars.length) * rowH + bottomPad);
  const maxVal = Math.max(1, ...bars.map((b) => Math.max(0, b.value)));
  const barTrackX = 210;
  const barMaxW = 460;
  const stamp = input.generatedAtIso ?? new Date().toISOString();

  const rowsXml = bars
    .map((bar, idx) => {
      const y = topPad + idx * rowH;
      const pct = Math.max(0, Math.min(1, bar.value / maxVal));
      const fillW = Math.max(4, Math.round(barMaxW * pct));
      const color = bar.accent && /^#[0-9a-f]{3,6}$/i.test(bar.accent) ? bar.accent : "#edbd89";
      return [
        `<text x="28" y="${y + 21}" fill="#f4f0e8" font-family="system-ui,-apple-system,sans-serif" font-size="13" font-weight="600">${escapeXml(bar.label.slice(0, 26))}</text>`,
        `<rect x="${barTrackX}" y="${y + 6}" width="${barMaxW}" height="20" rx="6" fill="#1d1a16" stroke="#332c24" stroke-width="1"/>`,
        `<rect x="${barTrackX}" y="${y + 6}" width="${fillW}" height="20" rx="6" fill="${color}"/>`,
        `<text x="${barTrackX + barMaxW + 14}" y="${y + 21}" fill="#edbd89" font-family="ui-monospace,SFMono-Regular,monospace" font-size="12" font-weight="700">${escapeXml(bar.displayValue.slice(0, 22))}</text>`,
      ].join("");
    })
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(input.title)}">`,
    `<rect width="${width}" height="${height}" rx="18" fill="#0b0a09" stroke="#3a3024" stroke-width="1.5"/>`,
    `<text x="28" y="38" fill="#edbd89" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="700" letter-spacing="1.6">RUVORA · VECTOR ANALYTICS EXPORT</text>`,
    `<text x="28" y="64" fill="#f4f0e8" font-family="system-ui,-apple-system,sans-serif" font-size="20" font-weight="700">${escapeXml(input.title.slice(0, 72))}</text>`,
    `<text x="28" y="82" fill="#b8afa3" font-family="system-ui,-apple-system,sans-serif" font-size="12">${escapeXml(input.subtitle.slice(0, 110))}</text>`,
    rowsXml,
    `<line x1="28" y1="${height - 32}" x2="${width - 28}" y2="${height - 32}" stroke="#2a241d" stroke-width="1"/>`,
    `<text x="28" y="${height - 14}" fill="#8e857a" font-family="ui-monospace,SFMono-Regular,monospace" font-size="10">Generated ${escapeXml(stamp)} · Zero PII · Ruvora Separate Value Systems</text>`,
    `</svg>`,
  ].join("");
}

// ============================================================================
// #12 Persistent Accessibility Preferences (WCAG AAA High Contrast & +12% Scale)
// ============================================================================

export interface A11yPrefs {
  highContrast: boolean;
  largeFont: boolean;
}

const CONTRAST_KEY = "ruvora_a11y_contrast";
const FONT_KEY = "ruvora_a11y_font_scale";
const a11yListeners = new Set<() => void>();
let a11ySnapshot: A11yPrefs = { highContrast: false, largeFont: false };
let a11yInitialized = false;

function applyA11yDom(prefs: A11yPrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.highContrast) root.setAttribute("data-contrast", "high");
  else root.removeAttribute("data-contrast");
  if (prefs.largeFont) root.setAttribute("data-font-scale", "large");
  else root.removeAttribute("data-font-scale");
}

function hydrateA11yPrefs() {
  if (a11yInitialized || typeof window === "undefined") return;
  a11yInitialized = true;
  try {
    const highContrast = window.localStorage.getItem(CONTRAST_KEY) === "high";
    const largeFont = window.localStorage.getItem(FONT_KEY) === "large";
    a11ySnapshot = { highContrast, largeFont };
    applyA11yDom(a11ySnapshot);
  } catch {
    // Storage unavailable
  }
}

export function subscribeA11yPrefs(listener: () => void): () => void {
  hydrateA11yPrefs();
  a11yListeners.add(listener);
  return () => {
    a11yListeners.delete(listener);
  };
}

export function getA11yPrefsSnapshot(): A11yPrefs {
  hydrateA11yPrefs();
  return a11ySnapshot;
}

export const SERVER_A11Y_PREFS_SNAPSHOT: A11yPrefs = { highContrast: false, largeFont: false };

export function toggleHighContrastPref(): boolean {
  hydrateA11yPrefs();
  const next: A11yPrefs = { ...a11ySnapshot, highContrast: !a11ySnapshot.highContrast };
  a11ySnapshot = next;
  applyA11yDom(next);
  try {
    window.localStorage.setItem(CONTRAST_KEY, next.highContrast ? "high" : "normal");
  } catch {
    // Ignore storage error
  }
  a11yListeners.forEach((fn) => fn());
  return next.highContrast;
}

export function toggleLargeFontPref(): boolean {
  hydrateA11yPrefs();
  const next: A11yPrefs = { ...a11ySnapshot, largeFont: !a11ySnapshot.largeFont };
  a11ySnapshot = next;
  applyA11yDom(next);
  try {
    window.localStorage.setItem(FONT_KEY, next.largeFont ? "large" : "normal");
  } catch {
    // Ignore storage error
  }
  a11yListeners.forEach((fn) => fn());
  return next.largeFont;
}
