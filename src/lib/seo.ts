/**
 * Pure deterministic Schema.org JSON-LD builders and XSS-safe serializer
 * for public Ruvora SSR surfaces (profiles, offers, collections, events).
 * Never exposes private advertiser escrow budgets, balances, or PII.
 */

export function publicSiteOrigin(): string {
  const raw = process.env.PUBLIC_SITE_URL || process.env.APP_URL || "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildProfileJsonLd(input: {
  origin: string;
  handle: string;
  displayName: string;
  bio?: string | null;
  category?: string | null;
  sameAs?: string[];
}) {
  const url = `${input.origin}/@${encodeURIComponent(input.handle)}`;
  const sameAs = (input.sameAs ?? []).filter((u) => /^https:\/\//i.test(u)).slice(0, 10);
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    name: `${input.displayName} (@${input.handle}) · Ruvora`,
    mainEntity: {
      "@type": "Person",
      name: input.displayName,
      alternateName: `@${input.handle}`,
      description: input.bio || undefined,
      url,
      image: `${input.origin}/share-card/profile/${encodeURIComponent(input.handle)}`,
      jobTitle: input.category || "Creator",
      ...(sameAs.length > 0 ? { sameAs } : {}),
    },
  };
}

export function buildOfferJsonLd(input: {
  origin: string;
  id: string;
  name: string;
  description?: string | null;
  advertiserName: string;
  objective: string;
  validThrough?: string | null;
}) {
  const url = `${input.origin}/offers/${encodeURIComponent(input.id)}`;
  return {
    "@context": "https://schema.org",
    "@type": "Offer",
    url,
    name: input.name,
    description: input.description || `${input.name} · ${input.objective}`,
    category: input.objective,
    availability: "https://schema.org/InStock",
    offeredBy: {
      "@type": "Organization",
      name: input.advertiserName,
    },
    image: `${input.origin}/share-card/campaign/${encodeURIComponent(input.id)}`,
    ...(input.validThrough ? { validThrough: input.validThrough } : {}),
  };
}

export function buildCollectionJsonLd(input: {
  origin: string;
  handle: string;
  creatorName: string;
  slug: string;
  title: string;
  description?: string | null;
  items: { name: string; campaignId: string }[];
}) {
  const url = `${input.origin}/c/${encodeURIComponent(input.handle)}/${encodeURIComponent(input.slug)}`;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    url,
    name: input.title,
    description: input.description || `${input.title} · @${input.handle}`,
    author: {
      "@type": "Person",
      name: input.creatorName,
      url: `${input.origin}/@${encodeURIComponent(input.handle)}`,
    },
    image: `${input.origin}/share-card/collection/${encodeURIComponent(input.handle)}?collection=${encodeURIComponent(input.slug)}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.items.length,
      itemListElement: input.items.slice(0, 12).map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: item.name,
        url: `${input.origin}/offers/${encodeURIComponent(item.campaignId)}`,
      })),
    },
  };
}

export function buildEventJsonLd(input: {
  origin: string;
  slug: string;
  title: string;
  description?: string | null;
  startAt: string;
  endAt: string;
  state: string;
}) {
  const url = `${input.origin}/events/${encodeURIComponent(input.slug)}`;
  const status =
    input.state === "CANCELLED"
      ? "https://schema.org/EventCancelled"
      : input.state === "PAUSED"
        ? "https://schema.org/EventPostponed"
        : "https://schema.org/EventScheduled";
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: input.title,
    description: input.description || input.title,
    url,
    startDate: input.startAt,
    endDate: input.endAt,
    eventStatus: status,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    location: {
      "@type": "VirtualLocation",
      url,
    },
    image: `${input.origin}/share-card/event/${encodeURIComponent(input.slug)}`,
    organizer: {
      "@type": "Organization",
      name: "Ruvora",
      url: input.origin,
    },
  };
}

export function buildDealsItemListJsonLd(input: {
  origin: string;
  items: { code: string; campaignId: string; campaignName: string; creatorHandle: string }[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Ruvora Active Creator Promo Codes & Deals",
    url: `${input.origin}/deals`,
    numberOfItems: input.items.length,
    itemListElement: input.items.slice(0, 24).map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: `${item.campaignName} — ${item.code} (@${item.creatorHandle})`,
      url: `${input.origin}/offers/${encodeURIComponent(item.campaignId)}`,
    })),
  };
}

export function buildCreatorsItemListJsonLd(input: {
  origin: string;
  items: { handle: string; displayName: string; category?: string | null }[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Ruvora Verified Creators Directory",
    url: `${input.origin}/creators`,
    numberOfItems: input.items.length,
    itemListElement: input.items.slice(0, 30).map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: `${item.displayName} (@${item.handle})${item.category ? ` · ${item.category}` : ""}`,
      url: `${input.origin}/@${encodeURIComponent(item.handle)}`,
    })),
  };
}

export function buildEconomyFaqJsonLd(input: {
  origin: string;
  faqs: ReadonlyArray<{ question: string; answer: string }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: `${input.origin}/economy`,
    mainEntity: input.faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
}

export function buildPacksCollectionJsonLd(input: {
  origin: string;
  items: ReadonlyArray<{ handle: string; slug: string; title: string; creatorName: string }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Ruvora Curated Multi-Offer Creator Packs",
    url: `${input.origin}/packs`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.items.length,
      itemListElement: input.items.slice(0, 30).map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: `${item.title} — ${item.creatorName} (@${item.handle})`,
        url: `${input.origin}/c/${encodeURIComponent(item.handle)}/${encodeURIComponent(item.slug)}`,
      })),
    },
  };
}
