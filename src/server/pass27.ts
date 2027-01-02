import { createHash, createHmac } from "node:crypto";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { notifyUser } from "./notifications";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { queueSecurityMail } from "./security/email";
import { signCanonicalPayload } from "./security/ed25519";
import { stampForensicWatermark } from "./security/pass23-primitives";
import { assertNotTravelLocked } from "./security/pass25-primitives";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { canonicalizeJson } from "../lib/pass18";
import {
  createCampaignTeamNoteSchema,
  createUserAlertRuleSchema,
  doesAlertRuleTrigger,
  MAX_CAMPAIGN_TEAM_NOTES,
  MAX_USER_ALERT_RULES,
  updateCampaignTeamNoteSchema,
  updateUserAlertRuleSchema,
  WEEKLY_BRIEF_SCHEMA,
  type CampaignTeamNoteView,
  type UserAlertChannel,
  type UserAlertMetric,
  type UserAlertRuleView,
  type WeeklyBriefPayload,
} from "../lib/pass27";

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function pseudonym(prefix: string, id: string): string {
  const key = process.env.SECURITY_ENCRYPTION_KEY ?? "ruvora-dev-pass27-hmac";
  const digest = createHmac("sha256", key).update(`${prefix}:${id}`).digest("hex").slice(0, 12);
  return `${prefix}_${digest}`;
}

function formatEurMinor(minor: bigint): string {
  const sign = minor < 0n ? "-" : "";
  const abs = minor < 0n ? -minor : minor;
  const euros = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, "0");
  return `${sign}${euros.toString()}.${cents} EUR`;
}

function formatRuMicros(micros: bigint): string {
  const whole = micros / 1_000_000n;
  const dec = ((micros < 0n ? -micros : micros) % 1_000_000n)
    .toString()
    .padStart(6, "0")
    .slice(0, 2);
  return `${whole.toString()}.${dec} RU`;
}

// ============================================================================
// #6 Custom Threshold Alert Rules (UserAlertRule — Anti-IDOR + Travel Lock)
// ============================================================================

function toAlertRuleView(row: {
  id: string;
  name: string;
  metric: string;
  thresholdValue: number;
  channel: string;
  enabled: boolean;
  triggerCount?: number;
  lastTriggeredAt: Date | null;
  createdAt: Date;
}): UserAlertRuleView {
  return {
    id: row.id,
    name: row.name,
    metric: row.metric as UserAlertMetric,
    thresholdValue: row.thresholdValue,
    channel: row.channel as UserAlertChannel,
    enabled: row.enabled,
    triggerCount: row.triggerCount ?? 0,
    lastTriggeredAt: row.lastTriggeredAt ? row.lastTriggeredAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listUserAlertRules(user: User): Promise<{ items: UserAlertRuleView[] }> {
  const rows = await db.userAlertRule.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
  });
  return { items: rows.map(toAlertRuleView) };
}

export async function createUserAlertRule(user: User, input: unknown): Promise<UserAlertRuleView> {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
      workspaceSubscription: { select: { planCode: true, status: true } },
      creatorSubscription: { select: { planCode: true, status: true, currentPeriodEnd: true } },
    },
  });
  await assertNotTravelLocked(freshUser, "ALERT_RULE_CREATE");
  const parsed = createUserAlertRuleSchema.parse(input);
  const subPlan =
    freshUser.workspaceSubscription?.status === "ACTIVE"
      ? freshUser.workspaceSubscription.planCode
      : "FREE";
  const isCreatorPro = Boolean(
    freshUser.creatorSubscription &&
    freshUser.creatorSubscription.planCode === "CREATOR_PRO" &&
    freshUser.creatorSubscription.status === "ACTIVE" &&
    freshUser.creatorSubscription.currentPeriodEnd > new Date(),
  );
  const workspaceRulesCap =
    subPlan === "AGENCY" ? 100 : subPlan === "PRO" ? 30 : MAX_USER_ALERT_RULES;
  const maxRules = Math.max(workspaceRulesCap, isCreatorPro ? 30 : MAX_USER_ALERT_RULES);

  const created = await atomic(async (tx) => {
    const count = await tx.userAlertRule.count({ where: { userId: user.id } });
    assert(
      count < maxRules,
      "ALERT_RULE_LIMIT_REACHED",
      `Maximum of ${maxRules} alert rules reached.`,
      400,
    );
    const rule = await tx.userAlertRule.create({
      data: {
        userId: user.id,
        name: parsed.name,
        metric: parsed.metric,
        thresholdValue: parsed.thresholdValue,
        channel: parsed.channel,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "USER_ALERT_RULE_CREATED",
        targetId: rule.id,
        details: jsonValue({
          metric: rule.metric,
          thresholdValue: rule.thresholdValue,
          channel: rule.channel,
        }),
      },
    });
    return rule;
  });

  return toAlertRuleView(created);
}

