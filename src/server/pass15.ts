import type { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { atomic, db } from "./db";
import { limitRate, requireRole } from "./auth";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { buildCsv } from "./export";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { notifyUser } from "./notifications";
import { userAvatarUrl } from "./avatars";
import {
  computeWeeklyCohortRow,
  matchesSavedOpportunityFilter,
  timeRangeCutoffMs,
  validateHandleCandidate,
  type TimeRangeFilter,
  type WeeklyCohortRow,
} from "@/lib/pass15";

const MAX_SAVED_OPPORTUNITY_FILTERS = 5;

export interface PublicTrustMetrics {
  checkedAt: string;
  isDevelopment: boolean;
  ledgerBalanced: boolean;
  ledgerTransactionsCount: number;
  publicCreatorsCount: number;
  verifiedCreatorsCount: number;
  reviewedCampaignsCount: number;
  eventsCount: number;
  publicPacksCount: number;
}

/**
 * Zero-PII live public integrity snapshot powering /economy Trust Center.
 * Verifies exact ledger zero-sum invariant directly against PostgreSQL.
 */
export async function getPublicTrustMetrics(): Promise<PublicTrustMetrics> {
  const [
    ledgerRows,
    publicCreatorsCount,
    verifiedCreatorsCount,
    reviewedCampaignsCount,
    eventsCount,
    publicPacksCount,
  ] = await Promise.all([
    db.$queryRaw<[{ net_sum: bigint; tx_count: bigint; unbalanced: bigint }]>`
      SELECT
        COALESCE(SUM(e."amountMinor"), 0)::bigint AS net_sum,
        (SELECT COUNT(*)::bigint FROM "LedgerTransaction") AS tx_count,
        (
          SELECT COUNT(*)::bigint FROM (
            SELECT "transactionId"
            FROM "LedgerEntry"
            GROUP BY "transactionId"
            HAVING SUM("amountMinor") <> 0
          ) AS bad
        ) AS unbalanced
      FROM "LedgerEntry" e
    `,
    db.user.count({
      where: {
        onboarded: true,
        suspended: false,
        anonymizedAt: null,
        directoryOptIn: true,
        handle: { not: null },
      },
    }),
    db.user.count({
      where: {
        onboarded: true,
        suspended: false,
        anonymizedAt: null,
        directoryOptIn: true,
        OR: [{ audienceStatus: "VERIFIED" }, { audienceVerifiedAt: { not: null } }],
      },
    }),
    db.campaign.count({
      where: { state: { in: ["ACTIVE", "PAUSED", "COMPLETED"] } },
    }),
    db.event.count({
      where: { visibility: "PUBLIC", state: { not: "CANCELLED" } },
    }),
    db.creatorCollection.count({
      where: {
        published: true,
        creator: {
          onboarded: true,
          suspended: false,
          anonymizedAt: null,
          handle: { not: null },
        },
      },
    }),
  ]);

  const netSum = ledgerRows[0]?.net_sum ?? 0n;
  const unbalanced = Number(ledgerRows[0]?.unbalanced ?? 0n);

  return {
    checkedAt: new Date().toISOString(),
    isDevelopment: isDevelopment(),
    ledgerBalanced: netSum === 0n && unbalanced === 0,
    ledgerTransactionsCount: Number(ledgerRows[0]?.tx_count ?? 0n),
    publicCreatorsCount,
    verifiedCreatorsCount,
    reviewedCampaignsCount,
    eventsCount,
    publicPacksCount,
  };
}

export interface PublicPackDirectoryItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  theme: string;
  viewsCount: number;
  createdAt: string;
  offersCount: number;
  offersPreview: Array<{ id: string; name: string; objective: string; category: string }>;
  creator: {
    handle: string;
    displayName: string;
    category: string;
    country: string | null;
    avatarUrl: string | null;
    audienceStatus: "VERIFIED" | "DECLARED";
    followers: number;
  };
}

