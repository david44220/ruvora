import type { MetadataRoute } from "next";
import { db } from "@/server/db";
import { isDevelopment } from "@/server/environment";
import { publicSiteOrigin } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicSiteOrigin();
  const now = new Date();
  const base: MetadataRoute.Sitemap = [
    { url: `${origin}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${origin}/explore`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${origin}/deals`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${origin}/creators`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${origin}/packs`, lastModified: now, changeFrequency: "hourly", priority: 0.85 },
    { url: `${origin}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${origin}/economy`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${origin}/guide`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    {
      url: `${origin}/verify-receipt`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    { url: `${origin}/audit-view`, lastModified: now, changeFrequency: "weekly", priority: 0.75 },
    { url: `${origin}/status`, lastModified: now, changeFrequency: "hourly", priority: 0.8 },
    { url: `${origin}/events`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${origin}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
    { url: `${origin}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
  ];

  try {
    const dev = isDevelopment();
    const [profiles, campaigns, collections, events] = await Promise.all([
      db.user.findMany({
        where: {
          handle: { not: null },
          suspended: false,
          onboarded: true,
          ...(dev ? {} : { isDemo: false }),
        },
        select: { handle: true, updatedAt: true, directoryOptIn: true },
        orderBy: { updatedAt: "desc" },
        take: 300,
      }),
      db.campaign.findMany({
        where: {
          state: "ACTIVE",
          startAt: { lte: now },
          endAt: { gt: now },
          advertiser: { suspended: false },
          ...(dev ? {} : { isDemo: false }),
        },
        select: { id: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 200,
      }),
      db.creatorCollection.findMany({
        where: {
          published: true,
          creator: {
            handle: { not: null },
            suspended: false,
            ...(dev ? {} : { isDemo: false }),
          },
        },
        select: {
          slug: true,
          updatedAt: true,
          creator: { select: { handle: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 200,
      }),
      db.event.findMany({
        where: {
          visibility: "PUBLIC",
          state: { in: ["ACTIVE", "SCHEDULED", "COMPLETED", "SETTLED"] },
          ...(dev ? {} : { isDemo: false }),
        },
        select: { slug: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    for (const p of profiles) {
      if (!p.handle) continue;
      base.push({
        url: `${origin}/@${encodeURIComponent(p.handle)}`,
        lastModified: p.updatedAt,
        changeFrequency: "weekly",
        priority: 0.7,
      });
      if (p.directoryOptIn) {
        base.push({
          url: `${origin}/media-kit/${encodeURIComponent(p.handle)}`,
          lastModified: p.updatedAt,
          changeFrequency: "weekly",
          priority: 0.65,
        });
      }
    }
    for (const c of campaigns) {
      base.push({
        url: `${origin}/offers/${encodeURIComponent(c.id)}`,
        lastModified: c.updatedAt,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
    for (const col of collections) {
      if (!col.creator.handle) continue;
      base.push({
        url: `${origin}/c/${encodeURIComponent(col.creator.handle)}/${encodeURIComponent(col.slug)}`,
        lastModified: col.updatedAt,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
    for (const ev of events) {
      base.push({
        url: `${origin}/events/${encodeURIComponent(ev.slug)}`,
        lastModified: ev.createdAt,
        changeFrequency: "daily",
        priority: 0.75,
      });
    }
  } catch {
    // Build-time or DB-unavailable fallback returns the canonical static routes safely.
  }

  return base;
}
