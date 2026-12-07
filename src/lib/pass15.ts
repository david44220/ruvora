/**
 * Pass 15 pure shared helpers (DB-free, deterministic, exact BigInt where money is involved).
 * Covers: Trust Center pedagogical simulation, Handle availability validation, Time Range filtering,
 * Referral funnel metrics, Activity status summaries, Role-aware Onboarding checklist,
 * Saved Opportunity Filter matching, Multi-Creator side-by-side comparison,
 * Advertiser Weekly Cohorts math, and Admin Ops queue age formatting.
 */
import { allocateLargestRemainder } from "@/domains/economy/distribution";

export type TimeRangeFilter = "7d" | "30d" | "90d" | "all";

export const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "c",
  "creators",
  "deals",
  "economy",
  "embed",
  "events",
  "explore",
  "forgot-password",
  "go",
  "go-card",
  "help",
  "legal",
  "login",
  "media-kit",
  "offers",
  "onboarding",
  "packs",
  "privacy",
  "r",
  "register",
  "reports",
  "reset-password",
  "robots",
  "ruvora",
  "security",
  "settings",
  "share-card",
  "share-unavailable",
  "sitemap",
  "support",
  "terms",
  "verify-email",
]);

export function normalizeHandleCandidate(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]/g, "");
}

export function validateHandleCandidate(raw: string): {
  normalized: string;
  valid: boolean;
  reason?: "TOO_SHORT" | "TOO_LONG" | "RESERVED" | "INVALID_CHARS";
} {
  const cleaned = raw.trim().toLowerCase().replace(/^@+/, "");
  const normalized = normalizeHandleCandidate(raw);
  if (cleaned !== normalized) {
    return { normalized, valid: false, reason: "INVALID_CHARS" };
  }
  if (normalized.length < 3) {
    return { normalized, valid: false, reason: "TOO_SHORT" };
  }
  if (normalized.length > 32) {
    return { normalized, valid: false, reason: "TOO_LONG" };
  }
  if (RESERVED_HANDLES.has(normalized)) {
    return { normalized, valid: false, reason: "RESERVED" };
  }
  return { normalized, valid: true };
}

export function timeRangeCutoffMs(range: TimeRangeFilter, nowMs = Date.now()): number | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  return nowMs - days * 86_400_000;
}

export function filterByTimeRange<T>(
  items: readonly T[],
  range: TimeRangeFilter,
  getDate: (item: T) => string | Date,
  nowMs = Date.now(),
): T[] {
  const cutoff = timeRangeCutoffMs(range, nowMs);
  if (cutoff === null) return [...items];
  return items.filter((item) => {
    const raw = getDate(item);
    const ms = raw instanceof Date ? raw.getTime() : new Date(raw).getTime();
    return Number.isFinite(ms) && ms >= cutoff;
  });
}

export interface ReferralFunnelMetrics {
  clicks: number;
  signups: number;
  validatedActivities: number;
  clickToSignupPct: number;
  signupToValidatedPct: number;
  overallConversionPct: number;
}

export function computeReferralFunnelMetrics(input: {
  clicks: number;
  signups: number;
  validatedActivities: number;
}): ReferralFunnelMetrics {
  const clicks = Math.max(0, Math.floor(input.clicks));
  const signups = Math.max(0, Math.floor(input.signups));
  const validatedActivities = Math.max(0, Math.floor(input.validatedActivities));
  const clickToSignupPct = clicks > 0 ? Math.min(100, Math.round((signups / clicks) * 100)) : 0;
  const signupToValidatedPct =
    signups > 0 ? Math.min(100, Math.round((validatedActivities / signups) * 100)) : 0;
  const overallConversionPct =
    clicks > 0 ? Math.min(100, Math.round((validatedActivities / clicks) * 100)) : 0;
  return {
    clicks,
    signups,
    validatedActivities,
    clickToSignupPct,
    signupToValidatedPct,
    overallConversionPct,
  };
}