export async function updateUserAlertRule(
  user: User,
  ruleId: string,
  input: unknown,
): Promise<UserAlertRuleView> {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshUser, "ALERT_RULE_UPDATE");
  const parsed = updateUserAlertRuleSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.userAlertRule.findFirst({
      where: { id: ruleId, userId: user.id },
    });
    assert(existing, "NOT_FOUND", "Alert rule not found.", 404);
    const row = await tx.userAlertRule.update({
      where: { id: existing.id },
      data: {
        ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.thresholdValue !== undefined ? { thresholdValue: parsed.thresholdValue } : {}),
        ...(parsed.channel !== undefined ? { channel: parsed.channel } : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "USER_ALERT_RULE_UPDATED",
        targetId: row.id,
        details: jsonValue({ enabled: row.enabled, thresholdValue: row.thresholdValue }),
      },
    });
    return row;
  });

  return toAlertRuleView(updated);
}

export async function deleteUserAlertRule(user: User, ruleId: string) {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshUser, "ALERT_RULE_DELETE");

  await atomic(async (tx) => {
    const existing = await tx.userAlertRule.findFirst({
      where: { id: ruleId, userId: user.id },
    });
    assert(existing, "NOT_FOUND", "Alert rule not found.", 404);
    await tx.userAlertRule.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "USER_ALERT_RULE_DELETED",
        targetId: existing.id,
        details: jsonValue({ metric: existing.metric }),
      },
    });
  });

  return { deleted: true };
}

/**
 * Worker batch evaluator for UserAlertRule (0 EUR / 0 RU, 24h anti-spam cooldown).
 */
export async function evaluateUserAlertRulesBatch(now: Date = new Date()): Promise<{
  evaluated: number;
  triggered: number;
}> {
  const rules = await db.userAlertRule.findMany({
    where: { enabled: true },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          locale: true,
          suspended: true,
          antiPhishingCiphertext: true,
        },
      },
    },
    take: 200,
    orderBy: { createdAt: "asc" },
  });

  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  let evaluated = 0;
  let triggered = 0;

  for (const rule of rules) {
    if (rule.user.suspended) continue;
    evaluated += 1;

    let currentValue: number | null = null;
    const metric = rule.metric as UserAlertMetric;

    if (metric === "CAMPAIGN_BUDGET_LOW") {
      const campaigns = await db.campaign.findMany({
        where: { advertiserId: rule.userId, state: "ACTIVE" },
        select: { id: true, budgetMinor: true },
      });
      if (campaigns.length > 0) {
        const spentGroups = await db.activity.groupBy({
          by: ["campaignId"],
          where: {
            campaignId: { in: campaigns.map((c) => c.id) },
            state: "VALIDATED",
          },
          _sum: { billableMinor: true },
        });
        const spentMap = new Map(
          spentGroups.map((g) => [g.campaignId, g._sum.billableMinor ?? 0n]),
        );
        let minPct = 100;
        for (const c of campaigns) {
          if (c.budgetMinor <= 0n) continue;
          const spent = spentMap.get(c.id) ?? 0n;
          const remaining = c.budgetMinor > spent ? c.budgetMinor - spent : 0n;
          const pct = Number((remaining * 100n) / c.budgetMinor);
          if (pct < minPct) minPct = pct;
        }
        currentValue = minPct;
      }
    } else if (metric === "CLICKS_7D_THRESHOLD") {
      const links = await db.shareLink.findMany({
        where: { ownerId: rule.userId },
        select: { id: true },
      });
      const clicks =
        links.length > 0
          ? await db.attributionContext.count({
              where: {
                shareLinkId: { in: links.map((l) => l.id) },
                firstTouchAt: { gte: since7d },
              },
            })
          : 0;
      currentValue = clicks;
    } else if (metric === "CONVERSIONS_7D_THRESHOLD") {
      const conversions = await db.activity.count({
        where: {
          OR: [{ userId: rule.userId }, { creatorId: rule.userId }],
          state: "VALIDATED",
          createdAt: { gte: since7d },
        },
      });
      currentValue = conversions;
    } else if (metric === "EVENT_ENDING_SOON") {
      const activeEvents = await db.event.findMany({
        where: {
          state: "ACTIVE",
          endAt: { gt: now },
          OR: [{ sponsorId: rule.userId }, { points: { some: { userId: rule.userId } } }],
        },
        select: { endAt: true },
      });
      if (activeEvents.length > 0) {
        const minHours = Math.min(
          ...activeEvents.map((e) => Math.ceil((e.endAt.getTime() - now.getTime()) / 3_600_000)),
        );
        currentValue = minHours;
      }
    }

    if (
      doesAlertRuleTrigger({
        metric,
        thresholdValue: rule.thresholdValue,
        currentValue,
        lastTriggeredAt: rule.lastTriggeredAt,
        now,
      })
    ) {
      await atomic(async (tx) => {
        await tx.userAlertRule.update({
          where: { id: rule.id },
          data: {
            lastTriggeredAt: now,
            triggerCount: { increment: 1 },
          },
        });
        await notifyUser(tx, {
          userId: rule.userId,
          kind: "USER_ALERT_RULE_TRIGGERED",
          titleKey: "p27NotifAlertRuleTriggered",
          bodyParams: {
            ruleName: rule.name,
            metric: rule.metric,
            currentValue: String(currentValue ?? 0),
            thresholdValue: String(rule.thresholdValue),
          },
          href: "/app/settings#alert-rules-card",
        });
        if (rule.channel === "EMAIL_AND_IN_APP") {
          await queueSecurityMail(tx, rule.user, "USER_ALERT_RULE_TRIGGERED", {
            ruleName: rule.name,
            metric: rule.metric,
            currentValue: String(currentValue ?? 0),
            thresholdValue: String(rule.thresholdValue),
          });
        }
      });
      triggered += 1;
    }
  }

  return { evaluated, triggered };
}

