import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/server/profiles";
import { AppError } from "@/server/errors";
import { publicSiteOrigin } from "@/lib/seo";
import type { PublicProfileData } from "@/components/public-pages";
import { PublicWebMediaKit } from "@/components/pass14-public";

export const dynamic = "force-dynamic";

const loadCreatorKit = cache(async (rawHandle: string) => {
  const clean = decodeURIComponent(rawHandle).replace(/^@/, "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(clean)) notFound();
  try {
    return await getPublicProfile(clean);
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
  const { profile } = await loadCreatorKit(handle);
  const origin = publicSiteOrigin();
  return {
    title: `${profile.displayName} (@${profile.handle}) · Media Kit`,
    description: profile.bio || `Official Ruvora Creator Media Kit for @${profile.handle}`,
    alternates: { canonical: `${origin}/media-kit/${profile.handle}` },
    openGraph: {
      title: `${profile.displayName} · Media Kit · Ruvora`,
      description: profile.bio || undefined,
      url: `${origin}/media-kit/${profile.handle}`,
      images: [{ url: `/share-card/profile/${profile.handle}`, width: 1200, height: 630 }],
    },
  };
}

export default async function WebMediaKitPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ access?: string }>;
}) {
  const { handle } = await params;
  const resolvedSearch = await searchParams;
  const accessToken =
    typeof resolvedSearch?.access === "string" ? resolvedSearch.access.trim() : undefined;
  const data = await loadCreatorKit(handle);
  const serialized = JSON.parse(
    JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  ) as PublicProfileData;
  const origin = publicSiteOrigin();
  const h = serialized.profile.handle;
  return (
    <PublicWebMediaKit
      data={serialized}
      canonicalProfileUrl={`${origin}/@${h}`}
      mediaKitUrl={`${origin}/media-kit/${h}`}
      accessToken={accessToken}
    />
  );
}