export interface PublicPacksDirectoryData {
  totalMatching: number;
  categories: string[];
  packs: PublicPackDirectoryItem[];
}

export async function getPublicPacksDirectory(params: {
  q?: string;
  category?: string;
  creator?: string;
  verified?: string;
  sort?: string;
}): Promise<PublicPacksDirectoryData> {
  const q = (params.q || "").trim().toLowerCase();
  const categoryFilter = (params.category || "").trim().toLowerCase();
  const creatorFilter = (params.creator || "").trim().toLowerCase().replace(/^@/, "");
  const verifiedOnly = params.verified === "1" || params.verified === "true";
  const sort = params.sort === "offers" || params.sort === "recent" ? params.sort : "featured";

  const rows = await db.creatorCollection.findMany({
    where: {
      published: true,
      creator: {
        onboarded: true,
        suspended: false,
        anonymizedAt: null,
        handle: { not: null },
      },
    },
    orderBy: [{ viewsCount: "desc" }, { createdAt: "desc" }],
    take: 150,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      theme: true,
      viewsCount: true,
      createdAt: true,
      creator: {
        select: {
          handle: true,
          displayName: true,
          category: true,
          country: true,
          avatarStorageKey: true,
          audienceStatus: true,
          audienceVerifiedAt: true,
          followers: true,
        },
      },
      items: {
        orderBy: { sortOrder: "asc" },
        select: {
          campaign: {
            select: {
              id: true,
              name: true,
              objective: true,
              creatorCategories: true,
              state: true,
            },
          },
        },
      },
    },
  });

  const categoriesSet = new Set<string>();
  const mapped: PublicPackDirectoryItem[] = [];

  for (const row of rows) {
    if (!row.creator.handle) continue;
    const cat = row.creator.category || "Creator";
    categoriesSet.add(cat);

    const activeOffers = row.items.filter((it) => it.campaign.state === "ACTIVE");
    const offersList = activeOffers.length > 0 ? activeOffers : row.items;
    const isVerified =
      row.creator.audienceStatus === "VERIFIED" || Boolean(row.creator.audienceVerifiedAt);
    const item: PublicPackDirectoryItem = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      theme: row.theme,
      viewsCount: row.viewsCount,
      createdAt: row.createdAt.toISOString(),
      offersCount: offersList.length,
      offersPreview: offersList.slice(0, 3).map((it) => ({
        id: it.campaign.id,
        name: it.campaign.name,
        objective: it.campaign.objective,
        category: it.campaign.creatorCategories[0] || "General",
      })),
      creator: {
        handle: row.creator.handle,
        displayName: row.creator.displayName,
        category: cat,
        country: row.creator.country,
        avatarUrl: userAvatarUrl(row.creator.handle, row.creator.avatarStorageKey),
        audienceStatus: isVerified ? "VERIFIED" : "DECLARED",
        followers: row.creator.followers,
      },
    };

    if (verifiedOnly && item.creator.audienceStatus !== "VERIFIED") continue;
    if (creatorFilter && item.creator.handle.toLowerCase() !== creatorFilter) continue;
    if (categoryFilter && cat.toLowerCase() !== categoryFilter) continue;
    if (q) {
      const hay = [
        item.title,
        item.description,
        item.creator.displayName,
        item.creator.handle,
        item.creator.category,
        ...item.offersPreview.map((o) => o.name),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    mapped.push(item);
  }

  mapped.sort((a, b) => {
    if (sort === "offers") return b.offersCount - a.offersCount || b.viewsCount - a.viewsCount;
    if (sort === "recent") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return b.viewsCount - a.viewsCount || b.offersCount - a.offersCount;
  });

  return {
    totalMatching: mapped.length,
    categories: [...categoriesSet].sort((a, b) => a.localeCompare(b)),
    packs: mapped.slice(0, 60),
  };
}