// ============================================================================
// #7 Agency Campaign Team Notes (Fail-Closed Workspace RBAC + Anti-IDOR)
// ============================================================================

async function resolveCampaignForTeamNotes(
  user: User,
  campaignId: string,
  permission: "VIEW" | "MANAGE_CAMPAIGNS",
) {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, advertiserId: true, name: true },
  });
  assert(campaign, "NOT_FOUND", "Campaign not found.", 404);
  const ws = await resolveAdvertiserWorkspace(user, campaign.advertiserId, permission);
  return { campaign, ws };
}

function toTeamNoteView(row: {
  id: string;
  campaignId: string;
  authorId: string;
  content: string;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  author: { displayName: string; handle: string | null };
}): CampaignTeamNoteView {
  return {
    id: row.id,
    campaignId: row.campaignId,
    authorId: row.authorId,
    authorDisplayName: row.author.displayName,
    authorHandle: row.author.handle,
    content: row.content,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCampaignTeamNotes(
  user: User,
  campaignId: string,
): Promise<{ items: CampaignTeamNoteView[]; canWrite: boolean; workspaceRole: string }> {
  const { campaign, ws } = await resolveCampaignForTeamNotes(user, campaignId, "VIEW");
  const rows = await db.campaignTeamNote.findMany({
    where: { campaignId: campaign.id },
    include: { author: { select: { displayName: true, handle: true } } },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: MAX_CAMPAIGN_TEAM_NOTES,
  });
  const canWrite = ws.role === "OWNER" || ws.role === "CAMPAIGN_MANAGER" || ws.role === "ADMIN";
  return {
    items: rows.map(toTeamNoteView),
    canWrite,
    workspaceRole: ws.role,
  };
}

export async function createCampaignTeamNote(
  user: User,
  campaignId: string,
  input: unknown,
): Promise<CampaignTeamNoteView> {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshUser, "CAMPAIGN_TEAM_NOTE_CREATE");
  const { campaign, ws } = await resolveCampaignForTeamNotes(user, campaignId, "MANAGE_CAMPAIGNS");
  const parsed = createCampaignTeamNoteSchema.parse(input);

  const created = await atomic(async (tx) => {
    const count = await tx.campaignTeamNote.count({ where: { campaignId: campaign.id } });
    assert(
      count < MAX_CAMPAIGN_TEAM_NOTES,
      "TEAM_NOTE_LIMIT_REACHED",
      `Maximum of ${MAX_CAMPAIGN_TEAM_NOTES} team notes per campaign reached.`,
      400,
    );
    if (parsed.pinned) {
      await tx.campaignTeamNote.updateMany({
        where: { campaignId: campaign.id, pinned: true },
        data: { pinned: false },
      });
    }
    const row = await tx.campaignTeamNote.create({
      data: {
        campaignId: campaign.id,
        authorId: user.id,
        content: parsed.content,
        pinned: parsed.pinned,
      },
      include: { author: { select: { displayName: true, handle: true } } },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CAMPAIGN_TEAM_NOTE_CREATED",
        targetId: campaign.id,
        details: jsonValue({
          noteId: row.id,
          campaignId: campaign.id,
          workspaceOwnerId: ws.ownerId,
          pinned: row.pinned,
        }),
      },
    });
    return row;
  });

  return toTeamNoteView(created);
}

