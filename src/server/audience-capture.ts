import { createHmac, randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { atomic, db } from "./db";
import { assert, AppError } from "./errors";
import { limitRate } from "./auth";
import { isDevelopment } from "./environment";
import {
  equalSecret,
  openSecret,
  randomToken,
  sealSecret,
  secretDigest,
  validateEncryptionKey,
} from "./security/crypto";
import { queueSecurityMail } from "./security/email";
import { getCreatorCampaignEntry } from "./attribution";

const BROADCAST_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_BROADCAST_RECIPIENTS = 500;

const subscribeSchema = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase().trim()),
    locale: z.enum(["en", "fr"]).optional().default("fr"),
    sourceSlug: z
      .string()
      .trim()
      .max(64)
      .regex(/^[a-z0-9:_-]{1,64}$/i)
      .optional()
      .default("profile"),
    consent: z.literal(true),
  })
  .strict();

const tokenSchema = z
  .object({
    token: z.string().min(32).max(160),
  })
  .strict();

const broadcastSchema = z
  .object({
    campaignId: z.string().min(4).max(80).optional(),
    collectionId: z.string().min(4).max(80).optional(),
    subject: z.string().trim().min(4).max(120),
    message: z.string().trim().min(10).max(800),
    locale: z.enum(["en", "fr"]).optional().default("fr"),
    preview: z.boolean().optional().default(false),
    sendTestToSelf: z.boolean().optional().default(false),
    sourceFilter: z.enum(["ALL", "PROFILE", "COLLECTION"]).optional().default("ALL"),
    scheduledFor: z.string().datetime().optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.campaignId) !== Boolean(v.collectionId),
    "Choose either an active campaign or a published collection.",
  );

export function buildSubscriberUnsubscribeToken(subscriberId: string, creatorId: string): string {
  const key = validateEncryptionKey();
  const mac = createHmac("sha256", key)
    .update(`aud-unsub-v1:${creatorId}:${subscriberId}`)
    .digest("base64url");
  return `sub1.${subscriberId}.${mac}`;
}

export function parseSignedUnsubscribeToken(
  token: string,
): { subscriberId: string; mac: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "sub1") return null;
  const [, subscriberId, mac] = parts;
  if (!subscriberId || !mac || subscriberId.length < 8 || mac.length < 32) return null;
  return { subscriberId, mac };
}

function appOrigin(): string {
  const origin = new URL(process.env.APP_URL ?? "http://localhost:3000");
  assert(
    !origin.username && !origin.password && (isDevelopment() || origin.protocol === "https:"),
    "UNSAFE_ENVIRONMENT",
    "Configure a safe application origin.",
    503,
  );
  return origin.origin;
}

function audienceActionUrl(handle: string, fragmentKey: string, token: string): string {
  const url = new URL(`/@${handle}`, appOrigin());
  // Keep double-opt-in and unsubscribe tokens in the URL fragment to prevent proxy/referrer logs.
  url.hash = `${fragmentKey}=${encodeURIComponent(token)}`;
  return url.toString();
}

function escapeCsvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
  if (/[",]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

/**
 * Public double-opt-in subscription to a creator's owned audience list.
 * Seals subscriber email at rest with AES-256-GCM and queues an encrypted MailOutbox confirmation.
 * Strictly 0 EUR / 0 RU.
 */
export async function subscribeToCreatorAudience(rawHandle: string, input: unknown, ip: string) {
  const handle = rawHandle.replace(/^@/, "").trim().toLowerCase();
  const value = subscribeSchema.parse(input);
  await limitRate("audience-subscribe-ip", ip, 25, 3600);
  validateEncryptionKey();

  const creator = await db.user.findUnique({
    where: { handle },
    select: {
      id: true,
      handle: true,
      displayName: true,
      locale: true,
      suspended: true,
      isDemo: true,
      audienceCaptureEnabled: true,
    },
  });
  assert(
    creator && creator.handle && !creator.suspended && (isDevelopment() || !creator.isDemo),
    "PROFILE_NOT_FOUND",
    "This profile is not available.",
    404,
  );
  assert(
    creator.audienceCaptureEnabled,
    "AUDIENCE_CAPTURE_DISABLED",
    "This creator has disabled newsletter subscriptions.",
    403,
  );

  const emailDigest = secretDigest(`${creator.id}:${value.email}`);
  await limitRate("audience-subscribe-pair", emailDigest, 5, 3600);

  return atomic(async (tx) => {
    const existing = await tx.audienceSubscriber.findUnique({
      where: { creatorId_emailDigest: { creatorId: creator.id, emailDigest } },
    });

    if (existing?.status === "CONFIRMED") {
      // Idempotent without revealing subscriber existence differently from pending flow.
      return { accepted: true, status: "PENDING" as const };
    }

    const confirmToken = randomToken();
    const unsubToken = randomToken();
    const recordId = existing?.id ?? randomUUID();
    const emailCiphertext = sealSecret(value.email, "aud:" + recordId);

    if (existing) {
      await tx.audienceSubscriber.update({
        where: { id: existing.id },
        data: {
          emailCiphertext,
          sourceSlug: value.sourceSlug,
          locale: value.locale,
          status: "PENDING",
          confirmTokenDigest: secretDigest(confirmToken),
          unsubscribeTokenDigest: secretDigest(unsubToken),
          unsubscribedAt: null,
        },
      });
    } else {
      await tx.audienceSubscriber.create({
        data: {
          id: recordId,
          creatorId: creator.id,
          emailCiphertext,
          emailDigest,
          sourceSlug: value.sourceSlug,
          locale: value.locale,
          status: "PENDING",
          confirmTokenDigest: secretDigest(confirmToken),
          unsubscribeTokenDigest: secretDigest(unsubToken),
        },
      });
    }

    await queueSecurityMail(
      tx,
      { id: creator.id, email: value.email, locale: value.locale },
      "AUDIENCE_CONFIRM",
      {
        creatorName: creator.displayName,
        creatorHandle: creator.handle!,
        confirmUrl: audienceActionUrl(creator.handle!, "audience_confirm", confirmToken),
        unsubscribeUrl: audienceActionUrl(creator.handle!, "audience_unsub", unsubToken),
      },
    );

    return { accepted: true, status: "PENDING" as const };
  });
}

/** Confirms a pending double-opt-in subscription via its single-use token. */
export async function confirmAudienceSubscription(input: unknown) {
  const { token } = tokenSchema.parse(input);
  const digest = secretDigest(token);
  await limitRate("audience-confirm", digest, 10, 3600);

  return atomic(async (tx) => {
    const sub = await tx.audienceSubscriber.findUnique({
      where: { confirmTokenDigest: digest },
      include: { creator: { select: { handle: true, displayName: true } } },
    });
    assert(
      sub && sub.status === "PENDING",
      "INVALID_AUDIENCE_TOKEN",
      "This confirmation link is invalid or already used.",
      400,
    );
    const now = new Date();
    await tx.audienceSubscriber.update({
      where: { id: sub.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: now,
        confirmTokenDigest: null,
      },
    });
    await tx.auditLog.create({
      data: {
        action: "AUDIENCE_SUBSCRIPTION_CONFIRMED",
        targetId: sub.creatorId,
        details: { subscriberId: sub.id, sourceSlug: sub.sourceSlug },
      },
    });
    return {
      ok: true,
      status: "CONFIRMED" as const,
      creatorHandle: sub.creator.handle,
      creatorName: sub.creator.displayName,
    };
  });
}

/** One-click unsubscribe accepting either the original random token or signed broadcast token. */
export async function unsubscribeAudience(input: unknown) {
  const { token } = tokenSchema.parse(input);
  const digest = secretDigest(token);
  await limitRate("audience-unsub", digest, 10, 3600);

  return atomic(async (tx) => {
    let sub = await tx.audienceSubscriber.findUnique({
      where: { unsubscribeTokenDigest: digest },
    });
    if (!sub) {
      const signed = parseSignedUnsubscribeToken(token);
      if (signed) {
        const candidate = await tx.audienceSubscriber.findUnique({
          where: { id: signed.subscriberId },
        });
        if (candidate) {
          const expected = buildSubscriberUnsubscribeToken(candidate.id, candidate.creatorId);
          if (equalSecret(token, expected)) {
            sub = candidate;
          }
        }
      }
    }
    assert(sub, "INVALID_AUDIENCE_TOKEN", "This unsubscribe link is invalid.", 400);
    if (sub.status !== "UNSUBSCRIBED") {
      await tx.audienceSubscriber.update({
        where: { id: sub.id },
        data: {
          status: "UNSUBSCRIBED",
          confirmTokenDigest: null,
          unsubscribedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          action: "AUDIENCE_SUBSCRIPTION_UNSUBSCRIBED",
          targetId: sub.creatorId,
          details: { subscriberId: sub.id },
        },
      });
    }
    return { ok: true, status: "UNSUBSCRIBED" as const };
  });
}

/** Lists confirmed subscribers & summary counts for the creator owner. */
export async function listCreatorAudienceSubscribers(user: User) {
  const [fresh, grouped, confirmedRows] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { audienceCaptureEnabled: true, audienceCapturePrompt: true },
    }),
    db.audienceSubscriber.groupBy({
      by: ["status"],
      where: { creatorId: user.id },
      _count: { _all: true },
    }),
    db.audienceSubscriber.findMany({
      where: { creatorId: user.id, status: "CONFIRMED" },
      orderBy: { confirmedAt: "desc" },
      take: 200,
    }),
  ]);
  const counts = new Map(grouped.map((g) => [g.status, g._count._all]));
  const subscribers = confirmedRows.map((row) => {
    let email = "[protected]";
    try {
      email = openSecret(row.emailCiphertext, "aud:" + row.id);
    } catch {
      email = "[protected]";
    }
    return {
      id: row.id,
      email,
      sourceSlug: row.sourceSlug,
      locale: row.locale,
      confirmedAt: row.confirmedAt?.toISOString() ?? row.createdAt.toISOString(),
    };
  });
  return {
    enabled: fresh.audienceCaptureEnabled,
    prompt: fresh.audienceCapturePrompt,
    confirmedCount: counts.get("CONFIRMED") ?? 0,
    pendingCount: counts.get("PENDING") ?? 0,
    unsubscribedCount: counts.get("UNSUBSCRIBED") ?? 0,
    subscribers,
  };
}

