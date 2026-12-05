/**
 * Pass 14 pure helpers (zero DB / React dependencies — 100% deterministic & unit-testable):
 * - Brand Inquiry CRM V3 pipeline statuses
 * - Security Posture Score (0-100) & actionable checklist
 * - Event personal Milestone Progress calculator (Event Points only, isolated from EUR/RU/XP)
 * - Indicative Reach & Budget Estimator (exact BigInt math, 0 EUR / 0 RU)
 * - Events lifecycle classifier & search filter (ALL / ACTIVE / UPCOMING / ENDED)
 * - Generic immutable array Up/Down reorder helper for Custom Links & Rate Card formats
 * - Opportunities search / filter / sort helper
 * - Workspace table density preference normalizer
 */

export const BRAND_INQUIRY_STATUSES = [
  "NEW",
  "REPLIED",
  "NEGOTIATING",
  "ACCEPTED",
  "COMPLETED",
  "ARCHIVED",
] as const;

export type BrandInquiryStatus = (typeof BRAND_INQUIRY_STATUSES)[number];

export interface SecurityPostureInput {
  emailVerified: boolean;
  mfaEnabled: boolean;
  passkeyCount: number;
  recoveryCodesRemaining: number;
  activeSessionsCount: number;
}

export interface SecurityPostureCheck {
  id: "email" | "mfa" | "passkey" | "recovery" | "sessions";
  passed: boolean;
  points: number;
  maxPoints: number;
}

export interface SecurityPostureResult {
  score: number;
  grade: "EXCELLENT" | "GOOD" | "FAIR" | "LOW";
  checks: SecurityPostureCheck[];
}

export function computeSecurityPosture(input: SecurityPostureInput): SecurityPostureResult {
  const checks: SecurityPostureCheck[] = [
    {
      id: "email",
      passed: Boolean(input.emailVerified),
      points: input.emailVerified ? 25 : 0,
      maxPoints: 25,
    },
    {
      id: "mfa",
      passed: Boolean(input.mfaEnabled),
      points: input.mfaEnabled ? 35 : 0,
      maxPoints: 35,
    },
    {
      id: "passkey",
      passed: input.passkeyCount > 0,
      points: input.passkeyCount > 0 ? 25 : 0,
      maxPoints: 25,
    },
    {
      id: "recovery",
      passed: input.mfaEnabled ? input.recoveryCodesRemaining >= 3 : false,
      points: input.mfaEnabled && input.recoveryCodesRemaining >= 3 ? 10 : 0,
      maxPoints: 10,
    },
    {
      id: "sessions",
      passed: input.activeSessionsCount <= 3,
      points: input.activeSessionsCount <= 3 ? 5 : 0,
      maxPoints: 5,
    },
  ];
  const score = Math.min(
    100,
    Math.max(
      0,
      checks.reduce((sum, c) => sum + c.points, 0),
    ),
  );
  const grade: SecurityPostureResult["grade"] =
    score >= 85 ? "EXCELLENT" : score >= 60 ? "GOOD" : score >= 35 ? "FAIR" : "LOW";
  return { score, grade, checks };
}

export interface EventMilestoneDef {
  points: number;
  title: { en: string; fr: string };
}

export interface EventMilestoneProgress {
  currentPoints: number;
  reachedCount: number;
  totalMilestones: number;
  nextMilestone: EventMilestoneDef | null;
  pointsToNext: number;
  progressPct: number;
  allCompleted: boolean;
  sortedMilestones: (EventMilestoneDef & { reached: boolean })[];
}