export interface ActivityStatusSummary {
  total: number;
  validated: number;
  pending: number;
  rejected: number;
  reversed: number;
}

export function computeActivityStatusSummary(
  items: ReadonlyArray<{ state: string }>,
): ActivityStatusSummary {
  const summary: ActivityStatusSummary = {
    total: items.length,
    validated: 0,
    pending: 0,
    rejected: 0,
    reversed: 0,
  };
  for (const item of items) {
    if (item.state === "VALIDATED") summary.validated += 1;
    else if (item.state === "PENDING_VALIDATION") summary.pending += 1;
    else if (item.state === "REJECTED") summary.rejected += 1;
    else if (item.state === "REVERSED") summary.reversed += 1;
  }
  return summary;
}

export interface OnboardingChecklistStep {
  id: string;
  done: boolean;
  href: string;
  labelKey: string;
}

export interface OnboardingChecklistResult {
  steps: OnboardingChecklistStep[];
  completed: number;
  total: number;
  percent: number;
}

export function computeOnboardingChecklist(input: {
  roles: readonly string[];
  hasAvatar: boolean;
  hasBio: boolean;
  hasLinksOrSocials: boolean;
  audienceVerified: boolean;
  mfaEnabled: boolean;
  hasShareLinks: boolean;
  hasCampaigns: boolean;
}): OnboardingChecklistResult {
  const isCreator = input.roles.includes("CREATOR");
  const isAdvertiser = input.roles.includes("ADVERTISER");

  const steps: OnboardingChecklistStep[] = [
    {
      id: "profile_identity",
      done: input.hasBio && input.hasLinksOrSocials,
      href: "/app/settings",
      labelKey: "p15ChecklistProfile",
    },
    {
      id: "avatar",
      done: input.hasAvatar,
      href: "/app/settings",
      labelKey: "p15ChecklistAvatar",
    },
    {
      id: "security_mfa",
      done: input.mfaEnabled,
      href: "/app/security",
      labelKey: "p15ChecklistSecurity",
    },
  ];

  if (isCreator) {
    steps.push({
      id: "audience_verify",
      done: input.audienceVerified,
      href: "/app/creator?tab=audience",
      labelKey: "p15ChecklistAudience",
    });
    steps.push({
      id: "first_share",
      done: input.hasShareLinks,
      href: "/app/promote",
      labelKey: "p15ChecklistShare",
    });
  } else if (isAdvertiser) {
    steps.push({
      id: "first_campaign",
      done: input.hasCampaigns,
      href: "/app/advertiser?tab=campaigns",
      labelKey: "p15ChecklistCampaign",
    });
  } else {
    steps.push({
      id: "first_share",
      done: input.hasShareLinks,
      href: "/app/opportunities",
      labelKey: "p15ChecklistOpportunity",
    });
  }

  const completed = steps.filter((s) => s.done).length;
  const total = steps.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 100;
  return { steps, completed, total, percent };
}

export interface SavedFilterCriteria {
  query: string;
  objective: string;
  deliveryMode: string;
  category: string;
}

export interface CampaignMatchInput {
  name: string;
  description: string;
  objective: string;
  deliveryMode: string;
  category?: string | null;
  creatorCategories?: readonly string[] | null;
}

