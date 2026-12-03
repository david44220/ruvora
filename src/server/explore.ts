import { z } from "zod";
import { db } from "./db";
import { isDevelopment } from "./environment";
import { activeRules } from "./rules";
import { normalizeSmartRouting } from "../lib/smart-routing";
import { userAvatarUrl } from "./avatars";

const exploreQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  objective: z
    .enum(["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION", "CREATOR_PROMOTION"])
    .optional(),
  platform: z.string().trim().max(30).optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  category: z.string().trim().max(40).optional(),
});

export type ExploreFilters = z.infer<typeof exploreQuerySchema>;

export interface PublicExploreCampaign {
  id: string;
  name: string;
  description: string;
  objective: string;
  deliveryMode: string;
  allowedCountries: string[];
  allowedCities: string[];
  allowedPlatforms: string[];
  creatorCategories: string[];
  minimumCreatorFollowers: number;
  maximumCreatorFollowers: number | null;
  hasBrief: boolean;
  hasSmartRouting: boolean;
  budgetRemainingPct: number;
  advertiserName: string;
  endAt: string;
  isDemo: boolean;
}

export interface PublicExploreCreator {
  handle: string;
  displayName: string;
  bio: string;
  category: string;
  city: string | null;
  country: string | null;
  followers: number;
  audienceStatus: string;
  audienceVerifiedPlatform: string | null;
  profileTheme: string;
  avatarUrl: string | null;
  socialPlatforms: string[];
  showcaseCount: number;
  isDemo: boolean;
}

import type { PublicLeaderboardEntry } from "./retention";

export interface ExploreMarketplaceData {
  campaigns: PublicExploreCampaign[];
  creators: PublicExploreCreator[];
  leaderboard: PublicLeaderboardEntry[];
  policy: {
    ruleVersion: string;
    followerThreshold: number;
    rates: Record<
      string,
      {
        creatorRuMicros: string;
        userRuMicros: string;
        xp: number;
      }
    >;
  };
  development: boolean;
}

