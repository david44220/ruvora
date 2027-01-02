import { z } from "zod";
import { db } from "./db";
import { isDevelopment } from "./environment";
import { activeRules } from "./rules";
import { normalizeSmartRouting } from "../lib/smart-routing";
import { userAvatarUrl } from "./avatars";
import { isSpotlightActive, normalizeServiceOffers, normalizeSpotlightBanner } from "../lib/pass13";
import { computeReachBudgetEstimate, type ReachBudgetEstimateResult } from "../lib/pass14";
import { normalizePartnershipAvailability, type PartnershipAvailability } from "../lib/pass18";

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
  verifiedBrand?: boolean;
  endAt: string;
  featured: boolean;
  featuredEndsAt: string | null;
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
        advertiser: {
          select: {
            displayName: true,
            workspaceVerifiedBadge: { select: { status: true, expiresAt: true } },
          },
        },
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
  const [escrowSums, activeBoosts] = await Promise.all([
    escrowAccountIds.length
      ? db.ledgerEntry.groupBy({
          by: ["accountId"],
          where: { accountId: { in: escrowAccountIds } },
          _sum: { amountMinor: true },
        })
      : Promise.resolve([]),
    campaignIds.length
      ? db.campaignFeaturedBoost.findMany({
          where: {
            campaignId: { in: campaignIds },
            status: "ACTIVE",
            endsAt: { gt: now },
          },
          select: { campaignId: true, endsAt: true },
        })
      : Promise.resolve([]),
  ]);
  const balanceByAccount = new Map(
    escrowSums.map((row) => [row.accountId, row._sum.amountMinor ?? 0n]),
  );
  const featuredEndsByCampaign = new Map(
    activeBoosts.map((b) => [b.campaignId, b.endsAt.toISOString()]),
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
    const featuredEndsAt = featuredEndsByCampaign.get(c.id) ?? null;
    const kyb = c.advertiser.workspaceVerifiedBadge;
    const verifiedBrand = Boolean(
      kyb && kyb.status === "APPROVED" && kyb.expiresAt && kyb.expiresAt > now,
    );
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
      verifiedBrand,
      endAt: c.endAt.toISOString(),
      featured: Boolean(featuredEndsAt),
      featuredEndsAt,
      isDemo: c.isDemo,
    });
  }
  campaigns.sort((a, b) => Number(b.featured) - Number(a.featured));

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
  verifiedBrand?: boolean;
  creatorHandle: string;
  creatorName: string;
  creatorAvatarUrl: string | null;
  category: string;
  platforms: string[];
  trackedUrl: string;
  featured: boolean;
  featuredEndsAt: string | null;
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
          advertiser: {
            select: {
              displayName: true,
              workspaceVerifiedBadge: { select: { status: true, expiresAt: true } },
            },
          },
        },
      },
    },
  });

  const [shareLinks, dealBoosts] =
    rows.length > 0
      ? await Promise.all([
          db.shareLink.findMany({
            where: {
              active: true,
              source: "CAMPAIGN",
              campaignId: { in: rows.map((r) => r.campaignId) },
              ownerId: { in: rows.map((r) => r.creatorId) },
            },
            select: { ownerId: true, campaignId: true, slug: true, customSlug: true },
            orderBy: { createdAt: "desc" },
          }),
          db.campaignFeaturedBoost.findMany({
            where: {
              campaignId: { in: rows.map((r) => r.campaignId) },
              status: "ACTIVE",
              endsAt: { gt: now },
            },
            select: { campaignId: true, endsAt: true },
          }),
        ])
      : [[], []];
  const shareByPair = new Map<string, string>();
  for (const s of shareLinks) {
    if (!s.campaignId) continue;
    const key = `${s.ownerId}:${s.campaignId}`;
    if (!shareByPair.has(key)) {
      shareByPair.set(key, `/go/${s.customSlug || s.slug}`);
    }
  }
  const featuredEndsByCampaign = new Map(
    dealBoosts.map((b) => [b.campaignId, b.endsAt.toISOString()]),
  );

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

    const featuredEndsAt = featuredEndsByCampaign.get(row.campaign.id) ?? null;
    const kyb = row.campaign.advertiser.workspaceVerifiedBadge;
    const verifiedBrand = Boolean(
      kyb && kyb.status === "APPROVED" && kyb.expiresAt && kyb.expiresAt > now,
    );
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
      verifiedBrand,
      creatorHandle: row.creator.handle,
      creatorName: row.creator.displayName,
      creatorAvatarUrl: userAvatarUrl(row.creator.handle, row.creator.avatarStorageKey),
      category,
      platforms,
      trackedUrl:
        shareByPair.get(`${row.creatorId}:${row.campaignId}`) ?? `/offers/${row.campaign.id}`,
      featured: Boolean(featuredEndsAt),
      featuredEndsAt,
      isDemo: row.campaign.isDemo,
    });
  }
  deals.sort((a, b) => Number(b.featured) - Number(a.featured));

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

