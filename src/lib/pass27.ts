import { z } from "zod";

// ============================================================================
// Pass 27 — Ambient Background Stage, Gallery Focus Mode, Safe Screen Share V2,
// Custom Threshold Alert Rules, Campaign Team Notes, Signed Weekly Brief (v1)
// & Transparent Campaign Budget Split Simulator (0 EUR / 0 RU, exact BigInt).
// ============================================================================

export type AmbientBackgroundMode = "gallery" | "balanced" | "minimal";
export const AMBIENT_BACKGROUND_MODES = ["gallery", "balanced", "minimal"] as const;

const AMBIENCE_STORAGE_KEY = "ruvora:bg-ambience";
const AMBIENCE_EVENT = "ruvora-bg-ambience-change";
const GALLERY_FOCUS_STORAGE_KEY = "ruvora:gallery-focus";
const GALLERY_FOCUS_EVENT = "ruvora-gallery-focus-change";

export function normalizeAmbientMode(raw: string | null | undefined): AmbientBackgroundMode {
  if (raw === "balanced" || raw === "minimal" || raw === "gallery") return raw;
  return "gallery";
}

export function getAmbientModeSnapshot(): AmbientBackgroundMode {
  if (typeof window === "undefined") return "gallery";
  try {
    return normalizeAmbientMode(window.localStorage.getItem(AMBIENCE_STORAGE_KEY));
  } catch {
    return "gallery";
  }
}

export function getAmbientModeServerSnapshot(): AmbientBackgroundMode {
  return "gallery";
}

export function subscribeAmbientMode(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(AMBIENCE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(AMBIENCE_EVENT, handler);
  };
}

export function setAmbientModeStore(next: AmbientBackgroundMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AMBIENCE_STORAGE_KEY, next);
    document.documentElement.setAttribute("data-ambience", next);
    window.dispatchEvent(new Event(AMBIENCE_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function getGalleryFocusSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GALLERY_FOCUS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getGalleryFocusServerSnapshot(): boolean {
  return false;
}

export function subscribeGalleryFocus(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(GALLERY_FOCUS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(GALLERY_FOCUS_EVENT, handler);
  };
}

export function toggleGalleryFocusStore(explicit?: boolean): boolean {
  const next = typeof explicit === "boolean" ? explicit : !getGalleryFocusSnapshot();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(GALLERY_FOCUS_STORAGE_KEY, next ? "1" : "0");
      document.documentElement.setAttribute("data-gallery-focus", next ? "true" : "false");
      window.dispatchEvent(new Event(GALLERY_FOCUS_EVENT));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export interface AmbientArtworkSpec {
  src: string;
  variant: "orb" | "flagship" | "event";
}

/**
 * Maps each authenticated route strictly to one of the three canonical Ruvora
 * WebP artworks documented in VISUAL_ASSET_MANIFEST.md (never generic stock art).
 */
export function resolveAmbientArtwork(pathname: string): AmbientArtworkSpec {
  const p = (pathname || "/app").toLowerCase();
  if (p.startsWith("/app/event") || p.startsWith("/events")) {
    return { src: "/assets/events/ruvora-event-1280.webp", variant: "event" };
  }
  if (
    p.startsWith("/app/promote") ||
    p.startsWith("/app/advertiser") ||
    p.startsWith("/app/opportunities")
  ) {
    return { src: "/assets/hero/ruvora-flagship-1280.webp", variant: "flagship" };
  }
  return { src: "/assets/orbs/ruvora-orb-960.webp", variant: "orb" };
}

/**
 * Safe Screen Share (Privacy Eye V2) masker for emails, CIDRs, notes & masked destinations
 * when presenting or sharing the screen during a call or live stream.
 */
export function maskSensitiveText(
  value: string,
  privacyActive: boolean,
  kind: "email" | "cidr" | "note" | "generic" = "generic",
): string {
  if (!privacyActive) return value;
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (kind === "email") {
    const at = trimmed.indexOf("@");
    if (at > 0) {
      return `${trimmed[0]}•••••@•••••`;
    }
    return "••••@••••";
  }
  if (kind === "cidr") return "•••.•••.•••.•••/••";
  if (kind === "note") return "••••••••••••••••";
  return "••••••••";
}

// ============================================================================
// #6 Custom Threshold Alert Rules (UserAlertRule — 0 EUR / 0 RU)
// ============================================================================

export const USER_ALERT_METRICS = [
  "CAMPAIGN_BUDGET_LOW",
  "CLICKS_7D_THRESHOLD",
  "CONVERSIONS_7D_THRESHOLD",
  "EVENT_ENDING_SOON",
] as const;
export type UserAlertMetric = (typeof USER_ALERT_METRICS)[number];

export const USER_ALERT_CHANNELS = ["IN_APP", "EMAIL_AND_IN_APP"] as const;
export type UserAlertChannel = (typeof USER_ALERT_CHANNELS)[number];

export const MAX_USER_ALERT_RULES = 15;
export const ALERT_RULE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const createUserAlertRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    metric: z.enum(USER_ALERT_METRICS),
    thresholdValue: z.coerce.number().int().min(1).max(1_000_000),
    channel: z.enum(USER_ALERT_CHANNELS).default("IN_APP"),
  })
  .strict();

export const updateUserAlertRuleSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z.string().trim().min(2).max(80).optional(),
    thresholdValue: z.coerce.number().int().min(1).max(1_000_000).optional(),
    channel: z.enum(USER_ALERT_CHANNELS).optional(),
  })
  .strict();

