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
  searchParams?: Promise<{ compare?: string | string[] }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const initialCompare = typeof sp.compare === "string" ? sp.compare : undefined;
  let initial: Awaited<ReturnType<typeof getPublicCreatorsDirectory>> = {
    creators: [],
    categories: [],
    countries: [],
    platforms: [],
    totalMatching: 0,
    development: false,
  };
  try {
    initial = await getPublicCreatorsDirectory();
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

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PublicCreatorsDirectory initial={initial} initialCompare={initialCompare} />
    </>
  );
}
