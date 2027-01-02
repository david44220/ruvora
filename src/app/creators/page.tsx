import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PublicCreatorsDirectory } from "@/components/pass14-public";
import { messages } from "@/i18n/messages";
import { buildCreatorsItemListJsonLd, publicSiteOrigin, serializeJsonLd } from "@/lib/seo";
import { getPublicCreatorsDirectory } from "@/server/explore";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const origin = publicSiteOrigin();
  return {
    title: m.p14CreatorsTitle,
    description: m.p14CreatorsSubtitle,
    alternates: { canonical: `${origin}/creators` },
    openGraph: {
      title: m.p14CreatorsTitle,
      description: m.p14CreatorsSubtitle,
      url: `${origin}/creators`,
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
  };
}

export default async function CreatorsDirectoryPage({
  searchParams,
}: {
  searchParams?: Promise<{
    compare?: string | string[];
    q?: string | string[];
    category?: string | string[];
    country?: string | string[];
    platform?: string | string[];
    availability?: string | string[];
    verified?: string | string[];
    openToBrands?: string | string[];
    hasRateCard?: string | string[];
    pro?: string | string[];
    store?: string | string[];
    sponsored?: string | string[];
    sort?: string | string[];
  }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const initialCompare = str(sp.compare);
  const rawFilters = {
    q: str(sp.q),
    category: str(sp.category),
    country: str(sp.country),
    platform: str(sp.platform),
    availability: str(sp.availability),
    verified: str(sp.verified),
    openToBrands: str(sp.openToBrands),
    hasRateCard: str(sp.hasRateCard),
    pro: str(sp.pro),
    store: str(sp.store),
    sponsored: str(sp.sponsored),
    sort: str(sp.sort),
  };
  let initial: Awaited<ReturnType<typeof getPublicCreatorsDirectory>> = {
    creators: [],
    categories: [],
    countries: [],
    platforms: [],
    totalMatching: 0,
    development: false,
  };
  try {
    initial = await getPublicCreatorsDirectory(rawFilters);
  } catch {
    // Safe fallback if DB is unavailable at build time
  }

  const jsonLd = buildCreatorsItemListJsonLd({
    origin: publicSiteOrigin(),
    items: initial.creators.map((c) => ({
      handle: c.handle,
      displayName: c.displayName,
      category: c.category,
    })),
  });

  const sortVal =
    rawFilters.sort === "followers" || rawFilters.sort === "recent" ? rawFilters.sort : "trust";

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PublicCreatorsDirectory
        initial={initial}
        initialCompare={initialCompare}
        initialFilters={{
          q: rawFilters.q,
          category: rawFilters.category,
          country: rawFilters.country,
          platform: rawFilters.platform,
          availability: rawFilters.availability,
          verified: rawFilters.verified === "1" || rawFilters.verified === "true",
          openToBrands: rawFilters.openToBrands === "1" || rawFilters.openToBrands === "true",
          hasRateCard: rawFilters.hasRateCard === "1" || rawFilters.hasRateCard === "true",
          pro: rawFilters.pro === "1" || rawFilters.pro === "true",
          store: rawFilters.store === "1" || rawFilters.store === "true",
          sponsored: rawFilters.sponsored === "1" || rawFilters.sponsored === "true",
          sort: sortVal,
        }}
      />
    </>
  );
}