export interface PublicCreatorDirectoryItem {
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
  brandInquiriesEnabled: boolean;
  partnershipAvailability?: PartnershipAvailability;
  serviceOffersCount: number;
  serviceOffersPreview: { title: string; platform: string; indicativePriceLabel: string }[];
  hasSpotlight: boolean;
  creatorPro?: boolean;
  storeProductsCount?: number;
  isSponsored?: boolean;
  sponsoredEndsAt?: string | null;
  showcaseCount: number;
  updatedAt: string;
  isDemo: boolean;
}

export interface PublicCreatorsDirectoryData {
  creators: PublicCreatorDirectoryItem[];
  categories: string[];
  countries: string[];
  platforms: string[];
  totalMatching: number;
  development: boolean;
}

/**
 * Open-access SEO directory of opt-in Ruvora creators (/creators & GET /api/creators).
 * Strictly public fields; zero private PII or monetary ledger data exposed.
 */
export async function getPublicCreatorsDirectory(
  rawFilters: Record<string, string | undefined> = {},
): Promise<PublicCreatorsDirectoryData> {
  const dev = isDevelopment();
  const now = new Date();
  const qLower = (rawFilters.q ?? "").trim().toLowerCase();
  const catLower = (rawFilters.category ?? "").trim().toLowerCase();
  const countryUpper = (rawFilters.country ?? "").trim().toUpperCase();
  const platLower = (rawFilters.platform ?? "").trim().toLowerCase();
  const availUpper = (rawFilters.availability ?? "").trim().toUpperCase();
  const verifiedOnly = rawFilters.verified === "1" || rawFilters.verified === "true";
  const openToBrandsOnly = rawFilters.openToBrands === "1" || rawFilters.openToBrands === "true";
  const hasRateCardOnly = rawFilters.hasRateCard === "1" || rawFilters.hasRateCard === "true";
  const proOnly = rawFilters.pro === "1" || rawFilters.pro === "true";
  const storeOnly = rawFilters.store === "1" || rawFilters.store === "true";
  const sponsoredOnly = rawFilters.sponsored === "1" || rawFilters.sponsored === "true";
  const sort =
    rawFilters.sort === "followers" || rawFilters.sort === "recent" ? rawFilters.sort : "trust";

  const [rows, activeSpotlights] = await Promise.all([
    db.user.findMany({
      where: {
        suspended: false,
        economicHold: false,
        directoryOptIn: true,
        onboarded: true,
        handle: { not: null },
        roles: { has: "CREATOR" },
        ...(dev ? {} : { isDemo: false }),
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
        brandInquiriesEnabled: true,
        serviceOffers: true,
        spotlightBanner: true,
        partnershipAvailability: true,
        updatedAt: true,
        isDemo: true,
        creatorSubscription: {
          select: { planCode: true, status: true, currentPeriodEnd: true },
        },
        _count: {
          select: {
            showcaseItems: { where: { pinned: true } },
            storeProducts: { where: { active: true } },
          },
        },
      },
      orderBy: [{ followers: "desc" }, { updatedAt: "desc" }],
      take: 120,
    }),
    db.creatorSpotlightBoost.findMany({
      where: { status: "ACTIVE", endsAt: { gt: now } },
      select: { creatorId: true, endsAt: true },
      orderBy: { createdAt: "asc" },
      take: 12,
    }),
  ]);

  const sponsoredMap = new Map(activeSpotlights.map((b) => [b.creatorId, b.endsAt.toISOString()]));

  const allCategories = new Set<string>();
  const allCountries = new Set<string>();
  const allPlatforms = new Set<string>();
  const matched: PublicCreatorDirectoryItem[] = [];

  for (const u of rows) {
    if (!u.handle) continue;
    const socials = Array.isArray(u.socialLinks)
      ? (u.socialLinks as { platform?: string }[])
          .map((s) => (typeof s?.platform === "string" ? s.platform.trim() : ""))
          .filter(Boolean)
      : [];
    const uniquePlatforms = [...new Set(socials)];
    const offers = normalizeServiceOffers(u.serviceOffers);
    const spotlight = normalizeSpotlightBanner(u.spotlightBanner);
    const availability = normalizePartnershipAvailability(u.partnershipAvailability);
    const creatorPro = Boolean(
      u.creatorSubscription &&
      u.creatorSubscription.planCode === "CREATOR_PRO" &&
      u.creatorSubscription.status === "ACTIVE" &&
      u.creatorSubscription.currentPeriodEnd > now,
    );
    const storeProductsCount = u._count.storeProducts;
    const sponsoredEndsAt = sponsoredMap.get(u.id) ?? null;
    const isSponsored = Boolean(sponsoredEndsAt);

    if (u.category) allCategories.add(u.category);
    if (u.country) allCountries.add(u.country);
    for (const p of uniquePlatforms) allPlatforms.add(p);

    if (verifiedOnly && u.audienceStatus !== "VERIFIED") continue;
    if (openToBrandsOnly && !u.brandInquiriesEnabled) continue;
    if (hasRateCardOnly && offers.length === 0) continue;
    if (proOnly && !creatorPro) continue;
    if (storeOnly && storeProductsCount === 0) continue;
    if (sponsoredOnly && !isSponsored) continue;
    if (
      availUpper &&
      (availUpper === "OPEN" || availUpper === "LIMITED" || availUpper === "BOOKED") &&
      availability.status !== availUpper
    ) {
      continue;
    }
    if (countryUpper && /^[A-Z]{2}$/.test(countryUpper) && u.country !== countryUpper) continue;
    if (catLower && u.category.toLowerCase() !== catLower) continue;
    if (platLower && !uniquePlatforms.some((p) => p.toLowerCase() === platLower)) continue;
    if (
      qLower &&
      !u.displayName.toLowerCase().includes(qLower) &&
      !u.handle.toLowerCase().includes(qLower) &&
      !u.bio.toLowerCase().includes(qLower) &&
      !u.category.toLowerCase().includes(qLower) &&
      !(u.city ?? "").toLowerCase().includes(qLower)
    ) {
      continue;
    }

    matched.push({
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
      socialPlatforms: uniquePlatforms,
      brandInquiriesEnabled: u.brandInquiriesEnabled,
      partnershipAvailability: availability,
      serviceOffersCount: offers.length,
      serviceOffersPreview: offers.slice(0, 2).map((o) => ({
        title: o.title,
        platform: o.platform,
        indicativePriceLabel: o.indicativePriceLabel,
      })),
      hasSpotlight: isSpotlightActive(spotlight),
      creatorPro,
      storeProductsCount,
      isSponsored,
      sponsoredEndsAt,
      showcaseCount: u._count.showcaseItems,
      updatedAt: u.updatedAt.toISOString(),
      isDemo: u.isDemo,
    });
  }

  matched.sort((a, b) => {
    const aSp = Number(Boolean(a.isSponsored));
    const bSp = Number(Boolean(b.isSponsored));
    if (aSp !== bSp) return bSp - aSp;
    if (sort === "followers") return b.followers - a.followers;
    if (sort === "recent") return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    const aVer = Number(a.audienceStatus === "VERIFIED");
    const bVer = Number(b.audienceStatus === "VERIFIED");
    if (aVer !== bVer) return bVer - aVer;
    return b.followers - a.followers;
  });

  return {
    creators: matched,
    categories: [...allCategories].sort(),
    countries: [...allCountries].sort(),
    platforms: [...allPlatforms].sort(),
    totalMatching: matched.length,
    development: dev,
  };
}

const reachEstimatorQuerySchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  category: z.string().trim().max(40).optional(),
  platform: z.string().trim().max(30).optional(),
  verifiedOnly: z.boolean().optional().default(false),
  objective: z
    .enum(["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"])
    .optional()
    .default("CLICK"),
  budgetMinor: z.coerce.bigint().min(100n).max(1_000_000_000n).optional().default(50000n),
  unitCostMinor: z.coerce.bigint().min(1n).max(10_000_000n).optional().default(50n),
});

/**
 * Live Reach & Budget Estimator querying real public opt-in creator supply.
 * Strictly indicative planning estimate — 0 EUR / 0 RU created.
 */
export async function estimatePublicReachBudget(
  rawInput: Record<string, string | boolean | undefined> = {},
): Promise<ReachBudgetEstimateResult & { development: boolean }> {
  const cleaned = Object.fromEntries(
    Object.entries(rawInput).filter(([, v]) => v !== undefined && v !== ""),
  );
  const parsed = reachEstimatorQuerySchema.safeParse({
    ...cleaned,
    verifiedOnly:
      cleaned.verifiedOnly === true ||
      cleaned.verifiedOnly === "1" ||
      cleaned.verifiedOnly === "true",
  });
  const q = parsed.success
    ? parsed.data
    : {
        country: undefined,
        category: undefined,
        platform: undefined,
        verifiedOnly: false,
        objective: "CLICK" as const,
        budgetMinor: 50000n,
        unitCostMinor: 50n,
      };

  const dev = isDevelopment();
  const rows = await db.user.findMany({
    where: {
      suspended: false,
      economicHold: false,
      directoryOptIn: true,
      onboarded: true,
      handle: { not: null },
      roles: { has: "CREATOR" },
      ...(dev ? {} : { isDemo: false }),
      ...(q.country ? { country: q.country } : {}),
      ...(q.verifiedOnly ? { audienceStatus: "VERIFIED" } : {}),
    },
    select: {
      followers: true,
      audienceStatus: true,
      category: true,
      socialLinks: true,
    },
    take: 500,
  });

  const catLower = q.category?.toLowerCase();
  const platLower = q.platform?.toLowerCase();

  let matchingCreators = 0;
  let verifiedCreators = 0;
  let totalFollowersReach = 0;

  for (const row of rows) {
    if (catLower && !row.category.toLowerCase().includes(catLower)) continue;
    if (platLower) {
      const platforms = Array.isArray(row.socialLinks)
        ? (row.socialLinks as { platform?: string }[]).map((s) => (s?.platform ?? "").toLowerCase())
        : [];
      if (!platforms.includes(platLower)) continue;
    }
    matchingCreators += 1;
    if (row.audienceStatus === "VERIFIED") verifiedCreators += 1;
    totalFollowersReach += Math.max(0, row.followers);
  }

  return {
    ...computeReachBudgetEstimate({
      matchingCreators,
      verifiedCreators,
      totalFollowersReach,
      budgetMinor: q.budgetMinor,
      unitCostMinor: q.unitCostMinor,
      objective: q.objective,
    }),
    development: dev,
  };
}
