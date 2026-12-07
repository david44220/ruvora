import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { getPublicTrustMetrics } from "@/server/pass15";
import { buildEconomyFaqJsonLd, publicSiteOrigin, serializeJsonLd } from "@/lib/seo";
import { PublicEconomyTrustCenter } from "@/components/pass15-public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: `${m.navEconomy} · Ruvora`,
    description: m.p15EconomySubtitle,
    alternates: { canonical: "/economy" },
    openGraph: {
      title: `${m.p15EconomyTitle} · Ruvora`,
      description: m.p15EconomySubtitle,
      url: "/economy",
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${m.p15EconomyTitle} · Ruvora`,
      description: m.p15EconomySubtitle,
      images: ["/assets/share/ruvora-home.webp"],
    },
  };
}

export default async function EconomyTrustPage() {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const metrics = await getPublicTrustMetrics();
  const faqJsonLd = buildEconomyFaqJsonLd({
    origin: publicSiteOrigin(),
    faqs: [
      { question: m.p15EconomyFaq1Q, answer: m.p15EconomyFaq1A },
      { question: m.p15EconomyFaq2Q, answer: m.p15EconomyFaq2A },
      { question: m.p15EconomyFaq3Q, answer: m.p15EconomyFaq3A },
    ],
  });
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <PublicEconomyTrustCenter metrics={metrics} />
    </>
  );
}