export async function updateCampaignTeamNote(
  user: User,
  campaignId: string,
  noteId: string,
  input: unknown,
): Promise<CampaignTeamNoteView> {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshUser, "CAMPAIGN_TEAM_NOTE_UPDATE");
  const { campaign, ws } = await resolveCampaignForTeamNotes(user, campaignId, "MANAGE_CAMPAIGNS");
  const parsed = updateCampaignTeamNoteSchema.parse(input);

  const updated = await atomic(async (tx) => {
    const existing = await tx.campaignTeamNote.findFirst({
      where: { id: noteId, campaignId: campaign.id },
    });
    assert(existing, "NOT_FOUND", "Campaign team note not found.", 404);
    if (parsed.pinned === true) {
      await tx.campaignTeamNote.updateMany({
        where: { campaignId: campaign.id, pinned: true, id: { not: existing.id } },
        data: { pinned: false },
      });
    }
    const row = await tx.campaignTeamNote.update({
      where: { id: existing.id },
      data: {
        ...(parsed.content !== undefined ? { content: parsed.content } : {}),
        ...(parsed.pinned !== undefined ? { pinned: parsed.pinned } : {}),
      },
      include: { author: { select: { displayName: true, handle: true } } },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CAMPAIGN_TEAM_NOTE_PINNED",
        targetId: campaign.id,
        details: jsonValue({
          noteId: row.id,
          campaignId: campaign.id,
          workspaceOwnerId: ws.ownerId,
          pinned: row.pinned,
        }),
      },
    });
    return row;
  });

  return toTeamNoteView(updated);
}

export async function deleteCampaignTeamNote(user: User, campaignId: string, noteId: string) {
  const freshUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      travelLockUntil: true,
      travelLockReason: true,
      travelLockLiftAt: true,
    },
  });
  await assertNotTravelLocked(freshUser, "CAMPAIGN_TEAM_NOTE_DELETE");
  const { campaign, ws } = await resolveCampaignForTeamNotes(user, campaignId, "MANAGE_CAMPAIGNS");

  await atomic(async (tx) => {
    const existing = await tx.campaignTeamNote.findFirst({
      where: { id: noteId, campaignId: campaign.id },
    });
    assert(existing, "NOT_FOUND", "Campaign team note not found.", 404);
    await tx.campaignTeamNote.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "CAMPAIGN_TEAM_NOTE_DELETED",
        targetId: campaign.id,
        details: jsonValue({
          noteId: existing.id,
          campaignId: campaign.id,
          workspaceOwnerId: ws.ownerId,
        }),
      },
    });
  });

  return { deleted: true };
}

// ============================================================================
// #8 Signed Weekly Executive Brief (19th Verifiable Schema + Archival %PDF-1.4)
// ============================================================================

