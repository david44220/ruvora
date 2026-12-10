import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DealsDirectoryView } from "@/components/pass12-deals";
import { messages } from "@/i18n/messages";
import { buildDealsItemListJsonLd, publicSiteOrigin, serializeJsonLd } from "@/lib/seo";
import { getPublicDeals } from "@/server/explore";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const origin = publicSiteOrigin();
  return {
    title: m.p12DealsTitle,
    description: m.p12DealsSubtitle,
    alternates: { canonical: `${origin}/deals` },
    openGraph: {
      title: m.p12DealsTitle,
      description: m.p12DealsSubtitle,
      url: `${origin}/deals`,
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
  };
}

export default async function DealsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string | string[];
    category?: string | string[];
    platform?: string | string[];
  }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  let initial: Awaited<ReturnType<typeof getPublicDeals>> = {
    deals: [],
    categories: [],
    platforms: [],
    development: false,
  };
  try {
    initial = await getPublicDeals();
  } catch {
    // Safe fallback if database is unavailable at build time
  }

  const jsonLd = buildDealsItemListJsonLd({
    origin: publicSiteOrigin(),
    items: initial.deals.map((d) => ({
      code: d.code,
      campaignName: d.campaignName,
      creatorHandle: d.creatorHandle,
      campaignId: d.campaignId,
    })),
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <DealsDirectoryView
        initial={initial}
        initialFilters={{
          q: str(sp.q),
          category: str(sp.category),
          platform: str(sp.platform),
        }}
      />
    </>
  );
}