export interface UserAlertRuleView {
  id: string;
  name: string;
  metric: UserAlertMetric;
  thresholdValue: number;
  channel: UserAlertChannel;
  enabled: boolean;
  triggerCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
}

/**
 * Pure threshold matcher used both in worker evaluation and unit tests.
 */
export function doesAlertRuleTrigger(input: {
  metric: UserAlertMetric;
  thresholdValue: number;
  currentValue: number | null;
  lastTriggeredAt: Date | null;
  now: Date;
}): boolean {
  if (input.currentValue === null || !Number.isFinite(input.currentValue)) return false;
  if (
    input.lastTriggeredAt &&
    input.now.getTime() - input.lastTriggeredAt.getTime() < ALERT_RULE_COOLDOWN_MS
  ) {
    return false;
  }
  switch (input.metric) {
    case "CAMPAIGN_BUDGET_LOW":
      // currentValue = minimum remaining budget % across active campaigns (0..100)
      return input.currentValue <= input.thresholdValue;
    case "EVENT_ENDING_SOON":
      // currentValue = minimum hours remaining until end of active followed/hosted event (>0)
      return input.currentValue > 0 && input.currentValue <= input.thresholdValue;
    case "CLICKS_7D_THRESHOLD":
    case "CONVERSIONS_7D_THRESHOLD":
      return input.currentValue >= input.thresholdValue;
  }
}

// ============================================================================
// #7 Agency Campaign Team Notes (CampaignTeamNote — Fail-Closed Workspace RBAC)
// ============================================================================

export const MAX_CAMPAIGN_TEAM_NOTES = 50;

export const createCampaignTeamNoteSchema = z
  .object({
    content: z.string().trim().min(2).max(500),
    pinned: z.boolean().optional().default(false),
  })
  .strict();

export const updateCampaignTeamNoteSchema = z
  .object({
    content: z.string().trim().min(2).max(500).optional(),
    pinned: z.boolean().optional(),
  })
  .strict();