async function buildWeeklyBriefData(user: User): Promise<WeeklyBriefPayload> {
  const now = new Date();
  const periodStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    freshUser,
    allEntries,
    recentEntries,
    allRu,
    recentRu,
    allXp,
    recentXp,
    allQuestXp,
    recentQuestXp,
    recentEventPts,
    passkeysCount,
    recoveryCodesCount,
    activeSessionsCount,
    anomalies7d,
    topLinks,
    topCampaigns,
  ] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        roles: true,
        emailVerifiedAt: true,
        mfaEnabledAt: true,
        travelLockUntil: true,
      },
    }),
    db.ledgerEntry.aggregate({
      where: { accountId: `user:${user.id}` },
      _sum: { amountMinor: true },
    }),
    db.ledgerEntry.aggregate({
      where: {
        accountId: `user:${user.id}`,
        transaction: { createdAt: { gte: periodStart } },
      },
      _sum: { amountMinor: true },
    }),
    db.rewardUnit.aggregate({
      where: { userId: user.id, state: "VALIDATED" },
      _sum: { amountMicros: true },
    }),
    db.rewardUnit.aggregate({
      where: { userId: user.id, state: "VALIDATED", createdAt: { gte: periodStart } },
      _sum: { amountMicros: true },
    }),
    db.xpEntry.aggregate({
      where: { userId: user.id },
      _sum: { amount: true },
    }),
    db.xpEntry.aggregate({
      where: { userId: user.id, createdAt: { gte: periodStart } },
      _sum: { amount: true },
    }),
    db.questClaim.aggregate({
      where: { userId: user.id },
      _sum: { xpAwarded: true },
    }),
    db.questClaim.aggregate({
      where: { userId: user.id, claimedAt: { gte: periodStart } },
      _sum: { xpAwarded: true },
    }),
    db.eventPoint.aggregate({
      where: { userId: user.id, createdAt: { gte: periodStart } },
      _sum: { amount: true },
    }),
    db.passkeyCredential.count({ where: { userId: user.id } }),
    db.mfaRecoveryCode.count({ where: { userId: user.id, consumedAt: null } }),
    db.session.count({ where: { userId: user.id, expiresAt: { gt: now } } }),
    db.riskEvent.count({
      where: { userId: user.id, createdAt: { gte: periodStart } },
    }),
    db.shareLink.findMany({
      where: { ownerId: user.id, active: true },
      select: { slug: true, _count: { select: { contexts: true } } },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    db.campaign.findMany({
      where: { advertiserId: user.id, state: "ACTIVE" },
      select: { name: true, budgetMinor: true },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
  ]);

  let securityScore = 0;
  if (freshUser.emailVerifiedAt) securityScore += 25;
  if (freshUser.mfaEnabledAt) securityScore += 35;
  if (passkeysCount > 0) securityScore += 25;
  if (recoveryCodesCount >= 3) securityScore += 10;
  if (activeSessionsCount <= 3) securityScore += 5;

  const topHighlights: { label: string; metric: string; value: string }[] = [];
  for (const l of topLinks) {
    topHighlights.push({
      label: `/go/${l.slug}`,
      metric: "TRACKED_CLICKS",
      value: String(l._count.contexts),
    });
  }
  for (const c of topCampaigns) {
    topHighlights.push({
      label: c.name.slice(0, 48),
      metric: "ACTIVE_CAMPAIGN_BUDGET",
      value: formatEurMinor(c.budgetMinor),
    });
  }

  const nextActions: string[] = [];
  if (!freshUser.mfaEnabledAt) nextActions.push("ENABLE_TOTP_MFA");
  if (passkeysCount === 0) nextActions.push("REGISTER_WEBAUTHN_PASSKEY");
  if (anomalies7d > 0) nextActions.push("REVIEW_SECURITY_ACTIVITY_LOG");
  if (nextActions.length < 3) nextActions.push("EXPORT_PERIOD_AUDIT_PACK");
  if (nextActions.length < 3) nextActions.push("CONFIGURE_THRESHOLD_ALERT_RULES");

  const balanceMinor = allEntries._sum.amountMinor ?? 0n;
  const deltaMinor = recentEntries._sum.amountMinor ?? 0n;
  const ruTotal = allRu._sum.amountMicros ?? 0n;
  const ruDelta = recentRu._sum.amountMicros ?? 0n;
  const xpTotal = (allXp._sum.amount ?? 0) + (allQuestXp._sum.xpAwarded ?? 0);
  const xpDelta = (recentXp._sum.amount ?? 0) + (recentQuestXp._sum.xpAwarded ?? 0);
  const epDelta = recentEventPts._sum.amount ?? 0;

  return {
    schema: WEEKLY_BRIEF_SCHEMA,
    generatedAt: now.toISOString(),
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    periodStart: periodStart.toISOString(),
    periodEnd: now.toISOString(),
    accountRef: pseudonym("usr", user.id),
    roles: [...freshUser.roles],
    systems: {
      moneyEurDeltaMinor: deltaMinor.toString(),
      moneyEurBalanceMinor: balanceMinor.toString(),
      rewardUnitsDeltaMicros: ruDelta.toString(),
      rewardUnitsTotalMicros: ruTotal.toString(),
      xpDelta,
      xpTotal,
      eventPointsDelta: epDelta,
    },
    topHighlights: topHighlights.slice(0, 5),
    securityPosture: {
      score: securityScore,
      mfaEnabled: Boolean(freshUser.mfaEnabledAt),
      passkeysCount,
      anomalies7d,
      travelLockActive: Boolean(freshUser.travelLockUntil && freshUser.travelLockUntil > now),
    },
    nextActions: nextActions.slice(0, 3),
    disclaimer:
      "Money (EUR), Reward Units (non-monetary micros), XP, and Event Points are permanently separate systems. Zero guaranteed cash value for RU/XP/Event Points.",
  };
}

export async function exportWeeklyBriefJson(user: User) {
  const payload = await buildWeeklyBriefData(user);
  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope = {
    schema: WEEKLY_BRIEF_SCHEMA,
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/verify-receipt",
  };
  const body = JSON.stringify(envelope, null, 2);

  const wm = await stampForensicWatermark(
    user.id,
    "WEEKLY_EXECUTIVE_BRIEF_JSON",
    canonicalPayloadSha256,
    {
      periodEnd: payload.periodEnd.slice(0, 10),
    },
  );

  return {
    envelope,
    body,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
  };
}

export async function exportWeeklyBriefPdf(user: User) {
  const data = await buildWeeklyBriefData(user);
  const lines: PdfLine[] = [
    {
      text: `WEEKLY EXECUTIVE BRIEF (${data.periodStart.slice(0, 10)} to ${data.periodEnd.slice(0, 10)})`,
      size: 13,
      bold: true,
    },
    {
      text: `Environment: ${data.environment} | Account Ref: ${data.accountRef} | Roles: ${data.roles.join(", ")}`,
      size: 9,
      gapBefore: 4,
    },
    { text: "1. FOUR SEPARATE SYSTEMS (7-DAY DELTA & TOTAL)", size: 11, bold: true, gapBefore: 14 },
    {
      text: `Money (EUR Ledger): 7d Delta ${formatEurMinor(BigInt(data.systems.moneyEurDeltaMinor))} | Total Balance ${formatEurMinor(BigInt(data.systems.moneyEurBalanceMinor))}`,
      size: 10,
    },
    {
      text: `Reward Units (Non-Monetary): 7d Delta ${formatRuMicros(BigInt(data.systems.rewardUnitsDeltaMicros))} | Total ${formatRuMicros(BigInt(data.systems.rewardUnitsTotalMicros))}`,
      size: 10,
    },
    {
      text: `Account XP: 7d Delta +${data.systems.xpDelta} XP | Total ${data.systems.xpTotal} XP`,
      size: 10,
    },
    {
      text: `Event Points (Event-Scoped): 7d Delta +${data.systems.eventPointsDelta} pts`,
      size: 10,
    },
    { text: "2. SECURITY POSTURE SNAPSHOT", size: 11, bold: true, gapBefore: 14 },
    {
      text: `Protection Score: ${data.securityPosture.score}/100 | MFA: ${data.securityPosture.mfaEnabled ? "ON" : "OFF"} | Passkeys: ${data.securityPosture.passkeysCount} | Risk Events (7d): ${data.securityPosture.anomalies7d}`,
      size: 10,
    },
    {
      text: `Travel Vault Lock: ${data.securityPosture.travelLockActive ? "ACTIVE (Read-Only)" : "Inactive"}`,
      size: 10,
    },
    { text: "3. TOP HIGHLIGHTS & RECOMMENDED ACTIONS", size: 11, bold: true, gapBefore: 14 },
    ...(data.topHighlights.length > 0
      ? data.topHighlights.map((h) => ({
          text: `- ${h.label}: ${h.value} (${h.metric})`,
          size: 9,
        }))
      : [{ text: "- No active tracked links or campaigns in this 7-day window.", size: 9 }]),
    {
      text: `Next Actions: ${data.nextActions.join(" | ")}`,
      size: 9,
      bold: true,
      gapBefore: 8,
    },
    {
      text: data.disclaimer,
      size: 8,
      gapBefore: 14,
    },
  ];

  const pdfBuffer = buildPdfDocument("RUVORA WEEKLY EXECUTIVE BRIEF (1-PAGE ARCHIVAL)", lines);
  const sha = sha256Hex(pdfBuffer);
  const wm = await stampForensicWatermark(user.id, "WEEKLY_EXECUTIVE_BRIEF_PDF", sha, {
    periodEnd: data.periodEnd.slice(0, 10),
  });

  return {
    buffer: pdfBuffer,
    sha256: sha,
    watermarkCode: wm.code,
    filename: `ruvora-weekly-brief-${data.periodEnd.slice(0, 10)}.pdf`,
  };
}