export async function checkPublicHandleAvailability(
  rawHandle: string,
  clientKey: string,
  currentUserId?: string,
) {
  await limitRate("handle-check", clientKey, 60, 60);
  const check = validateHandleCandidate(rawHandle);
  if (!check.valid) {
    return {
      normalized: check.normalized,
      valid: false,
      available: false,
      reason: check.reason ?? "INVALID_CHARS",
    };
  }
  const existing = await db.user.findUnique({
    where: { handle: check.normalized },
    select: { id: true },
  });
  const available = !existing || (Boolean(currentUserId) && existing.id === currentUserId);
  return {
    normalized: check.normalized,
    valid: true,
    available,
    reason: available ? undefined : ("TAKEN" as const),
  };
}

// ============================================================================
// Saved Opportunity Filters & In-App Alerts (strictly 0 EUR / 0 RU)
// ============================================================================

const savedFilterSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    query: z.string().trim().max(80).default(""),
    objective: z
      .enum(["", "CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"])
      .default(""),
    deliveryMode: z.enum(["", "OPEN", "INVITE_ONLY", "UGC_BRIEF"]).default(""),
    category: z.string().trim().max(40).default(""),
    notifyInApp: z.boolean().default(true),
  })
  .strict();

export async function listSavedOpportunityFilters(user: User) {
  const filters = await db.savedOpportunityFilter.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: MAX_SAVED_OPPORTUNITY_FILTERS,
  });
  return {
    filters: filters.map((f) => ({
      id: f.id,
      name: f.name,
      query: f.query,
      objective: f.objective,
      deliveryMode: f.deliveryMode,
      category: f.category,
      notifyInApp: f.notifyInApp,
      createdAt: f.createdAt.toISOString(),
    })),
  };
}

export async function createSavedOpportunityFilter(user: User, input: unknown) {
  const value = savedFilterSchema.parse(input);
  return atomic(async (tx) => {
    const count = await tx.savedOpportunityFilter.count({ where: { userId: user.id } });
    assert(
      count < MAX_SAVED_OPPORTUNITY_FILTERS,
      "FILTER_LIMIT_REACHED",
      "You have reached the maximum of 5 saved opportunity filters.",
      409,
    );
    const created = await tx.savedOpportunityFilter.create({
      data: {
        userId: user.id,
        name: value.name,
        query: value.query,
        objective: value.objective,
        deliveryMode: value.deliveryMode,
        category: value.category,
        notifyInApp: value.notifyInApp,
      },
    });
    return {
      filter: {
        id: created.id,
        name: created.name,
        query: created.query,
        objective: created.objective,
        deliveryMode: created.deliveryMode,
        category: created.category,
        notifyInApp: created.notifyInApp,
        createdAt: created.createdAt.toISOString(),
      },
    };
  });
}

export async function deleteSavedOpportunityFilter(user: User, filterId: string) {
  return atomic(async (tx) => {
    const existing = await tx.savedOpportunityFilter.findUnique({
      where: { id: filterId },
      select: { id: true, userId: true },
    });
    assert(
      existing && existing.userId === user.id,
      "FILTER_NOT_FOUND",
      "This saved opportunity filter could not be found.",
      404,
    );
    await tx.savedOpportunityFilter.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  });
}

/**
 * Called inside campaign approval transaction to send non-monetary in-app notifications
 * to users whose saved opportunity watchlists match the newly approved campaign.
 */
export async function notifyMatchingSavedFiltersForCampaign(
  tx: Prisma.TransactionClient,
  campaign: {
    id: string;
    name: string;
    description: string;
    objective: string;
    deliveryMode: string;
    category?: string | null;
    creatorCategories?: readonly string[] | null;
    advertiserId: string;
  },
) {
  const activeFilters = await tx.savedOpportunityFilter.findMany({
    where: {
      notifyInApp: true,
      userId: { not: campaign.advertiserId },
      user: { suspended: false, anonymizedAt: null },
    },
    take: 200,
  });

  const notifiedUsers = new Set<string>();
  for (const filter of activeFilters) {
    if (notifiedUsers.has(filter.userId)) continue;
    if (matchesSavedOpportunityFilter(filter, campaign)) {
      notifiedUsers.add(filter.userId);
      await notifyUser(tx, {
        userId: filter.userId,
        kind: "CAMPAIGN_MATCH",
        titleKey: "p7NotifCampaignAutoMatch",
        bodyParams: { campaign: campaign.name, filter: filter.name },
        href: "/app/opportunities",
      });
    }
  }
}

