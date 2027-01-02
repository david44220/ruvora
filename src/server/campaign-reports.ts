import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { db, jsonValue } from "./db";
import { assert } from "./errors";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { isDevelopment } from "./environment";
import { computeBudgetPacing } from "../lib/pass13";

const createReportSchema = z
  .object({
    campaignId: z.string().trim().min(1).max(128),
    label: z.string().trim().max(100).optional().default(""),
    includeBudget: z.boolean().optional().default(true),
    expiresInDays: z.coerce.number().int().min(0).max(365).optional().default(30),
  })
  .strict();

function reportTokenHash(rawToken: string): string {
  return createHash("sha256").update(`ruvora-campaign-report-v1:${rawToken}`).digest("hex");
}

export interface CampaignShareReportSummary {
  id: string;
  campaignId: string;
  campaignName: string;
  label: string;
  tokenPrefix: string;
  includeBudget: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
}

function classifyReportStatus(
  revokedAt: Date | null,
  expiresAt: Date | null,
  now = new Date(),
): "ACTIVE" | "REVOKED" | "EXPIRED" {
  if (revokedAt) return "REVOKED";
  if (expiresAt && expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

/** Lists client share reports owned by the resolved advertiser workspace. */
export async function listCampaignShareReports(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const rows = await db.campaignShareReport.findMany({
    where: { ownerId: ws.ownerId },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
    include: {
      campaign: { select: { id: true, name: true } },
    },
  });
  const now = new Date();
  const reports: CampaignShareReportSummary[] = rows.map((row) => ({
    id: row.id,
    campaignId: row.campaignId,
    campaignName: row.campaign.name,
    label: row.label,
    tokenPrefix: row.tokenPrefix,
    includeBudget: row.includeBudget,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    viewCount: row.viewCount,
    lastViewedAt: row.lastViewedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    status: classifyReportStatus(row.revokedAt, row.expiresAt, now),
  }));
  return { reports };
}

/**
 * Generates a high-entropy revocable read-only client report token.
 * Stores only SHA-256 digest in DB; raw token is returned once on creation.
 * Strictly 0 EUR / 0 RU.
 */
export async function createCampaignShareReport(user: User, input: unknown, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = createReportSchema.parse(input);

  const campaign = await db.campaign.findUnique({
    where: { id: value.campaignId },
    select: { id: true, advertiserId: true, name: true },
  });
  assert(
    campaign && campaign.advertiserId === ws.ownerId,
    "CAMPAIGN_NOT_FOUND",
    "Campaign not found in your workspace.",
    404,
  );

  const activeCount = await db.campaignShareReport.count({
    where: { ownerId: ws.ownerId, revokedAt: null },
  });
  assert(
    activeCount < 50,
    "REPORT_LIMIT_REACHED",
    "Maximum 50 active client share reports per workspace.",
    409,
  );

  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = reportTokenHash(rawToken);
  const tokenPrefix = rawToken.slice(0, 8);
  const expiresAt =
    value.expiresInDays > 0 ? new Date(Date.now() + value.expiresInDays * 86_400_000) : null;

  const created = await db.campaignShareReport.create({
    data: {
      campaignId: campaign.id,
      ownerId: ws.ownerId,
      createdById: user.id,
      label: value.label || campaign.name,
      tokenHash,
      tokenPrefix,
      includeBudget: value.includeBudget,
      expiresAt,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "CAMPAIGN_SHARE_REPORT_CREATED",
      targetId: created.id,
      details: jsonValue({
        campaignId: campaign.id,
        workspaceOwnerId: ws.ownerId,
        includeBudget: value.includeBudget,
        expiresAt: expiresAt?.toISOString() ?? null,
      }),
    },
  });

  return {
    report: {
      id: created.id,
      campaignId: created.campaignId,
      campaignName: campaign.name,
      label: created.label,
      tokenPrefix: created.tokenPrefix,
      includeBudget: created.includeBudget,
      expiresAt: created.expiresAt?.toISOString() ?? null,
      revokedAt: null,
      viewCount: 0,
      lastViewedAt: null,
      createdAt: created.createdAt.toISOString(),
      status: "ACTIVE" as const,
    },
    token: rawToken,
    shareUrl: `/reports/${rawToken}`,
  };
}

/** Revokes a client campaign share report immediately (idempotent). */
export async function revokeCampaignShareReport(
  user: User,
  reportId: string,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const existing = await db.campaignShareReport.findUnique({ where: { id: reportId } });
  assert(
    existing && existing.ownerId === ws.ownerId,
    "REPORT_NOT_FOUND",
    "Client share report not found.",
    404,
  );
  const revokedAt = existing.revokedAt ?? new Date();
  if (!existing.revokedAt) {
    await db.campaignShareReport.update({
      where: { id: reportId },
      data: { revokedAt },
    });
    await db.auditLog.create({
      data: {
        actorId: user.id,
        action: "CAMPAIGN_SHARE_REPORT_REVOKED",
        targetId: reportId,
        details: jsonValue({ campaignId: existing.campaignId, workspaceOwnerId: ws.ownerId }),
      },
    });
  }
  return { revoked: true, id: reportId, revokedAt: revokedAt.toISOString() };
}

export interface PublicCampaignReportData {
  label: string;
  createdAt: string;
  expiresAt: string | null;
  includeBudget: boolean;
  campaign: {
    name: string;
    description: string;
    objective: string;
    deliveryMode: string;
    state: string;
    startAt: string;
    endAt: string;
    advertiserName: string;
    isDemo: boolean;
  };
  kpis: {
    validatedActions: number;
    pendingActions: number;
    rejectedActions: number;
    conversions: number;
    activeCreators: number;
  };
  daily: { date: string; validated: number }[];
  topCreators: { displayName: string; handle: string | null; validatedActions: number }[];
  budget: {
    budgetMinor: string;
    spentMinor: string;
    remainingMinor: string;
    utilizationPct: number;
    dailyBurnMinor: string;
    status: string;
  } | null;
  whiteLabel?: {
    brandLabel: string;
    brandAccentHex: string;
    theme?: string;
    hideRuvoraFooter?: boolean;
  } | null;
  verifiedBrand?: boolean;
}

/**
 * Resolves a public read-only client campaign share report by raw token.
 * Strictly zero private PII and zero internal ledger identifiers exposed.
 */
export async function getPublicCampaignShareReport(
  rawToken: string,
): Promise<PublicCampaignReportData> {
  const trimmed = rawToken.trim();
  assert(
    /^[A-Za-z0-9_-]{16,128}$/.test(trimmed),
    "REPORT_NOT_FOUND",
    "This client campaign report is unavailable.",
    404,
  );
  const tokenHash = reportTokenHash(trimmed);
  const report = await db.campaignShareReport.findUnique({
    where: { tokenHash },
    include: {
      campaign: {
        select: {
          id: true,
          name: true,
          description: true,
          objective: true,
          deliveryMode: true,
          state: true,
          budgetMinor: true,
          startAt: true,
          endAt: true,
          isDemo: true,
          advertiser: {
            select: {
              displayName: true,
              suspended: true,
              workspaceSubscription: {
                select: {
                  planCode: true,
                  status: true,
                  brandLabel: true,
                  brandAccentHex: true,
                  whiteLabelTheme: true,
                  hideRuvoraFooter: true,
                },
              },
              workspaceVerifiedBadge: {
                select: {
                  status: true,
                  expiresAt: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  assert(
    report &&
      !report.revokedAt &&
      (!report.expiresAt || report.expiresAt > now) &&
      !report.campaign.advertiser.suspended &&
      (isDevelopment() || !report.campaign.isDemo),
    "REPORT_NOT_FOUND",
    "This client campaign report is unavailable, expired, or has been revoked.",
    404,
  );

  // Best-effort view telemetry increment
  await db.campaignShareReport
    .update({
      where: { id: report.id },
      data: { viewCount: { increment: 1 }, lastViewedAt: now },
    })
    .catch(() => {});

  const [activities, escrowSum] = await Promise.all([
    db.activity.findMany({
      where: { campaignId: report.campaign.id },
      select: {
        state: true,
        type: true,
        billableMinor: true,
        createdAt: true,
        creatorId: true,
        creator: { select: { displayName: true, handle: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    report.includeBudget
      ? db.ledgerEntry.aggregate({
          where: { accountId: `campaign:${report.campaign.id}` },
          _sum: { amountMinor: true },
        })
      : Promise.resolve(null),
  ]);

  let validatedActions = 0;
  let pendingActions = 0;
  let rejectedActions = 0;
  let conversions = 0;
  let spentFromActivitiesMinor = 0n;
  const creatorCounts = new Map<
    string,
    { displayName: string; handle: string | null; validatedActions: number }
  >();

  // Build 14-day UTC series
  const dailyMap = new Map<string, number>();
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }

  for (const act of activities) {
    if (act.state === "VALIDATED") {
      validatedActions += 1;
      if (act.type === "CONVERSION") conversions += 1;
      spentFromActivitiesMinor += act.billableMinor;
      const dayKey = act.createdAt.toISOString().slice(0, 10);
      if (dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, (dailyMap.get(dayKey) ?? 0) + 1);
      }
      if (act.creatorId && act.creator) {
        const cur = creatorCounts.get(act.creatorId) ?? {
          displayName: act.creator.displayName,
          handle: act.creator.handle,
          validatedActions: 0,
        };
        cur.validatedActions += 1;
        creatorCounts.set(act.creatorId, cur);
      }
    } else if (act.state === "PENDING_VALIDATION") {
      pendingActions += 1;
    } else if (act.state === "REJECTED") {
      rejectedActions += 1;
    }
  }

  const daily = [...dailyMap.entries()].map(([date, validated]) => ({ date, validated }));
  const topCreators = [...creatorCounts.values()]
    .sort((a, b) => b.validatedActions - a.validatedActions)
    .slice(0, 8);

  let budget: PublicCampaignReportData["budget"] = null;
  if (report.includeBudget) {
    const remaining = escrowSum?._sum.amountMinor ?? 0n;
    const spent =
      report.campaign.budgetMinor > remaining
        ? report.campaign.budgetMinor - remaining
        : spentFromActivitiesMinor;
    const pacing = computeBudgetPacing({
      campaignId: report.campaign.id,
      campaignName: report.campaign.name,
      state: report.campaign.state,
      budgetMinor: report.campaign.budgetMinor,
      spentMinor: spent,
      startAt: report.campaign.startAt,
      endAt: report.campaign.endAt,
      now,
    });
    budget = {
      budgetMinor: pacing.budgetMinor.toString(),
      spentMinor: pacing.spentMinor.toString(),
      remainingMinor: pacing.remainingBudgetMinor.toString(),
      utilizationPct: pacing.utilizationPct,
      dailyBurnMinor: pacing.dailyBurnMinor.toString(),
      status: pacing.status,
    };
  }

  const sub = report.campaign.advertiser.workspaceSubscription;
  const whiteLabel =
    sub && sub.status === "ACTIVE" && sub.planCode === "AGENCY"
      ? {
          brandLabel: sub.brandLabel.trim(),
          brandAccentHex: sub.brandAccentHex.trim(),
          theme: sub.whiteLabelTheme || "obsidian_gold",
          hideRuvoraFooter: Boolean(sub.hideRuvoraFooter),
        }
      : null;
  const kyb = report.campaign.advertiser.workspaceVerifiedBadge;
  const verifiedBrand = Boolean(
    kyb && kyb.status === "APPROVED" && kyb.expiresAt && kyb.expiresAt > now,
  );

  return {
    label: report.label || report.campaign.name,
    createdAt: report.createdAt.toISOString(),
    expiresAt: report.expiresAt?.toISOString() ?? null,
    includeBudget: report.includeBudget,
    campaign: {
      name: report.campaign.name,
      description: report.campaign.description,
      objective: report.campaign.objective,
      deliveryMode: report.campaign.deliveryMode,
      state: report.campaign.state,
      startAt: report.campaign.startAt.toISOString(),
      endAt: report.campaign.endAt.toISOString(),
      advertiserName: report.campaign.advertiser.displayName,
      isDemo: report.campaign.isDemo,
    },
    kpis: {
      validatedActions,
      pendingActions,
      rejectedActions,
      conversions,
      activeCreators: creatorCounts.size,
    },
    daily,
    topCreators,
    budget,
    whiteLabel,
    verifiedBrand,
  };
}