export function matchesSavedOpportunityFilter(
  filter: SavedFilterCriteria,
  campaign: CampaignMatchInput,
): boolean {
  if (filter.objective && campaign.objective !== filter.objective) return false;
  if (filter.deliveryMode && campaign.deliveryMode !== filter.deliveryMode) return false;
  const catTokens = [
    ...(campaign.category ? [campaign.category] : []),
    ...(campaign.creatorCategories ?? []),
  ]
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  if (filter.category) {
    const want = filter.category.trim().toLowerCase();
    if (!catTokens.some((c) => c.includes(want))) return false;
  }
  if (filter.query.trim()) {
    const q = filter.query.trim().toLowerCase();
    const haystack =
      `${campaign.name} ${campaign.description} ${catTokens.join(" ")}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

export interface WeeklyCohortCalcInput {
  weekStart: string;
  submitted: number;
  validated: number;
  rejected: number;
  spendMinor: bigint;
}

export interface WeeklyCohortRow {
  weekStart: string;
  submitted: number;
  validated: number;
  rejected: number;
  validationRatePct: number;
  spendMinor: string;
  effectiveUnitCostMinor: string;
}

export function computeWeeklyCohortRow(input: WeeklyCohortCalcInput): WeeklyCohortRow {
  const submitted = Math.max(0, input.submitted);
  const validated = Math.max(0, input.validated);
  const rejected = Math.max(0, input.rejected);
  const validationRatePct =
    submitted > 0 ? Math.min(100, Math.round((validated / submitted) * 100)) : 0;
  const spend = input.spendMinor > 0n ? input.spendMinor : 0n;
  const effectiveUnit = validated > 0 ? spend / BigInt(validated) : 0n;
  return {
    weekStart: input.weekStart,
    submitted,
    validated,
    rejected,
    validationRatePct,
    spendMinor: spend.toString(),
    effectiveUnitCostMinor: effectiveUnit.toString(),
  };
}

/**
 * Pedagogical, non-contractual Trust Center simulator illustrating exact
 * largest-remainder pool allocation and Margin Governor reserve separation.
 */
export function simulatePedagogicalPoolDemo(input: {
  grossPoolMinor: bigint;
  reserveBps: number;
  participantWeights: ReadonlyArray<{ id: string; ruWeight: bigint }>;
}): {
  grossPoolMinor: string;
  reserveMinor: string;
  distributableMinor: string;
  allocations: Array<{ id: string; shareMinor: string }>;
  sumAllocatedMinor: string;
} {
  const gross = input.grossPoolMinor > 0n ? input.grossPoolMinor : 0n;
  const bps = Math.min(9000, Math.max(0, Math.floor(input.reserveBps)));
  const reserve = (gross * BigInt(bps)) / 10000n;
  const distributable = gross - reserve;
  const weights = input.participantWeights.map((w) => ({
    key: w.id,
    weight: w.ruWeight > 0n ? w.ruWeight : 0n,
  }));
  const totalWeight = weights.reduce((acc, w) => acc + w.weight, 0n);
  const allocated =
    totalWeight > 0n
      ? allocateLargestRemainder(distributable, weights)
      : ({} as Record<string, bigint>);
  let sum = 0n;
  const allocations = weights.map((w) => {
    const share = allocated[w.key] ?? 0n;
    sum += share;
    return { id: w.key, shareMinor: share.toString() };
  });
  return {
    grossPoolMinor: gross.toString(),
    reserveMinor: reserve.toString(),
    distributableMinor: distributable.toString(),
    allocations,
    sumAllocatedMinor: sum.toString(),
  };
}

export function formatQueueAgeMinutes(oldestIso: string | null, nowMs = Date.now()): number | null {
  if (!oldestIso) return null;
  const ms = new Date(oldestIso).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((nowMs - ms) / 60_000));
}

export function compareCreatorsHighlights<
  T extends { handle: string; followers: number; offersCount: number; audienceStatus: string },
>(
  creators: readonly T[],
): {
  topFollowersHandle: string | null;
  topOffersHandle: string | null;
  verifiedCount: number;
} {
  if (creators.length === 0) {
    return { topFollowersHandle: null, topOffersHandle: null, verifiedCount: 0 };
  }
  let topF = creators[0]!;
  let topO = creators[0]!;
  let verifiedCount = 0;
  for (const c of creators) {
    if (c.followers > topF.followers) topF = c;
    if (c.offersCount > topO.offersCount) topO = c;
    if (c.audienceStatus === "VERIFIED") verifiedCount += 1;
  }
  return {
    topFollowersHandle: topF.followers > 0 ? topF.handle : null,
    topOffersHandle: topO.offersCount > 0 ? topO.handle : null,
    verifiedCount,
  };
}