/** Exports only CONFIRMED subscribers as RFC 4180 CSV with formula-injection protection. */
export async function exportCreatorAudienceCsv(user: User): Promise<string> {
  const rows = await db.audienceSubscriber.findMany({
    where: { creatorId: user.id, status: "CONFIRMED" },
    orderBy: { confirmedAt: "desc" },
    take: 5000,
  });
  const lines = ["email,source,locale,confirmed_at"];
  for (const row of rows) {
    let email = "";
    try {
      email = openSecret(row.emailCiphertext, "aud:" + row.id);
    } catch {
      continue;
    }
    lines.push(
      [
        escapeCsvCell(email),
        escapeCsvCell(row.sourceSlug),
        escapeCsvCell(row.locale),
        escapeCsvCell((row.confirmedAt ?? row.createdAt).toISOString()),
      ].join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

/** Allows the creator owner to permanently remove a subscriber record. */
export async function deleteAudienceSubscriber(user: User, subscriberId: string) {
  return atomic(async (tx) => {
    const existing = await tx.audienceSubscriber.findUnique({ where: { id: subscriberId } });
    assert(
      existing && existing.creatorId === user.id,
      "SUBSCRIBER_NOT_FOUND",
      "This subscriber record could not be found.",
      404,
    );
    await tx.audienceSubscriber.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "AUDIENCE_SUBSCRIBER_REMOVED",
        targetId: existing.id,
        details: {},
      },
    });
    return { deleted: true, id: existing.id };
  });
}

