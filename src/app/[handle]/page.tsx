import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/server/profiles";
import { AppError } from "@/server/errors";
import { buildProfileJsonLd, publicSiteOrigin, serializeJsonLd } from "@/lib/seo";
import { PublicProfile, type PublicProfileData } from "@/components/public-pages";
export const dynamic = "force-dynamic";
const loadProfile = cache(async (value: string) => {
  let segment: string;
  try {
    segment = decodeURIComponent(value);
  } catch {
    notFound();
  }
  if (!/^@[a-z0-9_]{3,24}$/.test(segment)) notFound();
  try {
    return await getPublicProfile(segment.slice(1));
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
});
export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const { profile } = await loadProfile(handle);
  return {
    title: profile.displayName,
    description: profile.bio || undefined,
    alternates: { canonical: `/@${profile.handle}` },
    openGraph: {
      title: `${profile.displayName} · Ruvora Link`,
      description: profile.bio || undefined,
      url: `/@${profile.handle}`,
      images: [{ url: `/share-card/profile/${profile.handle}`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: profile.displayName,
      description: profile.bio || undefined,
      images: [`/share-card/profile/${profile.handle}`],
    },
  };
}
export default async function Profile({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const data = await loadProfile(handle);
  const serialized = JSON.parse(
    JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  ) as PublicProfileData;
  const origin = publicSiteOrigin();
  const sameAs = Array.isArray(serialized.profile.socialLinks)
    ? serialized.profile.socialLinks.map((s) => s.url).filter(Boolean)
    : [];
  const jsonLd = buildProfileJsonLd({
    origin,
    handle: data.profile.handle || "",
    displayName: data.profile.displayName,
    bio: data.profile.bio,
    category: data.profile.category,
    sameAs,
  });
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PublicProfile data={serialized} canonicalUrl={`${origin}/@${data.profile.handle}`} />
    </>
  );
}
