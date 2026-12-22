import { csvSafeCell } from "./pass18";

// ============================================================================
// 1. Admin Moderation Focus & Audit Reason Presets (#1)
// ============================================================================

export type AdminModerationFocus = "all" | "campaigns" | "activities" | "payouts_disputes" | "bio";

export interface AuditReasonPreset {
  id: string;
  en: string;
  fr: string;
  tone: "approve" | "reject" | "reverse";
}

export const ADMIN_MODERATION_REASON_PRESETS: Record<
  "campaigns" | "activities" | "reversals",
  readonly AuditReasonPreset[]
> = {
  campaigns: [
    {
      id: "camp_ok",
      en: "Campaign destination, commercial brief, and disclosures verified.",
      fr: "URL cible, brief commercial et mentions légales vérifiés conformes.",
      tone: "approve",
    },
    {
      id: "camp_policy",
      en: "Rejected: missing clear commercial disclosure or ineligible destination URL.",
      fr: "Refusé : mention commerciale absente ou URL cible non éligible.",
      tone: "reject",
    },
  ],
  activities: [
    {
      id: "act_ok",
      en: "Independent supporting evidence verified against campaign attribution logs.",
      fr: "Justificatifs vérifiés de manière indépendante avec les journaux d'attribution.",
      tone: "approve",
    },
    {
      id: "act_invalid",
      en: "Rejected: insufficient verifiable proof or duplicate attribution detected.",
      fr: "Refusé : preuve vérifiable insuffisante ou attribution dupliquée détectée.",
      tone: "reject",
    },
  ],
  reversals: [
    {
      id: "rev_chargeback",
      en: "Reversal applied after confirmed advertiser cancellation or invalid proof.",
      fr: "Annulation appliquée suite à une invalidation confirmée ou preuve caduque.",
      tone: "reverse",
    },
  ],
};

// ============================================================================
// 2. Event Creation 3-Step Stepper & 10,000 bps Tier Guard (#2)
// ============================================================================

export type EventStudioStep = 1 | 2 | 3 | "all";

export function evaluateEventTierSum(tiersRaw: string): {
  numbers: number[];
  sumBps: number;
  isExact10000: boolean;
} {
  const numbers = tiersRaw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0);
  const sumBps = numbers.reduce((acc, n) => acc + n, 0);
  return {
    numbers,
    sumBps,
    isExact10000: numbers.length > 0 && sumBps === 10_000,
  };
}

// ============================================================================
// 3. Public Profile Filter Helper (#3)
// ============================================================================

export function shouldShowPublicProfileFilter(counts: {
  links: number;
  showcase: number;
  opportunities: number;
  collections: number;
  events: number;
}): boolean {
  const total =
    counts.links + counts.showcase + counts.opportunities + counts.collections + counts.events;
  return total >= 4;
}