export interface CampaignTeamNoteView {
  id: string;
  campaignId: string;
  authorId: string;
  authorDisplayName: string;
  authorHandle: string | null;
  content: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// #8 Signed Weekly Executive Brief (19th Verifiable Schema: ruvora.weekly_brief.v1)
// ============================================================================

export const WEEKLY_BRIEF_SCHEMA = "ruvora.weekly_brief.v1" as const;

export interface WeeklyBriefPayload {
  schema: typeof WEEKLY_BRIEF_SCHEMA;
  generatedAt: string;
  environment: string;
  periodStart: string;
  periodEnd: string;
  accountRef: string;
  roles: string[];
  systems: {
    moneyEurDeltaMinor: string;
    moneyEurBalanceMinor: string;
    rewardUnitsDeltaMicros: string;
    rewardUnitsTotalMicros: string;
    xpDelta: number;
    xpTotal: number;
    eventPointsDelta: number;
  };
  topHighlights: {
    label: string;
    metric: string;
    value: string;
  }[];
  securityPosture: {
    score: number;
    mfaEnabled: boolean;
    passkeysCount: number;
    anomalies7d: number;
    travelLockActive: boolean;
  };
  nextActions: string[];
  disclaimer: string;
}

// ============================================================================
// #9 Public Transparent Campaign Budget & Multi-Creator Split Simulator (BigInt)
// ============================================================================

export interface CampaignBudgetSplitInput {
  budgetEurMinor: bigint;
  unitPayoutMinor: bigint;
  expectedValidations: number;
  /** Platform operational margin governor bps (e.g. 2000 = 20.00%, strictly bounded 0..5000) */
  marginGovernorBps: number;
  /** Number of participating creators to illustrate indicative equal-effort split */
  participatingCreators: number;
}

export interface CampaignBudgetSplitResult {
  escrowedBudgetMinor: string;
  maxFundedValidations: number;
  simulatedValidations: number;
  grossSpentMinor: string;
  platformMarginMinor: string;
  creatorPoolMinor: string;
  perCreatorIndicativeMinor: string;
  unspentRefundMinor: string;
  utilizationPct: number;
  zeroGuaranteedWithoutValidation: true;
  conservationVerified: boolean;
}

/**
 * Exact integer BigInt simulation of Ruvora's campaign escrow, margin governor,
 * creator allocation pool, and automatic refund of unspent escrow.
 * Guarantees: grossSpent + unspentRefund === escrowedBudget AND
 * platformMargin + creatorPool === grossSpent.
 */
export function simulateCampaignBudgetSplit(
  input: CampaignBudgetSplitInput,
): CampaignBudgetSplitResult {
  const escrowed = input.budgetEurMinor > 0n ? input.budgetEurMinor : 0n;
  const unitCost = input.unitPayoutMinor > 0n ? input.unitPayoutMinor : 1n;
  const marginBps = BigInt(Math.min(5000, Math.max(0, Math.trunc(input.marginGovernorBps))));
  const creators = Math.max(1, Math.min(1000, Math.trunc(input.participatingCreators || 1)));

  const maxFundedBig = escrowed / unitCost;
  const maxFunded = maxFundedBig > 1_000_000n ? 1_000_000 : Number(maxFundedBig);
  const requestedValidations = Math.max(
    0,
    Math.min(1_000_000, Math.trunc(input.expectedValidations)),
  );
  const simulatedValidations = Math.min(maxFunded, requestedValidations);

  const grossSpent = BigInt(simulatedValidations) * unitCost;
  const unspentRefund = escrowed - grossSpent;
  const platformMargin = (grossSpent * marginBps) / 10_000n;
  const creatorPool = grossSpent - platformMargin;
  const perCreatorIndicative = creatorPool / BigInt(creators);

  const utilizationPct = escrowed > 0n ? Math.min(100, Number((grossSpent * 100n) / escrowed)) : 0;

  const conservationVerified =
    grossSpent + unspentRefund === escrowed && platformMargin + creatorPool === grossSpent;

  return {
    escrowedBudgetMinor: escrowed.toString(),
    maxFundedValidations: maxFunded,
    simulatedValidations,
    grossSpentMinor: grossSpent.toString(),
    platformMarginMinor: platformMargin.toString(),
    creatorPoolMinor: creatorPool.toString(),
    perCreatorIndicativeMinor: perCreatorIndicative.toString(),
    unspentRefundMinor: unspentRefund.toString(),
    utilizationPct,
    zeroGuaranteedWithoutValidation: true,
    conservationVerified,
  };
}
