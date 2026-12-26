import type { Prisma, User } from "@prisma/client";
import { db } from "./db";
import { requireRole } from "./auth";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { getChannelAnalytics } from "./social-promote";
import { computeBudgetPacing } from "../lib/pass13";

function jsonRecord(value: Prisma.JsonValue | undefined): Prisma.JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function creatorAllocation(snapshot: Prisma.JsonValue, userId: string) {
  const root = jsonRecord(snapshot);
  const preview = jsonRecord(root?.preview);
  const allocations = preview?.allocations;
  if (!Array.isArray(allocations)) return 0n;
  return allocations.reduce((sum: bigint, value) => {
    const allocation = jsonRecord(value);
    return allocation?.userId === userId &&
      allocation.category === "CREATOR" &&
      typeof allocation.amountMinor === "string" &&
      /^\d+$/.test(allocation.amountMinor)
      ? sum + BigInt(allocation.amountMinor)
      : sum;
  }, 0n);
}
const unitTotal = (units: { amountMicros: bigint; state: string }[]) =>
  units
    .filter((unit) => ["VALIDATED", "CONSUMED"].includes(unit.state))
    .reduce((sum, unit) => sum + unit.amountMicros, 0n);

export async function getCreatorAnalytics(user: User) {
  requireRole(user, "CREATOR");
  const endAt = new Date(),
    startAt = new Date(endAt.getTime() - 90 * 86400000);
  const [growth, contexts, activities, units, referrals, distributions] = await Promise.all([
    db.growthEvent.findMany({
      where: { creatorId: user.id, occurredAt: { gte: startAt, lt: endAt } },
      orderBy: { occurredAt: "asc" },
    }),
    db.growthEvent.count({
      where: {
        creatorId: user.id,
        type: "ATTRIBUTED_SESSION",
        occurredAt: { gte: startAt, lt: endAt },
      },
    }),
    db.activity.findMany({
      where: {
        creatorId: user.id,
        OR: [
          { createdAt: { gte: startAt, lt: endAt } },
          { validatedAt: { gte: startAt, lt: endAt } },
        ],
      },
      include: {
        campaign: { select: { id: true, name: true, isDemo: true } },
        rewards: { where: { userId: user.id, category: "CREATOR" } },
      },
    }),
    db.rewardUnit.findMany({
      where: { userId: user.id, category: "CREATOR", createdAt: { gte: startAt, lt: endAt } },
      select: { amountMicros: true, state: true },
    }),
    db.referral.count({
      where: {
        inviterId: user.id,
        attributionId: { not: null },
        createdAt: { gte: startAt, lt: endAt },
      },
    }),
    db.distribution.findMany({
      where: {
        state: "FINALIZED",
        rewardUnits: { some: { userId: user.id, category: "CREATOR" } },
        finalizedAt: { gte: startAt, lt: endAt },
      },
      select: { id: true, finalizedAt: true, snapshot: true },
    }),
  ]);
  const count = (type: string) => growth.filter((event) => event.type === type).length;
  const allocations = distributions.map((item) => ({
    distributionId: item.id,
    createdAt: item.finalizedAt!,
    amountMinor: creatorAllocation(item.snapshot, user.id),
  }));
  const campaigns = new Map<
    string,
    {
      id: string;
      name: string;
      starts: number;
      validatedActions: number;
      rejectedActions: number;
      creatorRuMicros: bigint;
    }
  >();
  const startedCampaigns = await db.campaign.findMany({
    where: {
      id: {
        in: [
          ...new Set(
            growth
              .filter((event) => event.type === "CAMPAIGN_START" && event.campaignId)
              .map((event) => event.campaignId!),
          ),
        ],
      },
    },
    select: { id: true, name: true },
  });
  for (const campaign of startedCampaigns)
    campaigns.set(campaign.id, {
      ...campaign,
      starts: growth.filter(
        (event) => event.type === "CAMPAIGN_START" && event.campaignId === campaign.id,
      ).length,
      validatedActions: 0,
      rejectedActions: 0,
      creatorRuMicros: 0n,
    });
  for (const activity of activities) {
    const row = campaigns.get(activity.campaignId) ?? {
      id: activity.campaignId,
      name: activity.campaign.name,
      starts: growth.filter(
        (event) => event.type === "CAMPAIGN_START" && event.campaignId === activity.campaignId,
      ).length,
      validatedActions: 0,
      rejectedActions: 0,
      creatorRuMicros: 0n,
    };
    if (activity.state === "VALIDATED") row.validatedActions++;
    if (["REJECTED", "REVERSED"].includes(activity.state)) row.rejectedActions++;
    row.creatorRuMicros += unitTotal(activity.rewards);
    campaigns.set(row.id, row);
  }
  const daily = new Map<
    string,
    { date: string; visits: number; starts: number; validatedActions: number }
  >();
  for (const event of growth) {
    const date = event.occurredAt.toISOString().slice(0, 10),
      row = daily.get(date) ?? { date, visits: 0, starts: 0, validatedActions: 0 };
    if (event.type === "PROFILE_VIEW") row.visits++;
    if (event.type === "CAMPAIGN_START") row.starts++;
    daily.set(date, row);
  }
  for (const activity of activities.filter((item) => item.state === "VALIDATED")) {
    const date = (activity.validatedAt ?? activity.createdAt).toISOString().slice(0, 10),
      row = daily.get(date) ?? { date, visits: 0, starts: 0, validatedActions: 0 };
    row.validatedActions++;
    daily.set(date, row);
  }
  return {
    isDemo:
      user.isDemo ||
      growth.some((item) => item.isDemo) ||
      activities.some((item) => item.campaign.isDemo),
    window: { startAt, endAt },
    summary: {
      profileViews: count("PROFILE_VIEW"),
      attributedSessions: contexts,
      registrations: count("REGISTRATION"),
      campaignStarts: count("CAMPAIGN_START"),
      validatedActions: activities.filter((item) => item.state === "VALIDATED").length,
      conversions: activities.filter(
        (item) => item.state === "VALIDATED" && item.type === "CONVERSION",
      ).length,
      rejectedActions: activities.filter((item) => ["REJECTED", "REVERSED"].includes(item.state))
        .length,
      pendingActivities: activities.filter((item) => item.state === "PENDING_VALIDATION").length,
      creatorRuMicros: unitTotal(units),
      pendingCreatorRuMicros: units
        .filter((unit) => unit.state === "PENDING")
        .reduce((sum, unit) => sum + unit.amountMicros, 0n),
      eventJoins: count("EVENT_JOIN"),
      referrals,
      moneyAllocatedMinor: allocations.reduce((sum, row) => sum + row.amountMinor, 0n),
    },
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    byChannel: await getChannelAnalytics(user.id),
    campaigns: [...campaigns.values()],
    allocations,
  };
}

