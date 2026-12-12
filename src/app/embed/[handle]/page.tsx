import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/server/profiles";
import { messages } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default async function EmbedProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ theme?: string; limit?: string; packs?: string }>;
}) {
  const [{ handle }, sp] = await Promise.all([params, searchParams]);
  const cleanHandle = handle.replace(/^@/, "").toLowerCase();
  let data: Awaited<ReturnType<typeof getPublicProfile>>;
  try {
    data = await getPublicProfile(cleanHandle);
  } catch {
    notFound();
  }
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const { profile, opportunities, collections } = data;

  const requestedTheme = sp.theme?.trim().toLowerCase();
  const theme =
    requestedTheme === "obsidian" || requestedTheme === "champagne" || requestedTheme === "light"
      ? requestedTheme
      : profile.profileTheme || "obsidian";

  const parsedLimit = sp.limit !== undefined && /^[0-3]$/.test(sp.limit) ? Number(sp.limit) : 1;
  const visibleOffers = opportunities.slice(0, parsedLimit);
  const showPacks = sp.packs === "1" && collections.length > 0;

  return (
    <main className="embed-shell" data-theme={theme}>
      <article className="embed-card">
        <div className="embed-brand-row">
          <span className="embed-wordmark">ruvora</span>
          {profile.audienceStatus === "VERIFIED" && (
            <span className="verified-badge">✓ {m.p4AudienceVerifiedBadge}</span>
          )}
        </div>
        <h1 className="embed-name">{profile.displayName}</h1>
        <p className="embed-meta">
          @{profile.handle}
          {profile.category ? ` · ${profile.category}` : ""}
          {profile.city ? ` · ${profile.city}` : ""}
          {profile.followers >= 10
            ? ` · ${profile.followers.toLocaleString(locale)} ${m.p5FollowersUnit}`
            : ""}
        </p>
        {profile.bio && <p className="embed-bio">{profile.bio}</p>}

        {visibleOffers.length > 0 && (
          <div className="embed-offers-list">
            {visibleOffers.map((offer) => (
              <div className="promo-inline-pill" key={offer.id}>
                <span>{offer.name}</span>
                {offer.promoCode ? <code>{offer.promoCode}</code> : <small>↗</small>}
              </div>
            ))}
          </div>
        )}

        <div className="embed-actions">
          <Link
            href={`/@${profile.handle}`}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-small"
          >
            {m.p5EmbedVisitProfile} ↗
          </Link>
          {showPacks && collections[0] && (
            <Link
              href={collections[0].url}
              target="_blank"
              rel="noopener noreferrer"
              className="button button-small button-secondary"
            >
              {collections[0].title} ({collections[0].itemCount}) ↗
            </Link>
          )}
          {data.referralEntry && (
            <Link
              href={data.referralEntry.url}
              target="_blank"
              rel="noopener noreferrer"
              className="button button-small button-secondary"
            >
              {m.p6EmbedJoinCta}
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
