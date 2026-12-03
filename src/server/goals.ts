import type { User } from "@prisma/client";
import { z } from "zod";
import type { CreatorGoalProgress } from "../lib/types";
import { atomic, db } from "./db";
import { assert } from "./errors";

export const GOAL_MILESTONE_XP = 60;

const upsertGoalSchema = z
  .object({
    clicksTarget: z.coerce.number().int().min(10).max(1_000_000),
    postsTarget: z.coerce.number().int().min(1).max(365),
    subscribersTarget: z.coerce.number().int().min(1).max(100_000),
  })
  .strict();

export function currentGoalMonth(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function monthStartUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

/**
 * Computes transparent monthly creator goals progress (clicks, planned posts, confirmed subscribers).
 * Strictly non-monetary (0 EUR / 0 RU); milestone awards XP only.
 */
export async function getCreatorGoalProgress(
  userId: string,
  now = new Date(),
): Promise<CreatorGoalProgress> {
  const periodMonth = currentGoalMonth(now);
  const since = monthStartUtc(now);

  const [goal, clicksActual, postsActual, subscribersActual] = await Promise.all([
    db.creatorGoal.findUnique({
      where: { userId_periodMonth: { userId, periodMonth } },
    }),
    db.growthEvent.count({
      where: {
        creatorId: userId,
        type: { in: ["PROFILE_VIEW", "EVENT_SHARE"] },
        occurredAt: { gte: since },
      },
    }),
    db.creatorPostPlan.count({
      where: {
        userId,
        createdAt: { gte: since },
      },
    }),
    db.audienceSubscriber.count({
      where: {
        creatorId: userId,
        status: "CONFIRMED",
        confirmedAt: { gte: since },
      },
    }),
  ]);

  const clicksTarget = goal?.clicksTarget ?? 250;
  const postsTarget = goal?.postsTarget ?? 12;
  const subscribersTarget = goal?.subscribersTarget ?? 20;

  let completedTargets = 0;
  if (clicksActual >= clicksTarget) completedTargets += 1;
  if (postsActual >= postsTarget) completedTargets += 1;
  if (subscribersActual >= subscribersTarget) completedTargets += 1;

  const xpMilestoneClaimedAt = goal?.xpMilestoneClaimedAt?.toISOString() ?? null;

  return {
    periodMonth,
    clicksTarget,
    clicksActual,
    postsTarget,
    postsActual,
    subscribersTarget,
    subscribersActual,
    completedTargets,
    xpMilestoneClaimedAt,
    canClaimMilestone: completedTargets >= 1 && !xpMilestoneClaimedAt,
  };
}

/** Creates or updates the authenticated creator's monthly non-monetary targets (0 EUR / 0 RU). */
export async function upsertCreatorGoal(user: User, input: unknown) {
  const value = upsertGoalSchema.parse(input);
  const periodMonth = currentGoalMonth();

  await db.creatorGoal.upsert({
    where: { userId_periodMonth: { userId: user.id, periodMonth } },
    create: {
      userId: user.id,
      periodMonth,
      clicksTarget: value.clicksTarget,
      postsTarget: value.postsTarget,
      subscribersTarget: value.subscribersTarget,
    },
    update: {
      clicksTarget: value.clicksTarget,
      postsTarget: value.postsTarget,
      subscribersTarget: value.subscribersTarget,
    },
  });

  return getCreatorGoalProgress(user.id);
}

/**
 * Idempotently claims the monthly XP-only goal milestone (+60 XP) once at least one target is met.
 * Strictly 0 EUR / 0 RU.
 */
export async function claimGoalMilestoneXp(user: User) {
  const progress = await getCreatorGoalProgress(user.id);
  assert(
    progress.completedTargets >= 1,
    "GOAL_NOT_READY",
    "Complete at least one monthly goal target before claiming the XP milestone.",
    400,
  );
  if (progress.xpMilestoneClaimedAt) {
    return { xpAwarded: 0, awardedXp: 0, alreadyClaimed: true, goal: progress };
  }

  const now = new Date();
  const questCode = `MONTHLY_GOAL_${progress.periodMonth}`;
  let newlyAwarded = false;
  await atomic(async (tx) => {
    const existing = await tx.creatorGoal.findUnique({
      where: { userId_periodMonth: { userId: user.id, periodMonth: progress.periodMonth } },
    });
    if (existing?.xpMilestoneClaimedAt) return;

    await tx.creatorGoal.upsert({
      where: { userId_periodMonth: { userId: user.id, periodMonth: progress.periodMonth } },
      create: {
        userId: user.id,
        periodMonth: progress.periodMonth,
        clicksTarget: progress.clicksTarget,
        postsTarget: progress.postsTarget,
        subscribersTarget: progress.subscribersTarget,
        xpMilestoneClaimedAt: now,
      },
      update: {
        xpMilestoneClaimedAt: now,
      },
    });

    await tx.questClaim.upsert({
      where: { userId_questCode: { userId: user.id, questCode } },
      create: {
        userId: user.id,
        questCode,
        xpAwarded: GOAL_MILESTONE_XP,
      },
      update: {},
    });
    newlyAwarded = true;
  });

  const updated = await getCreatorGoalProgress(user.id);
  const xp = newlyAwarded ? GOAL_MILESTONE_XP : 0;
  return { xpAwarded: xp, awardedXp: xp, alreadyClaimed: !newlyAwarded, goal: updated };
}