export function computeEventMilestoneProgress(
  currentPoints: number,
  milestones: readonly EventMilestoneDef[],
): EventMilestoneProgress {
  const safePoints = Math.max(0, Math.floor(currentPoints));
  const sorted = [...milestones]
    .filter((m) => Number.isFinite(m.points) && m.points > 0)
    .sort((a, b) => a.points - b.points);
  if (sorted.length === 0) {
    return {
      currentPoints: safePoints,
      reachedCount: 0,
      totalMilestones: 0,
      nextMilestone: null,
      pointsToNext: 0,
      progressPct: 0,
      allCompleted: false,
      sortedMilestones: [],
    };
  }
  const sortedMilestones = sorted.map((m) => ({ ...m, reached: safePoints >= m.points }));
  const reachedCount = sortedMilestones.filter((m) => m.reached).length;
  const nextMilestone = sorted.find((m) => safePoints < m.points) ?? null;
  const maxPoints = sorted[sorted.length - 1]!.points;
  const progressPct = Math.min(100, Math.round((safePoints / Math.max(1, maxPoints)) * 100));
  return {
    currentPoints: safePoints,
    reachedCount,
    totalMilestones: sorted.length,
    nextMilestone,
    pointsToNext: nextMilestone ? Math.max(0, nextMilestone.points - safePoints) : 0,
    progressPct,
    allCompleted: nextMilestone === null,
    sortedMilestones,
  };
}

export interface ReachBudgetEstimateInput {
  matchingCreators: number;
  verifiedCreators: number;
  totalFollowersReach: number;
  budgetMinor: bigint;
  unitCostMinor: bigint;
  objective: "CLICK" | "QUALIFIED_VIEW" | "CONVERSION" | "SPONSORED_MISSION";
}

export interface ReachBudgetEstimateResult {
  matchingCreators: number;
  verifiedCreators: number;
  totalFollowersReach: number;
  budgetMinor: string;
  unitCostMinor: string;
  estimatedMaxActions: number;
  estimatedImpressionsLow: number;
  estimatedImpressionsHigh: number;
  estimatedClicksLow: number;
  estimatedClicksHigh: number;
  supplyCoverage: "STRONG" | "MODERATE" | "NICHE";
}

/**
 * Deterministic indicative campaign planning estimator (strictly 0 EUR / 0 RU, non-binding).
 * Uses exact BigInt division for qualified action budget capacity.
 */
export function computeReachBudgetEstimate(
  input: ReachBudgetEstimateInput,
): ReachBudgetEstimateResult {
  const safeBudget = input.budgetMinor > 0n ? input.budgetMinor : 0n;
  const safeUnit = input.unitCostMinor > 0n ? input.unitCostMinor : 1n;
  const maxActionsBig = safeBudget / safeUnit;
  const estimatedMaxActions =
    maxActionsBig > BigInt(Number.MAX_SAFE_INTEGER)
      ? Number.MAX_SAFE_INTEGER
      : Number(maxActionsBig);

  // Conservative indicative engagement envelope grounded in live creator supply
  const reachBase = Math.max(0, Math.floor(input.totalFollowersReach));
  const multiplier =
    input.objective === "CONVERSION"
      ? 18
      : input.objective === "SPONSORED_MISSION"
        ? 14
        : input.objective === "CLICK"
          ? 8
          : 4;
  const budgetDrivenImpressions = estimatedMaxActions * multiplier;
  const supplyCappedLow =
    reachBase > 0
      ? Math.min(Math.round(reachBase * 0.12), Math.round(budgetDrivenImpressions * 0.75))
      : Math.round(budgetDrivenImpressions * 0.6);
  const supplyCappedHigh =
    reachBase > 0
      ? Math.min(Math.round(reachBase * 0.35), Math.round(budgetDrivenImpressions * 1.35))
      : Math.round(budgetDrivenImpressions * 1.2);

  const estimatedImpressionsLow = Math.max(0, Math.min(supplyCappedLow, supplyCappedHigh));
  const estimatedImpressionsHigh = Math.max(estimatedImpressionsLow, supplyCappedHigh);
  const estimatedClicksLow = Math.max(0, Math.round(estimatedImpressionsLow * 0.018));
  const estimatedClicksHigh = Math.max(
    estimatedClicksLow,
    Math.round(estimatedImpressionsHigh * 0.045),
  );

  const supplyCoverage: ReachBudgetEstimateResult["supplyCoverage"] =
    input.matchingCreators >= 10 ? "STRONG" : input.matchingCreators >= 3 ? "MODERATE" : "NICHE";

  return {
    matchingCreators: Math.max(0, Math.floor(input.matchingCreators)),
    verifiedCreators: Math.max(0, Math.floor(input.verifiedCreators)),
    totalFollowersReach: reachBase,
    budgetMinor: safeBudget.toString(),
    unitCostMinor: safeUnit.toString(),
    estimatedMaxActions,
    estimatedImpressionsLow,
    estimatedImpressionsHigh,
    estimatedClicksLow,
    estimatedClicksHigh,
    supplyCoverage,
  };
}