export async function getAdvertiserAnalytics(
  user: User,
  workspaceId?: string,
  rawHorizonDays?: number,
) {
  const { computeAdvertiserHorizonRunway } = await import("../lib/pass25");
  const horizonDays: 7 | 30 | 90 = rawHorizonDays === 7 ? 7 : rawHorizonDays === 30 ? 30 : 90;
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const ownerId = ctx.ownerId;
  const horizonCutoff = new Date(Date.now() - horizonDays * 86_400_000);
  const [campaigns, units] = await Promise.all([
    db.campaign.findMany({
      where: { advertiserId: ownerId },
      include: {
        activities: {
          include: {
            creator: { select: { displayName: true, socialLinks: true } },
            user: { select: { country: true } },
            attribution: { select: { socialChannel: true } },
          },
        },
      },
    }),
    db.rewardUnit.findMany({
      where: { userId: ownerId, category: "ADVERTISER" },
      select: { amountMicros: true, state: true },
    }),
  ]);
  const allActivities = campaigns.flatMap((campaign) => campaign.activities);
  const activities = rawHorizonDays
    ? allActivities.filter((item) => (item.validatedAt ?? item.createdAt) >= horizonCutoff)
    : allActivities;
  const valid = activities.filter((item) => item.state === "VALIDATED"),
    reversed = activities.filter((item) => item.state === "REVERSED");
  const netSpendMinor = valid.reduce((sum, item) => sum + item.billableMinor, 0n),
    reversedSpendMinor = reversed.reduce((sum, item) => sum + item.billableMinor, 0n);
  const horizonSpendMinor = allActivities
    .filter(
      (item) => item.state === "VALIDATED" && (item.validatedAt ?? item.createdAt) >= horizonCutoff,
    )
    .reduce((sum, item) => sum + item.billableMinor, 0n);

  const activeCampaignIds = campaigns
    .filter((c) => c.state === "ACTIVE" || c.state === "PAUSED")
    .map((c) => `campaign:${c.id}`);
  const escrowAgg =
    activeCampaignIds.length > 0
      ? await db.ledgerEntry.aggregate({
          where: { accountId: { in: activeCampaignIds } },
          _sum: { amountMinor: true },
        })
      : { _sum: { amountMinor: 0n } };
  const remainingEscrowMinor = escrowAgg._sum.amountMinor ?? 0n;
  const horizonRunway = computeAdvertiserHorizonRunway({
    horizonDays,
    spendMinorInHorizon: horizonSpendMinor,
    remainingEscrowMinor,
  });

  const conversions = valid.filter((item) => item.type === "CONVERSION").length;
  const ecpcMinor = valid.length > 0 ? netSpendMinor / BigInt(valid.length) : 0n;
  const cpaMinor = conversions > 0 ? netSpendMinor / BigInt(conversions) : null;
  const creators = new Map<
    string,
    { creatorId: string; displayName: string; validatedActions: number; spendMinor: bigint }
  >();
  const dailyMap = new Map<
    string,
    { date: string; validatedActions: number; spendMinor: bigint }
  >();
  const countryMap = new Map<
    string,
    { country: string; validatedActions: number; spendMinor: bigint }
  >();
  const platformMap = new Map<
    string,
    { platform: string; validatedActions: number; spendMinor: bigint }
  >();
  const socialChannelMap = new Map<
    string,
    { channel: string; validatedActions: number; spendMinor: bigint }
  >();
  const variantMap = new Map<
    string,
    { variantId: string; validatedActions: number; spendMinor: bigint }
  >();
  for (const activity of valid) {
    if (activity.creatorId && activity.creator) {
      const row = creators.get(activity.creatorId) ?? {
        creatorId: activity.creatorId,
        displayName: activity.creator.displayName,
        validatedActions: 0,
        spendMinor: 0n,
      };
      row.validatedActions++;
      row.spendMinor += activity.billableMinor;
      creators.set(activity.creatorId, row);

      const links = Array.isArray(activity.creator.socialLinks)
        ? (activity.creator.socialLinks as { platform?: string }[])
        : [];
      const primaryPlatform =
        typeof links[0]?.platform === "string" && links[0].platform.trim()
          ? links[0].platform.trim()
          : "Direct";
      const pRow = platformMap.get(primaryPlatform) ?? {
        platform: primaryPlatform,
        validatedActions: 0,
        spendMinor: 0n,
      };
      pRow.validatedActions++;
      pRow.spendMinor += activity.billableMinor;
      platformMap.set(primaryPlatform, pRow);
    }
    const ch = activity.attribution?.socialChannel ?? "DIRECT";
    const scRow = socialChannelMap.get(ch) ?? { channel: ch, validatedActions: 0, spendMinor: 0n };
    scRow.validatedActions++;
    scRow.spendMinor += activity.billableMinor;
    socialChannelMap.set(ch, scRow);

    const dayKey = (activity.validatedAt ?? activity.createdAt).toISOString().slice(0, 10);
    const dRow = dailyMap.get(dayKey) ?? { date: dayKey, validatedActions: 0, spendMinor: 0n };
    dRow.validatedActions++;
    dRow.spendMinor += activity.billableMinor;
    dailyMap.set(dayKey, dRow);

    const country = activity.user?.country ?? "XX";
    const cRow = countryMap.get(country) ?? { country, validatedActions: 0, spendMinor: 0n };
    cRow.validatedActions++;
    cRow.spendMinor += activity.billableMinor;
    countryMap.set(country, cRow);

    if (activity.abVariantId) {
      const vRow = variantMap.get(activity.abVariantId) ?? {
        variantId: activity.abVariantId,
        validatedActions: 0,
        spendMinor: 0n,
      };
      vRow.validatedActions++;
      vRow.spendMinor += activity.billableMinor;
      variantMap.set(activity.abVariantId, vRow);
    }
  }
  return {
    isDemo: user.isDemo || campaigns.some((item) => item.isDemo),
    horizonDays,
    horizonRunway,
    summary: {
      campaigns: campaigns.length,
      validatedActions: valid.length,
      rejectedActions: activities.filter((item) => ["REJECTED", "REVERSED"].includes(item.state))
        .length,
      pendingActivities: activities.filter((item) => item.state === "PENDING_VALIDATION").length,
      conversions,
      grossSpendMinor: netSpendMinor + reversedSpendMinor,
      reversedSpendMinor,
      netSpendMinor,
      ecpcMinor,
      cpaMinor,
      advertiserRuMicros: unitTotal(units),
    },
    daily: [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    byCountry: [...countryMap.values()].sort((a, b) => b.validatedActions - a.validatedActions),
    byPlatform: [...platformMap.values()].sort((a, b) => b.validatedActions - a.validatedActions),
    bySocialChannel: [...socialChannelMap.values()].sort(
      (a, b) => b.validatedActions - a.validatedActions,
    ),
    byVariant: [...variantMap.values()].sort((a, b) => b.validatedActions - a.validatedActions),
    campaigns: campaigns.map((campaign) => {
      const campActs = rawHorizonDays
        ? campaign.activities.filter(
            (item) => (item.validatedAt ?? item.createdAt) >= horizonCutoff,
          )
        : campaign.activities;
      return {
        id: campaign.id,
        name: campaign.name,
        deliveryMode: campaign.deliveryMode,
        validatedActions: campActs.filter((item) => item.state === "VALIDATED").length,
        rejectedActions: campActs.filter((item) => ["REJECTED", "REVERSED"].includes(item.state))
          .length,
        spendMinor: campActs
          .filter((item) => item.state === "VALIDATED")
          .reduce((sum, item) => sum + item.billableMinor, 0n),
        creatorCount: new Set(
          campActs
            .filter((item) => item.state === "VALIDATED" && item.creatorId)
            .map((item) => item.creatorId),
        ).size,
      };
    }),
    pacing: campaigns
      .filter((c) => ["ACTIVE", "PAUSED", "COMPLETED"].includes(c.state) && c.budgetMinor > 0n)
      .map((campaign) => {
        const spentMinor = campaign.activities
          .filter((item) => item.state === "VALIDATED")
          .reduce((sum, item) => sum + item.billableMinor, 0n);
        return computeBudgetPacing({
          campaignId: campaign.id,
          campaignName: campaign.name,
          state: campaign.state,
          budgetMinor: campaign.budgetMinor,
          spentMinor,
          startAt: campaign.startAt,
          endAt: campaign.endAt,
        });
      }),
    creators: [...creators.values()],
  };
}

export async function getGrowthAnalytics(admin: User) {
  requireRole(admin, "ADMIN");
  const [counts, contexts, creatorCounts, shareCounts, joins, publishing, candidates] =
    await Promise.all([
      db.growthEvent.groupBy({ by: ["type"], _count: true }),
      db.growthEvent.count({ where: { type: "ATTRIBUTED_SESSION" } }),
      db.growthEvent.count({ where: { type: "REGISTRATION", creatorId: { not: null } } }),
      db.growthEvent.count({ where: { type: "REGISTRATION", shareLinkId: { not: null } } }),
      db.growthEvent.count({ where: { type: "EVENT_JOIN", attributionId: { not: null } } }),
      db.shareLink.findMany({
        where: { creatorId: { not: null }, contexts: { some: {} } },
        distinct: ["creatorId"],
        select: { creatorId: true },
      }),
      db.user.findMany({
        where: { roles: { has: "CREATOR" }, creatorAttributions: { some: {} } },
        select: { id: true, displayName: true, handle: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
  const count = (type: string) => counts.find((row) => row.type === type)?._count ?? 0;
  const ids = candidates.map((creator) => creator.id);
  const [growthByCreator, actionsByCreator, unitsByCreator] = await Promise.all([
    db.growthEvent.groupBy({
      by: ["creatorId", "type"],
      where: { creatorId: { in: ids }, type: { in: ["PROFILE_VIEW", "REGISTRATION"] } },
      _count: true,
    }),
    db.activity.groupBy({
      by: ["creatorId"],
      where: { creatorId: { in: ids }, state: "VALIDATED" },
      _count: true,
    }),
    db.rewardUnit.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, category: "CREATOR", state: { in: ["VALIDATED", "CONSUMED"] } },
      _sum: { amountMicros: true },
    }),
  ]);
  const topCreators = candidates.map((creator) => ({
    id: creator.id,
    handle: creator.handle,
    displayName: creator.displayName,
    visits:
      growthByCreator.find((row) => row.creatorId === creator.id && row.type === "PROFILE_VIEW")
        ?._count ?? 0,
    registrations:
      growthByCreator.find((row) => row.creatorId === creator.id && row.type === "REGISTRATION")
        ?._count ?? 0,
    validatedActions: actionsByCreator.find((row) => row.creatorId === creator.id)?._count ?? 0,
    creatorRuMicros:
      unitsByCreator.find((row) => row.userId === creator.id)?._sum.amountMicros ?? 0n,
  }));
  return {
    isDemo: (await db.growthEvent.count({ where: { isDemo: true } })) > 0,
    summary: {
      profileViews: count("PROFILE_VIEW"),
      attributedSessions: contexts,
      registrations: count("REGISTRATION"),
      creatorRegistrations: creatorCounts,
      referralRegistrations: await db.referral.count({ where: { attributionId: { not: null } } }),
      eventShares: count("EVENT_SHARE"),
      eventJoins: joins,
      shareRegistrations: shareCounts,
      publishingCreators: publishing.length,
    },
    topCreators: topCreators
      .sort((a, b) => b.validatedActions - a.validatedActions || b.visits - a.visits)
      .slice(0, 20),
  };
}