// ============================================================================
// Formula-Safe CSV Exports (Event Leaderboard, Referrals, Activity, Admin Audit)
// ============================================================================

function parseTimeRange(raw?: string | null): TimeRangeFilter {
  if (raw === "7d" || raw === "30d" || raw === "90d") return raw;
  return "all";
}

export async function exportEventLeaderboardCsv(actor: User, slug: string) {
  const event = await db.event.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      ownerId: true,
      sponsorId: true,
      hostId: true,
    },
  });
  assert(event, "NOT_FOUND", "Event not found.", 404);
  const canExport =
    actor.roles.includes("ADMIN") ||
    event.ownerId === actor.id ||
    event.sponsorId === actor.id ||
    event.hostId === actor.id;
  assert(
    canExport,
    "FORBIDDEN",
    "Only event organizers or administrators can export rankings.",
    403,
  );

  const [memberships, points] = await Promise.all([
    db.eventMembership.findMany({
      where: { eventId: event.id },
      select: {
        userId: true,
        joinedAt: true,
        disqualified: true,
        user: { select: { handle: true, displayName: true } },
      },
    }),
    db.eventPoint.findMany({
      where: { eventId: event.id },
      select: { userId: true, amount: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const scoreMap = new Map<string, { points: number; lastAt: Date | null }>();
  for (const p of points) {
    const cur = scoreMap.get(p.userId) ?? { points: 0, lastAt: null };
    cur.points += p.amount;
    if (p.amount > 0) cur.lastAt = p.createdAt;
    scoreMap.set(p.userId, cur);
  }

  const ranked = memberships
    .filter((m) => !m.disqualified)
    .map((m) => ({
      userId: m.userId,
      handle: m.user.handle || m.userId.slice(0, 8),
      displayName: m.user.displayName,
      points: Math.max(0, scoreMap.get(m.userId)?.points ?? 0),
      attainedAt: scoreMap.get(m.userId)?.lastAt ?? m.joinedAt,
      joinedAt: m.joinedAt,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const diff = a.attainedAt.getTime() - b.attainedAt.getTime();
      if (diff !== 0) return diff;
      return a.userId.localeCompare(b.userId);
    });

  const csv = buildCsv(
    ["rank", "handle", "display_name", "event_points", "joined_at", "event_slug"],
    ranked.map((r, i) => [
      i + 1,
      r.handle,
      r.displayName,
      r.points,
      r.joinedAt.toISOString(),
      event.slug,
    ]),
  );

  return {
    filename: `ruvora-event-leaderboard-${event.slug}.csv`,
    csv,
  };
}

export async function exportReferralsCsv(user: User, rawRange?: string | null) {
  const range = parseTimeRange(rawRange);
  const cutoff = timeRangeCutoffMs(range);
  const rows = await db.referral.findMany({
    where: {
      inviterId: user.id,
      ...(cutoff !== null ? { createdAt: { gte: new Date(cutoff) } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
    select: {
      id: true,
      state: true,
      createdAt: true,
      invitee: { select: { handle: true, displayName: true } },
      credits: { select: { id: true } },
    },
  });

  const csv = buildCsv(
    ["referral_id", "invitee_handle", "invitee_name", "state", "validated_credits", "created_at"],
    rows.map((r) => [
      r.id,
      r.invitee.handle || "pending",
      r.invitee.displayName,
      r.state,
      r.credits.length,
      r.createdAt.toISOString(),
    ]),
  );

  return {
    filename: `ruvora-referrals-${range}.csv`,
    csv,
  };
}

export async function exportActivityCsv(
  user: User,
  rawRange?: string | null,
  rawStatus?: string | null,
) {
  const range = parseTimeRange(rawRange);
  const cutoff = timeRangeCutoffMs(range);
  const validStates = new Set(["VALIDATED", "PENDING_VALIDATION", "REJECTED", "REVERSED"]);
  const stateFilter = rawStatus && validStates.has(rawStatus) ? rawStatus : undefined;

  const rows = await db.activity.findMany({
    where: {
      userId: user.id,
      ...(cutoff !== null ? { createdAt: { gte: new Date(cutoff) } } : {}),
      ...(stateFilter
        ? { state: stateFilter as "VALIDATED" | "PENDING_VALIDATION" | "REJECTED" | "REVERSED" }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
    select: {
      id: true,
      type: true,
      state: true,
      createdAt: true,
      validatedAt: true,
      campaign: { select: { name: true } },
      event: { select: { slug: true } },
    },
  });

  const csv = buildCsv(
    ["activity_id", "campaign", "type", "state", "event_slug", "created_at", "validated_at"],
    rows.map((r) => [
      r.id,
      r.campaign.name,
      r.type,
      r.state,
      r.event?.slug ?? "",
      r.createdAt.toISOString(),
      r.validatedAt ? r.validatedAt.toISOString() : "",
    ]),
  );

  return {
    filename: `ruvora-activities-${range}.csv`,
    csv,
  };
}

export async function exportAdminAuditCsv(
  admin: User,
  params: { action?: string; from?: string; to?: string },
) {
  requireRole(admin, "ADMIN");
  const action = (params.action || "").trim();
  const fromDate =
    params.from && !Number.isNaN(Date.parse(params.from)) ? new Date(params.from) : null;
  const toDate = params.to && !Number.isNaN(Date.parse(params.to)) ? new Date(params.to) : null;

  const rows = await db.auditLog.findMany({
    where: {
      ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: new Date(toDate.getTime() + 86_399_000) } : {}),
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
    select: {
      id: true,
      action: true,
      targetId: true,
      requestId: true,
      createdAt: true,
      actor: { select: { handle: true, displayName: true } },
    },
  });

  const csv = buildCsv(
    ["audit_id", "created_at", "action", "actor_handle", "actor_name", "target_id", "request_id"],
    rows.map((r) => [
      r.id,
      r.createdAt.toISOString(),
      r.action,
      r.actor?.handle ?? "system",
      r.actor?.displayName ?? "System",
      r.targetId,
      r.requestId ?? "",
    ]),
  );

  return {
    filename: `ruvora-admin-audit-${new Date().toISOString().slice(0, 10)}.csv`,
    csv,
  };
}

// ============================================================================
// Advertiser Analytics V3 — Weekly Performance Cohorts & Creator Quality
// ============================================================================

export interface AdvertiserCohortsResult {
  workspaceOwnerId: string;
  weeklyCohorts: WeeklyCohortRow[];
  topCreators: Array<{
    creatorId: string;
    handle: string;
    displayName: string;
    audienceStatus: "VERIFIED" | "DECLARED";
    submittedCount: number;
    validatedCount: number;
    approvalRatePct: number;
    spendMinor: string;
  }>;
  objectiveBreakdown: Array<{
    objective: string;
    submitted: number;
    validated: number;
    spendMinor: string;
  }>;
}

function isoWeekMonday(d: Date): string {
  const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = copy.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + diff);
  return copy.toISOString().slice(0, 10);
}

export async function getAdvertiserCohortsAnalytics(
  user: User,
  workspaceId?: string,
): Promise<AdvertiserCohortsResult> {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const campaigns = await db.campaign.findMany({
    where: { advertiserId: ctx.ownerId },
    select: { id: true, objective: true },
  });
  const campaignIds = campaigns.map((c) => c.id);
  const objByCampaign = new Map(campaigns.map((c) => [c.id, c.objective]));

  if (campaignIds.length === 0) {
    return {
      workspaceOwnerId: ctx.ownerId,
      weeklyCohorts: [],
      topCreators: [],
      objectiveBreakdown: [],
    };
  }

  const activities = await db.activity.findMany({
    where: { campaignId: { in: campaignIds } },
    orderBy: { createdAt: "desc" },
    take: 5000,
    select: {
      campaignId: true,
      creatorId: true,
      state: true,
      billableMinor: true,
      createdAt: true,
      creator: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          audienceVerifiedAt: true,
        },
      },
    },
  });

  const weekMap = new Map<
    string,
    { submitted: number; validated: number; rejected: number; spendMinor: bigint }
  >();
  const creatorMap = new Map<
    string,
    {
      creatorId: string;
      handle: string;
      displayName: string;
      audienceStatus: "VERIFIED" | "DECLARED";
      submitted: number;
      validated: number;
      spendMinor: bigint;
    }
  >();
  const objectiveMap = new Map<
    string,
    { submitted: number; validated: number; spendMinor: bigint }
  >();

  for (const act of activities) {
    const wk = isoWeekMonday(act.createdAt);
    const w = weekMap.get(wk) ?? { submitted: 0, validated: 0, rejected: 0, spendMinor: 0n };
    w.submitted += 1;
    if (act.state === "VALIDATED") {
      w.validated += 1;
      w.spendMinor += act.billableMinor;
    } else if (act.state === "REJECTED" || act.state === "REVERSED") {
      w.rejected += 1;
    }
    weekMap.set(wk, w);

    const obj = objByCampaign.get(act.campaignId) ?? "CLICK";
    const o = objectiveMap.get(obj) ?? { submitted: 0, validated: 0, spendMinor: 0n };
    o.submitted += 1;
    if (act.state === "VALIDATED") {
      o.validated += 1;
      o.spendMinor += act.billableMinor;
    }
    objectiveMap.set(obj, o);

    if (act.creator && act.creator.handle) {
      const c = creatorMap.get(act.creator.id) ?? {
        creatorId: act.creator.id,
        handle: act.creator.handle,
        displayName: act.creator.displayName,
        audienceStatus: act.creator.audienceVerifiedAt ? "VERIFIED" : "DECLARED",
        submitted: 0,
        validated: 0,
        spendMinor: 0n,
      };
      c.submitted += 1;
      if (act.state === "VALIDATED") {
        c.validated += 1;
        c.spendMinor += act.billableMinor;
      }
      creatorMap.set(act.creator.id, c);
    }
  }

  const weeklyCohorts = [...weekMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([weekStart, agg]) =>
      computeWeeklyCohortRow({
        weekStart,
        submitted: agg.submitted,
        validated: agg.validated,
        rejected: agg.rejected,
        spendMinor: agg.spendMinor,
      }),
    );

  const topCreators = [...creatorMap.values()]
    .sort((a, b) => b.validated - a.validated || b.submitted - a.submitted)
    .slice(0, 12)
    .map((c) => ({
      creatorId: c.creatorId,
      handle: c.handle,
      displayName: c.displayName,
      audienceStatus: c.audienceStatus,
      submittedCount: c.submitted,
      validatedCount: c.validated,
      approvalRatePct:
        c.submitted > 0 ? Math.min(100, Math.round((c.validated / c.submitted) * 100)) : 0,
      spendMinor: c.spendMinor.toString(),
    }));

  const objectiveBreakdown = [...objectiveMap.entries()].map(([objective, agg]) => ({
    objective,
    submitted: agg.submitted,
    validated: agg.validated,
    spendMinor: agg.spendMinor.toString(),
  }));

  return {
    workspaceOwnerId: ctx.ownerId,
    weeklyCohorts,
    topCreators,
    objectiveBreakdown,
  };
}