export type EventLifecycleFilter = "ALL" | "ACTIVE" | "UPCOMING" | "ENDED";

export interface EventFilterable {
  id: string;
  title: string;
  description?: string;
  sponsor?: string | null;
  state: string;
  startAt: string;
  endAt: string;
}

export function classifyEventLifecycle(
  event: Pick<EventFilterable, "state" | "startAt" | "endAt">,
  nowMs = Date.now(),
): Exclude<EventLifecycleFilter, "ALL"> {
  if (["COMPLETED", "SETTLED", "CANCELLED", "ARCHIVED"].includes(event.state)) {
    return "ENDED";
  }
  const startMs = new Date(event.startAt).getTime();
  const endMs = new Date(event.endAt).getTime();
  if (Number.isFinite(endMs) && endMs <= nowMs) return "ENDED";
  if (event.state === "SCHEDULED" || (Number.isFinite(startMs) && startMs > nowMs)) {
    return "UPCOMING";
  }
  return "ACTIVE";
}

export function filterEventsByLifecycle<T extends EventFilterable>(
  events: readonly T[],
  filter: EventLifecycleFilter,
  query: string,
  nowMs = Date.now(),
): T[] {
  const needle = query.trim().toLowerCase();
  return events.filter((ev) => {
    if (filter !== "ALL" && classifyEventLifecycle(ev, nowMs) !== filter) {
      return false;
    }
    if (!needle) return true;
    const hay = `${ev.title} ${ev.description ?? ""} ${ev.sponsor ?? ""}`.toLowerCase();
    return hay.includes(needle);
  });
}

/** Immutable Up/Down reorder helper for Custom Links and Rate Card formats. */
export function moveArrayItem<T>(
  items: readonly T[],
  index: number,
  direction: "up" | "down",
): T[] {
  if (index < 0 || index >= items.length) return [...items];
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= items.length) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved!);
  return copy;
}

export type OpportunitySortKey = "SMART_MATCH" | "UNIT_PAYOUT" | "RECENT";

export interface OpportunityFilterable {
  id: string;
  name: string;
  description?: string;
  objective: string;
  deliveryMode?: string;
  unitCostMinor: string;
  relevanceScore?: number;
  startAt: string;
  advertiser?: { displayName: string };
}

export function filterAndSortOpportunities<T extends OpportunityFilterable>(
  items: readonly T[],
  options: {
    query: string;
    deliveryMode: string;
    savedOnly: boolean;
    savedIds: ReadonlySet<string>;
    sortBy: OpportunitySortKey;
    preferredCampaignId?: string;
  },
): T[] {
  const needle = options.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (options.deliveryMode && (item.deliveryMode || "OPEN") !== options.deliveryMode) {
      return false;
    }
    if (options.savedOnly && !options.savedIds.has(item.id)) {
      return false;
    }
    if (!needle) return true;
    const hay =
      `${item.name} ${item.description ?? ""} ${item.objective} ${item.advertiser?.displayName ?? ""}`.toLowerCase();
    return hay.includes(needle);
  });

  return filtered.sort((a, b) => {
    if (options.preferredCampaignId) {
      const aPref = Number(a.id === options.preferredCampaignId);
      const bPref = Number(b.id === options.preferredCampaignId);
      if (aPref !== bPref) return bPref - aPref;
    }
    if (options.sortBy === "UNIT_PAYOUT") {
      const diff = BigInt(b.unitCostMinor || "0") - BigInt(a.unitCostMinor || "0");
      if (diff !== 0n) return diff > 0n ? 1 : -1;
    }
    if (options.sortBy === "RECENT") {
      const diff = new Date(b.startAt).getTime() - new Date(a.startAt).getTime();
      if (diff !== 0) return diff;
    }
    return (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
  });
}

export type WorkspaceDensity = "comfort" | "compact";

export function normalizeDensity(raw: string | null | undefined): WorkspaceDensity {
  return raw === "compact" ? "compact" : "comfort";
}