export function matchesProfileSearch(
  parts: ReadonlyArray<string | null | undefined>,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts
    .filter((p): p is string => Boolean(p))
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

// ============================================================================
// 5. Event Settlement Cryptographic Proof Types (#5)
// ============================================================================

export interface CanonicalEventSettlementProofPayload {
  schema: "ruvora.event_settlement_proof.v1";
  environment: "PRODUCTION" | "DEVELOPMENT_SIMULATED";
  eventSlug: string;
  eventTitle: string;
  configVersion: string;
  settlementId: string;
  settlementFingerprint: string;
  finalizedAt: string;
  currency: string;
  fundedMinor: string;
  awardedMinor: string;
  refundMinor: string;
  reserveConservedExact: boolean;
  allocationsCount: number;
  allocations: {
    rank: number;
    handle: string | null;
    amountMinor: string;
  }[];
  disclaimer: string;
}

// ============================================================================
// 8. Public Offer Eligibility & Pedagogical Estimator (#8)
// ============================================================================

export interface OfferEligibilityCheckInput {
  followers: number;
  country: string;
  platform: string;
  audienceVerified: boolean;
  simulatedActivities: number;
  offer: {
    minimumCreatorFollowers: number;
    maximumCreatorFollowers: number | null;
    requireVerifiedAudience: boolean;
    allowedCountries: ReadonlyArray<string>;
    allowedPlatforms: ReadonlyArray<string>;
    creatorRuMicros: string;
    xp: number;
  };
}

export interface OfferEligibilityCheckResult {
  eligible: boolean;
  reasons: (
    | "FOLLOWERS_TOO_LOW"
    | "FOLLOWERS_TOO_HIGH"
    | "COUNTRY_NOT_ALLOWED"
    | "PLATFORM_NOT_ALLOWED"
    | "VERIFIED_AUDIENCE_REQUIRED"
  )[];
  simulatedActivities: number;
  simulatedCreatorRuMicros: string;
  simulatedXp: number;
  nonContractual: true;
  fixedEuroRate: null;
}

export function evaluateOfferEligibilityAndEstimate(
  input: OfferEligibilityCheckInput,
): OfferEligibilityCheckResult {
  const reasons: OfferEligibilityCheckResult["reasons"] = [];
  const followers = Math.max(0, Math.trunc(input.followers || 0));
  const country = input.country.trim().toUpperCase();
  const platform = input.platform.trim();

  if (followers < input.offer.minimumCreatorFollowers) {
    reasons.push("FOLLOWERS_TOO_LOW");
  }
  if (
    input.offer.maximumCreatorFollowers !== null &&
    followers > input.offer.maximumCreatorFollowers
  ) {
    reasons.push("FOLLOWERS_TOO_HIGH");
  }
  if (
    input.offer.allowedCountries.length > 0 &&
    (!country || !input.offer.allowedCountries.map((c) => c.toUpperCase()).includes(country))
  ) {
    reasons.push("COUNTRY_NOT_ALLOWED");
  }
  if (
    input.offer.allowedPlatforms.length > 0 &&
    (!platform ||
      !input.offer.allowedPlatforms.some((p) => p.toLowerCase() === platform.toLowerCase()))
  ) {
    reasons.push("PLATFORM_NOT_ALLOWED");
  }
  if (input.offer.requireVerifiedAudience && !input.audienceVerified) {
    reasons.push("VERIFIED_AUDIENCE_REQUIRED");
  }

  const simulatedActivities = Math.max(
    0,
    Math.min(5000, Math.trunc(input.simulatedActivities || 0)),
  );
  let perActivityRu = 0n;
  try {
    perActivityRu = BigInt(input.offer.creatorRuMicros || "0");
  } catch {
    perActivityRu = 0n;
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    simulatedActivities,
    simulatedCreatorRuMicros: (perActivityRu * BigInt(simulatedActivities)).toString(),
    simulatedXp: Math.max(0, input.offer.xp) * simulatedActivities,
    nonContractual: true,
    fixedEuroRate: null,
  };
}

// ============================================================================
// 9. Advertiser Pre-Launch A/B Capacity & Budget Runway Calculator (#9)
// ============================================================================

export interface CampaignAbCapacityResult {
  valid: boolean;
  totalMaxActivities: number;
  dailyMaxActivities: number;
  estimatedRunwayDays: number | null;
  abActive: boolean;
  splitAPct: number;
  splitBPct: number;
  variantAMaxActivities: number;
  variantBMaxActivities: number;
  lowSampleWarning: boolean;
}

export function computeCampaignAbCapacity(input: {
  budgetMinorRaw: string;
  dailyBudgetMinorRaw: string;
  unitCostMinorRaw: string;
  hasVariantA: boolean;
  hasVariantB: boolean;
  weightARaw: string | number;
  weightBRaw: string | number;
}): CampaignAbCapacityResult {
  const parsePosBig = (raw: string): bigint => {
    const clean = raw.trim();
    if (!/^\d+$/.test(clean)) return 0n;
    return BigInt(clean);
  };
  const budget = parsePosBig(input.budgetMinorRaw);
  const daily = parsePosBig(input.dailyBudgetMinorRaw);
  const unit = parsePosBig(input.unitCostMinorRaw);

  if (budget <= 0n || unit <= 0n) {
    return {
      valid: false,
      totalMaxActivities: 0,
      dailyMaxActivities: 0,
      estimatedRunwayDays: null,
      abActive: false,
      splitAPct: 50,
      splitBPct: 50,
      variantAMaxActivities: 0,
      variantBMaxActivities: 0,
      lowSampleWarning: false,
    };
  }

  const totalBig = budget / unit;
  const totalMaxActivities = Number(totalBig > 10_000_000n ? 10_000_000n : totalBig);
  const dailyBig = daily > 0n ? daily / unit : 0n;
  const dailyMaxActivities = Number(dailyBig > 10_000_000n ? 10_000_000n : dailyBig);
  const estimatedRunwayDays =
    daily > 0n ? Math.max(1, Number((budget + daily - 1n) / daily)) : null;

  const abActive = input.hasVariantA && input.hasVariantB;
  const wA = Math.max(1, Math.min(100, Number(input.weightARaw) || 50));
  const wB = Math.max(1, Math.min(100, Number(input.weightBRaw) || 50));
  const sumW = wA + wB;
  const splitAPct = Math.round((wA * 100) / sumW);
  const splitBPct = 100 - splitAPct;

  const variantAMaxActivities = abActive
    ? Number((totalBig * BigInt(wA)) / BigInt(sumW))
    : totalMaxActivities;
  const variantBMaxActivities = abActive
    ? Math.max(0, totalMaxActivities - variantAMaxActivities)
    : 0;
  const lowSampleWarning = abActive && (variantAMaxActivities < 20 || variantBMaxActivities < 20);

  return {
    valid: true,
    totalMaxActivities,
    dailyMaxActivities,
    estimatedRunwayDays,
    abActive,
    splitAPct,
    splitBPct,
    variantAMaxActivities,
    variantBMaxActivities,
    lowSampleWarning,
  };
}

// ============================================================================
// 10. Bio Link Clicks V2 Ranking & CSV Export (#10)
// ============================================================================

export type BioLinkPeriodWindow = "7d" | "30d" | "all";

export interface RankedBioLinkClickRow {
  linkId: string;
  title: string;
  url: string;
  pinned: boolean;
  clicks: number;
  sharePct: number;
}

export function rankCustomLinksByClicks(
  links: ReadonlyArray<{ id?: string; title: string; url: string; pinned?: boolean }>,
  byLinkId: Record<string, number>,
): RankedBioLinkClickRow[] {
  const rows = links.map((link, idx) => {
    const linkId = link.id || `legacy_${idx}`;
    const clicks = Math.max(0, byLinkId[linkId] ?? 0);
    return {
      linkId,
      title: link.title,
      url: link.url,
      pinned: Boolean(link.pinned),
      clicks,
      sharePct: 0,
    };
  });
  const total = rows.reduce((sum, r) => sum + r.clicks, 0);
  return rows
    .map((r) => ({
      ...r,
      sharePct: total > 0 ? Math.round((r.clicks * 100) / total) : 0,
    }))
    .sort((a, b) => b.clicks - a.clicks || a.title.localeCompare(b.title));
}

export function buildBioLinkClicksCsv(
  rows: ReadonlyArray<RankedBioLinkClickRow>,
  windowLabel: BioLinkPeriodWindow,
): string {
  const header = ["period", "link_id", "title", "url", "pinned", "clicks", "share_pct"].join(",");
  const lines = rows.map((row) =>
    [
      csvSafeCell(windowLabel),
      csvSafeCell(row.linkId),
      csvSafeCell(row.title),
      csvSafeCell(row.url),
      csvSafeCell(row.pinned ? "YES" : "NO"),
      csvSafeCell(row.clicks),
      csvSafeCell(`${row.sharePct}%`),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

// ============================================================================
// 11. Public Explore Offer Comparator V2 (?compare= + OWASP CSV) (#11)
// ============================================================================

export function parseCompareIdsParam(raw: string | null | undefined, max = 3): string[] {
  if (!raw) return [];
  const unique: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim();
    if (/^[a-zA-Z0-9_-]{4,64}$/.test(clean) && !unique.includes(clean)) {
      unique.push(clean);
      if (unique.length >= max) break;
    }
  }
  return unique;
}

export function buildExploreCompareCsv(
  campaigns: ReadonlyArray<{
    id: string;
    name: string;
    advertiserName: string;
    objective: string;
    budgetRemainingPct: number;
    minimumCreatorFollowers: number;
    allowedCountries: ReadonlyArray<string>;
    allowedPlatforms: ReadonlyArray<string>;
    hasSmartRouting: boolean;
    hasBrief: boolean;
  }>,
): string {
  const header = [
    "campaign_id",
    "campaign_name",
    "advertiser",
    "objective",
    "budget_remaining_pct",
    "min_followers",
    "countries",
    "platforms",
    "smart_routing",
    "creative_brief",
  ].join(",");
  const rows = campaigns.map((c) =>
    [
      csvSafeCell(c.id),
      csvSafeCell(c.name),
      csvSafeCell(c.advertiserName),
      csvSafeCell(c.objective),
      csvSafeCell(`${c.budgetRemainingPct}%`),
      csvSafeCell(c.minimumCreatorFollowers),
      csvSafeCell(c.allowedCountries.join(" | ")),
      csvSafeCell(c.allowedPlatforms.join(" | ")),
      csvSafeCell(c.hasSmartRouting ? "YES" : "NO"),
      csvSafeCell(c.hasBrief ? "YES" : "NO"),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

// ============================================================================
// 12. Creator Promo Codes Manager V2 (#12)
// ============================================================================

export type PromoCodeHealthStatus = "ACTIVE" | "EXPIRED" | "CAPPED";

export interface FilterablePromoCode {
  id: string;
  code: string;
  usesCount: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  discountLabel?: string | null;
  campaign: { id: string; name: string; objective?: string };
}

export function classifyPromoCodeStatus(
  promo: Pick<FilterablePromoCode, "usesCount" | "maxUses" | "expiresAt">,
  now: Date = new Date(),
): PromoCodeHealthStatus {
  if (promo.expiresAt) {
    const exp = new Date(promo.expiresAt);
    if (!Number.isNaN(exp.getTime()) && exp.getTime() <= now.getTime()) {
      return "EXPIRED";
    }
  }
  if (typeof promo.maxUses === "number" && promo.maxUses > 0 && promo.usesCount >= promo.maxUses) {
    return "CAPPED";
  }
  return "ACTIVE";
}

export function filterCreatorPromoCodes<T extends FilterablePromoCode>(
  promos: ReadonlyArray<T>,
  filters: { status: "ALL" | "ACTIVE" | "INACTIVE"; query: string },
  now: Date = new Date(),
): T[] {
  const needle = filters.query.trim().toLowerCase();
  return promos.filter((p) => {
    const status = classifyPromoCodeStatus(p, now);
    if (filters.status === "ACTIVE" && status !== "ACTIVE") return false;
    if (filters.status === "INACTIVE" && status === "ACTIVE") return false;
    if (!needle) return true;
    const hay = `${p.code} ${p.campaign.name} ${p.discountLabel ?? ""}`.toLowerCase();
    return hay.includes(needle);
  });
}

export function buildPromoCodeTrackedSnippet(
  code: string,
  trackedUrl: string,
  locale: "en" | "fr",
): string {
  return locale === "fr"
    ? `Code promo : ${code} — Lien : ${trackedUrl}`
    : `Promo code: ${code} — Link: ${trackedUrl}`;
}

export function buildCreatorPromoCodesCsv(
  promos: ReadonlyArray<FilterablePromoCode>,
  now: Date = new Date(),
): string {
  const header = [
    "code",
    "campaign_name",
    "status",
    "uses_count",
    "max_uses",
    "discount_label",
    "expires_at_utc",
  ].join(",");
  const rows = promos.map((p) =>
    [
      csvSafeCell(p.code),
      csvSafeCell(p.campaign.name),
      csvSafeCell(classifyPromoCodeStatus(p, now)),
      csvSafeCell(p.usesCount),
      csvSafeCell(p.maxUses ?? ""),
      csvSafeCell(p.discountLabel ?? ""),
      csvSafeCell(p.expiresAt ?? ""),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

// ============================================================================
// 13. Disputes & Contestations Tracker V2 (#13)
// ============================================================================

export type DisputeStateFilter = "ALL" | "OPEN" | "OVERTURNED" | "UPHELD";

export function filterDisputes<
  T extends {
    id: string;
    campaignName: string;
    reason: string;
    state: string;
    activityId?: string;
  },
>(items: ReadonlyArray<T>, filters: { state: DisputeStateFilter; query: string }): T[] {
  const needle = filters.query.trim().toLowerCase();
  return items.filter((d) => {
    if (filters.state !== "ALL" && d.state !== filters.state) return false;
    if (!needle) return true;
    const hay =
      `${d.id} ${d.campaignName} ${d.reason} ${d.activityId ?? ""} ${d.state}`.toLowerCase();
    return hay.includes(needle);
  });
}

export function resolveDisputeTimelineStep(state: string): 1 | 2 | 3 {
  if (state === "OVERTURNED" || state === "UPHELD") return 3;
  if (state === "OPEN") return 2;
  return 1;
}

// ============================================================================
// 14. Agency Workspace Audit V2 Filter & CSV Export (#14)
// ============================================================================

export interface FilterableWorkspaceAuditItem {
  id: string;
  action: string;
  targetId: string;
  createdAt: string;
  actor: { displayName: string; handle: string | null } | null;
  meta: Record<string, string | number | boolean>;
}

export function filterWorkspaceAuditItems<T extends FilterableWorkspaceAuditItem>(
  items: ReadonlyArray<T>,
  filters: { memberQuery: string; actionQuery: string },
): T[] {
  const memberNeedle = filters.memberQuery.trim().toLowerCase();
  const actionNeedle = filters.actionQuery.trim().toLowerCase();
  return items.filter((row) => {
    if (memberNeedle) {
      const actorStr = `${row.actor?.displayName ?? ""} @${row.actor?.handle ?? ""}`.toLowerCase();
      if (!actorStr.includes(memberNeedle)) return false;
    }
    if (actionNeedle) {
      const metaValues = Object.values(row.meta).map(String).join(" ");
      const hay = `${row.action} ${row.targetId} ${metaValues}`.toLowerCase();
      if (!hay.includes(actionNeedle)) return false;
    }
    return true;
  });
}

export function buildWorkspaceAuditCsv(items: ReadonlyArray<FilterableWorkspaceAuditItem>): string {
  const header = [
    "audit_id",
    "timestamp_utc",
    "actor_name",
    "actor_handle",
    "action",
    "target_id",
    "details",
  ].join(",");
  const rows = items.map((row) => {
    const detailsSummary = Object.entries(row.meta)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(" ; ");
    return [
      csvSafeCell(row.id),
      csvSafeCell(row.createdAt),
      csvSafeCell(row.actor?.displayName ?? ""),
      csvSafeCell(row.actor?.handle ? `@${row.actor.handle}` : ""),
      csvSafeCell(row.action),
      csvSafeCell(row.targetId),
      csvSafeCell(detailsSummary),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}
