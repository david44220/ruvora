import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { getPublicPacksDirectory } from "@/server/pass15";
import { buildPacksCollectionJsonLd, publicSiteOrigin, serializeJsonLd } from "@/lib/seo";
import { PublicPacksDirectory } from "@/components/pass15-public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: `${m.p15NavPacks} · Ruvora`,
    description: m.p15PacksSubtitle,
    alternates: { canonical: "/packs" },
    openGraph: {
      title: `${m.p15PacksTitle} · Ruvora`,
      description: m.p15PacksSubtitle,
      url: "/packs",
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${m.p15PacksTitle} · Ruvora`,
      description: m.p15PacksSubtitle,
      images: ["/assets/share/ruvora-home.webp"],
    },
  };
}

export default async function PublicPacksPage({
  searchParams,
}: {
  searchParams?: Promise<{
    creator?: string | string[];
    q?: string | string[];
    category?: string | string[];
    verified?: string | string[];
    sort?: string | string[];
  }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const rawFilters = {
    creator: str(sp.creator),
    q: str(sp.q),
    category: str(sp.category),
    verified: str(sp.verified),
    sort: str(sp.sort),
  };
  const initialData = await getPublicPacksDirectory(rawFilters);
  const jsonLd = buildPacksCollectionJsonLd({
    origin: publicSiteOrigin(),
    items: initialData.packs.map((p) => ({
      handle: p.creator.handle,
      slug: p.slug,
      title: p.title,
      creatorName: p.creator.displayName,
    })),
  });
  const sortVal =
    rawFilters.sort === "offers" || rawFilters.sort === "recent" ? rawFilters.sort : "featured";
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PublicPacksDirectory
        initialData={initialData}
        initialCreator={rawFilters.creator || ""}
        initialFilters={{
          q: rawFilters.q,
          category: rawFilters.category,
          creator: rawFilters.creator,
          verified: rawFilters.verified === "1" || rawFilters.verified === "true",
          sort: sortVal,
        }}
      />
    </>
  );
}