export async function getExploreMarketplace(
  rawFilters: Record<string, string | undefined> = {},
): Promise<ExploreMarketplaceData> {
  const cleaned = Object.fromEntries(
    Object.entries(rawFilters).filter(([, v]) => typeof v === "string" && v.trim() !== ""),
  );
  const parsed = exploreQuerySchema.safeParse(cleaned);
  const filters: ExploreFilters = parsed.success ? parsed.data : {};
  const now = new Date();
  const dev = isDevelopment();

  const [{ record, config }, rawCampaigns, rawCreators] = await Promise.all([
    activeRules(db),
    db.campaign.findMany({
      where: {
        state: "ACTIVE",
        startAt: { lte: now },
        endAt: { gt: now },
        ...(dev ? {} : { isDemo: false }),
        ...(filters.objective ? { objective: filters.objective } : {}),
        ...(filters.q
          ? {
              OR: [
                { name: { contains: filters.q, mode: "insensitive" } },
                { description: { contains: filters.q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        advertiser: { select: { displayName: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 48,
    }),
    db.user.findMany({
      where: {
        suspended: false,
        economicHold: false,
        directoryOptIn: true,
        handle: { not: null },
        roles: { has: "CREATOR" },
        ...(dev ? {} : { isDemo: false }),
        ...(filters.country ? { country: filters.country } : {}),
        ...(filters.q
          ? {
              OR: [
                { displayName: { contains: filters.q, mode: "insensitive" } },
                { handle: { contains: filters.q, mode: "insensitive" } },
                { bio: { contains: filters.q, mode: "insensitive" } },
                { category: { contains: filters.q, mode: "insensitive" } },
                { city: { contains: filters.q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        handle: true,
        displayName: true,
        bio: true,
        category: true,
        city: true,
        country: true,
        followers: true,
        audienceStatus: true,
        audienceVerifiedPlatform: true,
        profileTheme: true,
        avatarStorageKey: true,
        socialLinks: true,
        isDemo: true,
        _count: { select: { showcaseItems: { where: { pinned: true } } } },
      },
      orderBy: [{ audienceStatus: "asc" }, { followers: "desc" }],
      take: 36,
    }),
  ]);

  const campaignIds = rawCampaigns.map((c) => c.id);
  const escrowAccountIds = campaignIds.map((id) => `campaign:${id}`);
  const escrowSums = escrowAccountIds.length
    ? await db.ledgerEntry.groupBy({
        by: ["accountId"],
        where: { accountId: { in: escrowAccountIds } },
        _sum: { amountMinor: true },
      })
    : [];
  const balanceByAccount = new Map(
    escrowSums.map((row) => [row.accountId, row._sum.amountMinor ?? 0n]),
  );

  const qLower = filters.q?.toLowerCase();
  const catLower = filters.category?.toLowerCase();
  const platLower = filters.platform?.toLowerCase();

  const campaigns: PublicExploreCampaign[] = [];
  for (const c of rawCampaigns) {
    const remaining = balanceByAccount.get(`campaign:${c.id}`) ?? 0n;
    if (remaining < c.unitCostMinor) continue;
    if (filters.country && c.allowedCountries.length > 0) {
      if (!c.allowedCountries.includes(filters.country)) continue;
    }
    if (platLower && c.allowedPlatforms.length > 0) {
      if (!c.allowedPlatforms.some((p) => p.toLowerCase() === platLower)) continue;
    }
    if (catLower && c.creatorCategories.length > 0) {
      if (!c.creatorCategories.some((cat) => cat.toLowerCase().includes(catLower))) continue;
    }
    const briefObj = c.creativeBrief as Record<string, unknown> | null;
    const hasBrief = Boolean(
      briefObj &&
      (briefObj.headline ||
        (Array.isArray(briefObj.talkingPoints) && briefObj.talkingPoints.length > 0) ||
        briefObj.cta),
    );
    const pct =
      c.budgetMinor > 0n
        ? Math.max(0, Math.min(100, Number((remaining * 100n) / c.budgetMinor)))
        : 0;
    campaigns.push({
      id: c.id,
      name: c.name,
      description: c.description,
      objective: c.objective,
      deliveryMode: c.deliveryMode,
      allowedCountries: c.allowedCountries,
      allowedCities: c.allowedCities,
      allowedPlatforms: c.allowedPlatforms,
      creatorCategories: c.creatorCategories,
      minimumCreatorFollowers: c.minimumCreatorFollowers,
      maximumCreatorFollowers: c.maximumCreatorFollowers,
      hasBrief,
      hasSmartRouting: Boolean(normalizeSmartRouting(c.smartRouting)),
      budgetRemainingPct: pct,
      advertiserName: c.advertiser.displayName,
      endAt: c.endAt.toISOString(),
      isDemo: c.isDemo,
    });
  }

  const creators: PublicExploreCreator[] = [];
  for (const u of rawCreators) {
    if (!u.handle) continue;
    const socials = Array.isArray(u.socialLinks)
      ? (u.socialLinks as { platform?: string }[])
          .map((s) => (typeof s?.platform === "string" ? s.platform.trim() : ""))
          .filter(Boolean)
      : [];
    if (platLower && !socials.some((p) => p.toLowerCase() === platLower)) continue;
    if (catLower && !u.category.toLowerCase().includes(catLower)) continue;
    if (
      qLower &&
      !u.displayName.toLowerCase().includes(qLower) &&
      !u.handle.toLowerCase().includes(qLower) &&
      !u.category.toLowerCase().includes(qLower) &&
      !(u.city ?? "").toLowerCase().includes(qLower) &&
      !u.bio.toLowerCase().includes(qLower)
    ) {
      continue;
    }
    creators.push({
      handle: u.handle,
      displayName: u.displayName,
      bio: u.bio,
      category: u.category,
      city: u.city,
      country: u.country,
      followers: u.followers,
      audienceStatus: u.audienceStatus,
      audienceVerifiedPlatform: u.audienceVerifiedPlatform,
      profileTheme: u.profileTheme,
      avatarUrl: userAvatarUrl(u.handle, u.avatarStorageKey),
      socialPlatforms: [...new Set(socials)],
      showcaseCount: u._count.showcaseItems,
      isDemo: u.isDemo,
    });
  }

  const rates: ExploreMarketplaceData["policy"]["rates"] = {};
  for (const [obj, rate] of Object.entries(config.reward.rates)) {
    if (!rate) continue;
    rates[obj] = {
      creatorRuMicros: rate.creatorRuMicros.toString(),
      userRuMicros: rate.userRuMicros.toString(),
      xp: rate.xp,
    };
  }

  const { getPublicOptInLeaderboard } = await import("./retention");
  const leaderboard = await getPublicOptInLeaderboard(12);

  return {
    campaigns,
    creators,
    leaderboard,
    policy: {
      ruleVersion: record.version,
      followerThreshold: config.creatorFollowerThreshold,
      rates,
    },
    development: dev,
  };
}

export interface PublicDealItem {
  id: string;
  code: string;
  discountLabel: string;
  usesCount: number;
  maxUses: number | null;
  expiresAt: string | null;
  campaignId: string;
  campaignName: string;
  campaignDescription: string;
  objective: string;
  advertiserName: string;
  creatorHandle: string;
  creatorName: string;
  creatorAvatarUrl: string | null;
  category: string;
  platforms: string[];
  trackedUrl: string;
  isDemo: boolean;
}

export interface PublicDealsData {
  deals: PublicDealItem[];
  categories: string[];
  platforms: string[];
  development: boolean;
}

/**
 * Open-access SEO directory of active creator promo codes linked to currently running
 * reviewed campaigns. Zero advertiser budget minor units exposed.
 */
export async function getPublicDeals(
  rawFilters: Record<string, string | undefined> = {},
): Promise<PublicDealsData> {
  const { userAvatarUrl } = await import("./avatars");
  const now = new Date();
  const dev = isDevelopment();
  const qLower = (rawFilters.q ?? "").trim().toLowerCase();
  const catLower = (rawFilters.category ?? "").trim().toLowerCase();
  const platLower = (rawFilters.platform ?? "").trim().toLowerCase();

  const rows = await db.promoCode.findMany({
    where: {
      active: true,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      creator: {
        suspended: false,
        handle: { not: null },
        ...(dev ? {} : { isDemo: false }),
      },
      campaign: {
        state: "ACTIVE",
        startAt: { lte: now },
        endAt: { gt: now },
        advertiser: { suspended: false },
        ...(dev ? {} : { isDemo: false }),
      },
    },
    orderBy: [{ usesCount: "desc" }, { createdAt: "desc" }],
    take: 60,
    include: {
      creator: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          avatarStorageKey: true,
          category: true,
          socialLinks: true,
        },
      },
      campaign: {
        select: {
          id: true,
          name: true,
          description: true,
          objective: true,
          allowedPlatforms: true,
          creatorCategories: true,
          isDemo: true,
          advertiser: { select: { displayName: true } },
        },
      },
    },
  });

  const shareLinks =
    rows.length > 0
      ? await db.shareLink.findMany({
          where: {
            active: true,
            source: "CAMPAIGN",
            campaignId: { in: rows.map((r) => r.campaignId) },
            ownerId: { in: rows.map((r) => r.creatorId) },
          },
          select: { ownerId: true, campaignId: true, slug: true, customSlug: true },
          orderBy: { createdAt: "desc" },
        })
      : [];
  const shareByPair = new Map<string, string>();
  for (const s of shareLinks) {
    if (!s.campaignId) continue;
    const key = `${s.ownerId}:${s.campaignId}`;
    if (!shareByPair.has(key)) {
      shareByPair.set(key, `/go/${s.customSlug || s.slug}`);
    }
  }

  const allCategories = new Set<string>();
  const allPlatforms = new Set<string>();
  const deals: PublicDealItem[] = [];

  for (const row of rows) {
    if (!row.creator.handle) continue;
    if (row.maxUses !== null && row.usesCount >= row.maxUses) continue;

    const creatorSocials = Array.isArray(row.creator.socialLinks)
      ? (row.creator.socialLinks as { platform?: string }[])
          .map((s) => (typeof s?.platform === "string" ? s.platform.trim() : ""))
          .filter(Boolean)
      : [];
    const platforms = [
      ...new Set([...(row.campaign.allowedPlatforms ?? []), ...creatorSocials]),
    ].slice(0, 6);
    const category = row.campaign.creatorCategories?.[0] || row.creator.category || "Creator";
    if (category) allCategories.add(category);
    for (const p of platforms) allPlatforms.add(p);

    if (catLower && category.toLowerCase() !== catLower) continue;
    if (platLower && !platforms.some((p) => p.toLowerCase() === platLower)) continue;
    if (
      qLower &&
      !row.code.toLowerCase().includes(qLower) &&
      !row.campaign.name.toLowerCase().includes(qLower) &&
      !row.campaign.advertiser.displayName.toLowerCase().includes(qLower) &&
      !row.creator.displayName.toLowerCase().includes(qLower) &&
      !row.creator.handle.toLowerCase().includes(qLower)
    ) {
      continue;
    }

    deals.push({
      id: row.id,
      code: row.code,
      discountLabel: row.discountLabel || "",
      usesCount: row.usesCount,
      maxUses: row.maxUses,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      campaignId: row.campaign.id,
      campaignName: row.campaign.name,
      campaignDescription: row.campaign.description,
      objective: row.campaign.objective,
      advertiserName: row.campaign.advertiser.displayName,
      creatorHandle: row.creator.handle,
      creatorName: row.creator.displayName,
      creatorAvatarUrl: userAvatarUrl(row.creator.handle, row.creator.avatarStorageKey),
      category,
      platforms,
      trackedUrl:
        shareByPair.get(`${row.creatorId}:${row.campaignId}`) ?? `/offers/${row.campaign.id}`,
      isDemo: row.campaign.isDemo,
    });
  }

  return {
    deals,
    categories: [...allCategories].sort(),
    platforms: [...allPlatforms].sort(),
    development: dev,
  };
}

export interface LandingShowcaseData {
  stats: {
    creatorsCount: number;
    offersCount: number;
    dealsCount: number;
    eventsCount: number;
  };
  creators: {
    handle: string;
    displayName: string;
    category: string;
    followers: number;
    audienceStatus: string;
    avatarUrl: string | null;
  }[];
  offers: {
    id: string;
    name: string;
    objective: string;
    advertiserName: string;
  }[];
  events: {
    slug: string;
    title: string;
    state: string;
  }[];
  development: boolean;
}

/**
 * Live SSR showcase data for the public landing page (/).
 * Strictly public opt-in creators, active offers, active deals & open public events;
 * zero monetary escrow figures or private PII exposed.
 */
export async function getLandingShowcase(): Promise<LandingShowcaseData> {
  const { userAvatarUrl } = await import("./avatars");
  const now = new Date();
  const dev = isDevelopment();
  const demoFilter = dev ? {} : { isDemo: false };

  const [creatorsCount, offersCount, dealsCount, eventsCount, rawCreators, rawOffers, rawEvents] =
    await Promise.all([
      db.user.count({
        where: { suspended: false, directoryOptIn: true, handle: { not: null }, ...demoFilter },
      }),
      db.campaign.count({
        where: { state: "ACTIVE", startAt: { lte: now }, endAt: { gt: now }, ...demoFilter },
      }),
      db.promoCode.count({
        where: {
          active: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          campaign: { state: "ACTIVE", startAt: { lte: now }, endAt: { gt: now }, ...demoFilter },
        },
      }),
      db.event.count({
        where: {
          visibility: "PUBLIC",
          state: { in: ["ACTIVE", "SCHEDULED"] },
          endAt: { gt: now },
          ...demoFilter,
        },
      }),
      db.user.findMany({
        where: { suspended: false, directoryOptIn: true, handle: { not: null }, ...demoFilter },
        orderBy: [{ followers: "desc" }, { createdAt: "desc" }],
        take: 4,
        select: {
          handle: true,
          displayName: true,
          category: true,
          followers: true,
          audienceStatus: true,
          avatarStorageKey: true,
        },
      }),
      db.campaign.findMany({
        where: { state: "ACTIVE", startAt: { lte: now }, endAt: { gt: now }, ...demoFilter },
        orderBy: [{ createdAt: "desc" }],
        take: 4,
        select: {
          id: true,
          name: true,
          objective: true,
          advertiser: { select: { displayName: true } },
        },
      }),
      db.event.findMany({
        where: {
          visibility: "PUBLIC",
          state: { in: ["ACTIVE", "SCHEDULED"] },
          endAt: { gt: now },
          ...demoFilter,
        },
        orderBy: [{ createdAt: "desc" }],
        take: 3,
        select: { slug: true, title: true, state: true },
      }),
    ]);

  return {
    stats: { creatorsCount, offersCount, dealsCount, eventsCount },
    creators: rawCreators
      .filter((u): u is typeof u & { handle: string } => Boolean(u.handle))
      .map((u) => ({
        handle: u.handle,
        displayName: u.displayName,
        category: u.category,
        followers: u.followers,
        audienceStatus: u.audienceStatus,
        avatarUrl: userAvatarUrl(u.handle, u.avatarStorageKey),
      })),
    offers: rawOffers.map((c) => ({
      id: c.id,
      name: c.name,
      objective: c.objective,
      advertiserName: c.advertiser.displayName,
    })),
    events: rawEvents,
    development: dev,
  };
}