function subscriberSourceWhere(sourceFilter: "ALL" | "PROFILE" | "COLLECTION") {
  if (sourceFilter === "PROFILE") return { sourceSlug: "profile" };
  if (sourceFilter === "COLLECTION") return { NOT: { sourceSlug: "profile" } };
  return {};
}

/** Lists recent creator audience drops and reports active 24h cooldown state. */
export async function listCreatorAudienceBroadcasts(user: User) {
  const rows = await db.audienceBroadcast.findMany({
    where: { creatorId: user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      campaign: { select: { id: true, name: true } },
      collection: { select: { id: true, title: true, slug: true } },
    },
  });
  const latestNonCancelled = rows.find((r) => r.status !== "CANCELLED");
  const nextAllowedAt =
    latestNonCancelled &&
    Date.now() - latestNonCancelled.createdAt.getTime() < BROADCAST_COOLDOWN_MS
      ? new Date(latestNonCancelled.createdAt.getTime() + BROADCAST_COOLDOWN_MS).toISOString()
      : null;
  return {
    nextAllowedAt,
    broadcasts: rows.map((row) => ({
      id: row.id,
      campaignId: row.campaignId,
      campaignName: row.campaign?.name ?? null,
      collectionId: row.collectionId,
      collectionTitle: row.collection?.title ?? null,
      subject: row.subject,
      message: row.message,
      locale: row.locale,
      status: row.status,
      sourceFilter: row.sourceFilter,
      scheduledFor: row.scheduledFor?.toISOString() ?? null,
      sentAt: row.sentAt?.toISOString() ?? null,
      recipientCount: row.recipientCount,
      queuedCount: row.queuedCount,
      targetUrl: row.targetUrl,
      promoCode: row.promoCode,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

/**
 * Sends, schedules, dry-run previews, or sends a self-test email for an Offer or Multi-Offer Pack
 * drop to the creator's CONFIRMED double opt-in subscribers via encrypted MailOutbox with 1-click unsubscribe.
 * Strictly 0 EUR / 0 RU at send time; enforces 24h anti-spam cooldown for live/scheduled drops.
 */
export async function sendCreatorAudienceBroadcast(user: User, input: unknown) {
  const value = broadcastSchema.parse(input);
  validateEncryptionKey();

  const creator = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      handle: true,
      displayName: true,
      suspended: true,
      isDemo: true,
    },
  });
  assert(
    creator.handle && !creator.suspended,
    "PROFILE_NOT_FOUND",
    "Configure your public profile before sending an audience drop.",
    400,
  );

  const origin = appOrigin();
  let targetUrl = "";
  let targetTitle = "";
  let promoCode: string | null = null;
  let campaignId: string | null = null;
  let collectionId: string | null = null;

  if (value.campaignId) {
    const now = new Date();
    const campaign = await db.campaign.findUnique({
      where: { id: value.campaignId },
      select: {
        id: true,
        name: true,
        state: true,
        startAt: true,
        endAt: true,
        advertiserId: true,
        isDemo: true,
      },
    });
    assert(
      campaign &&
        campaign.state === "ACTIVE" &&
        campaign.startAt <= now &&
        campaign.endAt > now &&
        campaign.advertiserId !== creator.id &&
        (isDevelopment() || !campaign.isDemo),
      "CAMPAIGN_INACTIVE",
      "Choose an active eligible campaign to promote.",
      409,
    );
    campaignId = campaign.id;
    targetTitle = campaign.name;
    try {
      const entry = await getCreatorCampaignEntry(creator.handle, campaign.id, "DIRECT");
      targetUrl = `${origin}${entry.url}`;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      targetUrl = `${origin}/offers/${campaign.id}`;
    }
    const promo = await db.promoCode.findUnique({
      where: { creatorId_campaignId: { creatorId: creator.id, campaignId: campaign.id } },
      select: { code: true, active: true },
    });
    if (promo?.active) promoCode = promo.code;
  } else if (value.collectionId) {
    const collection = await db.creatorCollection.findUnique({
      where: { id: value.collectionId },
      select: { id: true, creatorId: true, slug: true, title: true, published: true },
    });
    assert(
      collection && collection.creatorId === creator.id && collection.published,
      "COLLECTION_NOT_FOUND",
      "Choose one of your published collections.",
      404,
    );
    collectionId = collection.id;
    targetTitle = collection.title;
    targetUrl = `${origin}/c/${creator.handle}/${collection.slug}`;
  }

  const disclosure =
    value.locale === "fr"
      ? "#collaboration #lienpartenaire — Offre partenaire partagée via Ruvora."
      : "#ad #partnerlink — Partner offer shared via Ruvora.";

  const confirmedRows = await db.audienceSubscriber.findMany({
    where: {
      creatorId: creator.id,
      status: "CONFIRMED",
      ...subscriberSourceWhere(value.sourceFilter),
    },
    orderBy: { confirmedAt: "desc" },
    take: MAX_BROADCAST_RECIPIENTS,
  });

  // Self-test email: queues 1 preview email to the creator's own address without consuming cooldown.
  if (value.sendTestToSelf) {
    await limitRate("audience-broadcast-test", creator.id, 10, 3600);
    await atomic(async (tx) => {
      await queueSecurityMail(
        tx,
        { id: creator.id, email: creator.email, locale: value.locale },
        "AUDIENCE_BROADCAST",
        {
          creatorName: creator.displayName,
          creatorHandle: creator.handle!,
          subject: `[TEST] ${value.subject}`,
          message: value.message,
          targetUrl,
          promoCode: promoCode ?? "",
          disclosure,
          unsubscribeUrl: `${origin}/@${creator.handle!}`,
        },
      );
    });
    return {
      preview: true,
      testSent: true,
      recipientCount: confirmedRows.length,
      targetTitle,
      targetUrl,
      promoCode,
      subject: value.subject,
      message: value.message,
      disclosure,
      locale: value.locale,
      sourceFilter: value.sourceFilter,
    };
  }

  if (value.preview) {
    return {
      preview: true,
      recipientCount: confirmedRows.length,
      targetTitle,
      targetUrl,
      promoCode,
      subject: value.subject,
      message: value.message,
      disclosure,
      locale: value.locale,
      sourceFilter: value.sourceFilter,
    };
  }

  assert(
    confirmedRows.length > 0,
    "NO_CONFIRMED_SUBSCRIBERS",
    "At least one confirmed subscriber is required before sending a drop.",
    400,
  );

  let scheduledAt: Date | null = null;
  if (value.scheduledFor) {
    scheduledAt = new Date(value.scheduledFor);
    const nowMs = Date.now();
    const maxFutureMs = nowMs + 30 * 24 * 60 * 60 * 1000;
    assert(
      !Number.isNaN(scheduledAt.getTime()) &&
        scheduledAt.getTime() > nowMs + 60_000 &&
        scheduledAt.getTime() <= maxFutureMs,
      "INVALID_SCHEDULE_TIME",
      "Choose a future time within the next 30 days to schedule an audience drop.",
      400,
    );
  }

  await limitRate("audience-broadcast", creator.id, 3, 86400);

  return atomic(async (tx) => {
    const recent = await tx.audienceBroadcast.findFirst({
      where: { creatorId: creator.id, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (recent && Date.now() - recent.createdAt.getTime() < BROADCAST_COOLDOWN_MS) {
      throw new AppError(
        "AUDIENCE_BROADCAST_COOLDOWN",
        "You can send one audience drop every 24 hours.",
        429,
      );
    }

    if (scheduledAt) {
      const broadcast = await tx.audienceBroadcast.create({
        data: {
          creatorId: creator.id,
          campaignId,
          collectionId,
          subject: value.subject,
          message: value.message,
          locale: value.locale,
          status: "SCHEDULED",
          sourceFilter: value.sourceFilter,
          scheduledFor: scheduledAt,
          recipientCount: confirmedRows.length,
          queuedCount: 0,
          targetUrl,
          promoCode,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: creator.id,
          action: "AUDIENCE_BROADCAST_SCHEDULED",
          targetId: broadcast.id,
          details: {
            campaignId,
            collectionId,
            sourceFilter: value.sourceFilter,
            scheduledFor: scheduledAt.toISOString(),
            estimatedRecipients: confirmedRows.length,
          },
        },
      });
      return {
        preview: false,
        scheduled: true,
        broadcast: {
          id: broadcast.id,
          campaignId: broadcast.campaignId,
          collectionId: broadcast.collectionId,
          subject: broadcast.subject,
          message: broadcast.message,
          locale: broadcast.locale,
          status: broadcast.status,
          sourceFilter: broadcast.sourceFilter,
          scheduledFor: broadcast.scheduledFor?.toISOString() ?? null,
          sentAt: null,
          recipientCount: broadcast.recipientCount,
          queuedCount: 0,
          targetUrl: broadcast.targetUrl,
          promoCode: broadcast.promoCode,
          createdAt: broadcast.createdAt.toISOString(),
        },
      };
    }

    let queuedCount = 0;
    for (const sub of confirmedRows) {
      let email = "";
      try {
        email = openSecret(sub.emailCiphertext, "aud:" + sub.id);
      } catch {
        continue;
      }
      const unsubToken = buildSubscriberUnsubscribeToken(sub.id, creator.id);
      await queueSecurityMail(
        tx,
        { id: creator.id, email, locale: sub.locale === "en" ? "en" : value.locale },
        "AUDIENCE_BROADCAST",
        {
          creatorName: creator.displayName,
          creatorHandle: creator.handle!,
          subject: value.subject,
          message: value.message,
          targetUrl,
          promoCode: promoCode ?? "",
          disclosure,
          unsubscribeUrl: audienceActionUrl(creator.handle!, "audience_unsub", unsubToken),
        },
      );
      queuedCount += 1;
    }

    const nowSent = new Date();
    const broadcast = await tx.audienceBroadcast.create({
      data: {
        creatorId: creator.id,
        campaignId,
        collectionId,
        subject: value.subject,
        message: value.message,
        locale: value.locale,
        status: "SENT",
        sourceFilter: value.sourceFilter,
        sentAt: nowSent,
        recipientCount: confirmedRows.length,
        queuedCount,
        targetUrl,
        promoCode,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: creator.id,
        action: "AUDIENCE_BROADCAST_SENT",
        targetId: broadcast.id,
        details: {
          campaignId,
          collectionId,
          sourceFilter: value.sourceFilter,
          recipientCount: confirmedRows.length,
          queuedCount,
        },
      },
    });

    return {
      preview: false,
      broadcast: {
        id: broadcast.id,
        campaignId: broadcast.campaignId,
        collectionId: broadcast.collectionId,
        subject: broadcast.subject,
        message: broadcast.message,
        locale: broadcast.locale,
        status: broadcast.status,
        sourceFilter: broadcast.sourceFilter,
        scheduledFor: null,
        sentAt: nowSent.toISOString(),
        recipientCount: broadcast.recipientCount,
        queuedCount: broadcast.queuedCount,
        targetUrl: broadcast.targetUrl,
        promoCode: broadcast.promoCode,
        createdAt: broadcast.createdAt.toISOString(),
      },
    };
  });
}

/** Cancels a SCHEDULED audience drop before dispatch (owner only). */
export async function cancelScheduledBroadcast(user: User, broadcastId: string) {
  const existing = await db.audienceBroadcast.findUnique({ where: { id: broadcastId } });
  assert(
    existing && existing.creatorId === user.id,
    "BROADCAST_NOT_FOUND",
    "This audience drop could not be found.",
    404,
  );
  assert(
    existing.status === "SCHEDULED",
    "BROADCAST_NOT_CANCELLABLE",
    "Only scheduled audience drops that have not been sent yet can be cancelled.",
    409,
  );
  await db.audienceBroadcast.update({
    where: { id: existing.id },
    data: { status: "CANCELLED" },
  });
  return { cancelled: true, id: existing.id };
}

/**
 * Advisory-locked worker task: dispatches due SCHEDULED audience drops into encrypted MailOutbox.
 * Strictly 0 EUR / 0 RU.
 */
export async function processScheduledBroadcasts(): Promise<{
  dispatched: number;
  queuedEmails: number;
}> {
  const now = new Date();
  const due = await db.audienceBroadcast.findMany({
    where: {
      status: "SCHEDULED",
      scheduledFor: { lte: now },
    },
    orderBy: { scheduledFor: "asc" },
    take: 20,
    include: {
      creator: {
        select: { id: true, handle: true, displayName: true, suspended: true },
      },
    },
  });
  if (due.length === 0) return { dispatched: 0, queuedEmails: 0 };

  let dispatched = 0;
  let queuedEmails = 0;

  for (const drop of due) {
    if (!drop.creator.handle || drop.creator.suspended) {
      await db.audienceBroadcast.update({
        where: { id: drop.id },
        data: { status: "CANCELLED" },
      });
      continue;
    }

    const filter =
      drop.sourceFilter === "PROFILE" || drop.sourceFilter === "COLLECTION"
        ? drop.sourceFilter
        : "ALL";
    const confirmedRows = await db.audienceSubscriber.findMany({
      where: {
        creatorId: drop.creatorId,
        status: "CONFIRMED",
        ...subscriberSourceWhere(filter),
      },
      orderBy: { confirmedAt: "desc" },
      take: MAX_BROADCAST_RECIPIENTS,
    });

    const disclosure =
      drop.locale === "fr"
        ? "#collaboration #lienpartenaire — Offre partenaire partagée via Ruvora."
        : "#ad #partnerlink — Partner offer shared via Ruvora.";

    const count = await atomic(async (tx) => {
      const fresh = await tx.audienceBroadcast.findUnique({ where: { id: drop.id } });
      if (!fresh || fresh.status !== "SCHEDULED") return 0;

      let queued = 0;
      for (const sub of confirmedRows) {
        let email = "";
        try {
          email = openSecret(sub.emailCiphertext, "aud:" + sub.id);
        } catch {
          continue;
        }
        const unsubToken = buildSubscriberUnsubscribeToken(sub.id, drop.creatorId);
        await queueSecurityMail(
          tx,
          { id: drop.creatorId, email, locale: sub.locale === "en" ? "en" : drop.locale },
          "AUDIENCE_BROADCAST",
          {
            creatorName: drop.creator.displayName,
            creatorHandle: drop.creator.handle!,
            subject: drop.subject,
            message: drop.message,
            targetUrl: drop.targetUrl,
            promoCode: drop.promoCode ?? "",
            disclosure,
            unsubscribeUrl: audienceActionUrl(drop.creator.handle!, "audience_unsub", unsubToken),
          },
        );
        queued += 1;
      }

      await tx.audienceBroadcast.update({
        where: { id: drop.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          recipientCount: confirmedRows.length,
          queuedCount: queued,
        },
      });
      return queued;
    });

    dispatched += 1;
    queuedEmails += count;
  }

  return { dispatched, queuedEmails };
}
