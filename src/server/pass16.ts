import type { User } from "@prisma/client";
import { db } from "./db";
import { assert } from "./errors";
import { limitRate } from "./auth";
import { appOrigin } from "./environment";
import {
  buildCreatorVcard,
  buildUnifiedCalendarIcs,
  type EditorialCalendarItem,
} from "@/lib/pass16";

/**
 * Serves a public RFC 6350 vCard (.vcf) for an active creator/user Ruvora Link.
 * Strictly zero private email/phone PII — exposes only public profile metadata & links.
 */
export async function generatePublicProfileVcard(rawHandle: string, clientIp: string) {
  await limitRate("public-vcard", clientIp, 120, 60);
  const handle = rawHandle.trim().toLowerCase().replace(/^@/, "");
  assert(
    /^[a-z0-9_-]{3,28}$/.test(handle),
    "PROFILE_NOT_FOUND",
    "This public profile does not exist.",
    404,
  );

  const user = await db.user.findUnique({
    where: { handle },
    select: {
      handle: true,
      displayName: true,
      category: true,
      bio: true,
      city: true,
      country: true,
      socialLinks: true,
      onboarded: true,
      suspended: true,
      anonymizedAt: true,
    },
  });

  assert(
    user && user.handle && user.onboarded && !user.suspended && !user.anonymizedAt,
    "PROFILE_NOT_FOUND",
    "This public profile does not exist.",
    404,
  );

  const origin = appOrigin().replace(/\/$/, "");
  const socialsRaw = Array.isArray(user.socialLinks)
    ? (user.socialLinks as Array<{ url?: string }>)
    : [];
  const socialUrls = socialsRaw
    .map((s) => (typeof s?.url === "string" ? s.url : ""))
    .filter((u) => /^https:\/\//i.test(u));

  const vcard = buildCreatorVcard({
    displayName: user.displayName,
    handle: user.handle,
    category: user.category,
    bio: user.bio,
    city: user.city,
    country: user.country,
    profileUrl: `${origin}/@${encodeURIComponent(user.handle)}`,
    mediaKitUrl: `${origin}/media-kit/${encodeURIComponent(user.handle)}`,
    socialUrls,
  });

  return {
    filename: `ruvora-${user.handle}.vcf`,
    vcard,
  };
}

/**
 * Returns the signed-in user's Unified Editorial Calendar feed (strictly 0 EUR / 0 RU):
 * - CreatorPostPlan items
 * - BrandInquiry CRM follow-up dates (followUpAt)
 * - Active & upcoming public/joined Event deadlines
 */
export async function getUnifiedEditorialCalendar(user: User): Promise<{
  items: EditorialCalendarItem[];
}> {
  const [postPlans, inquiries, events] = await Promise.all([
    db.creatorPostPlan.findMany({
      where: { userId: user.id },
      orderBy: { scheduledFor: "asc" },
      take: 120,
      select: {
        id: true,
        title: true,
        socialChannel: true,
        scheduledFor: true,
        status: true,
        campaign: { select: { name: true } },
      },
    }),
    db.brandInquiry.findMany({
      where: {
        creatorId: user.id,
        followUpAt: { not: null },
        status: { not: "ARCHIVED" },
      },
      orderBy: { followUpAt: "asc" },
      take: 80,
      select: {
        id: true,
        brandName: true,
        network: true,
        status: true,
        followUpAt: true,
        agreedEstimateLabel: true,
      },
    }),
    db.event.findMany({
      where: {
        state: { in: ["ACTIVE", "SCHEDULED"] },
        visibility: "PUBLIC",
        endAt: { gte: new Date(Date.now() - 31 * 86_400_000) },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        slug: true,
        title: true,
        endAt: true,
        state: true,
      },
    }),
  ]);

  const items: EditorialCalendarItem[] = [];

  for (const plan of postPlans) {
    items.push({
      id: plan.id,
      kind: "POST_PLAN",
      title: plan.title,
      dateIso: plan.scheduledFor.toISOString(),
      subtitle: `${plan.socialChannel}${plan.campaign ? ` · ${plan.campaign.name}` : ""} (${plan.status})`,
      href: "/app/promote?tab=audience",
    });
  }

  for (const inq of inquiries) {
    if (!inq.followUpAt) continue;
    items.push({
      id: inq.id,
      kind: "CRM_FOLLOWUP",
      title: inq.brandName,
      dateIso: inq.followUpAt.toISOString(),
      subtitle: `${inq.network}${inq.agreedEstimateLabel ? ` · ${inq.agreedEstimateLabel}` : ""} (${inq.status})`,
      href: "/app/creator?tab=inquiries",
    });
  }

  for (const ev of events) {
    items.push({
      id: ev.id,
      kind: "EVENT_DEADLINE",
      title: ev.title,
      dateIso: ev.endAt.toISOString(),
      subtitle: ev.state,
      href: `/events/${encodeURIComponent(ev.slug)}`,
    });
  }

  items.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  return { items };
}

export async function exportUnifiedEditorialCalendarIcs(user: User) {
  const { items } = await getUnifiedEditorialCalendar(user);
  const ics = buildUnifiedCalendarIcs(items, `Ruvora · ${user.displayName}`);
  return {
    filename: `ruvora-calendar-${user.handle || "schedule"}.ics`,
    ics,
  };
}
