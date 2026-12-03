import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { isDevelopment } from "@/server/environment";
import { getCreatorCampaignEntry } from "@/server/attribution";
import { AppError } from "@/server/errors";
import { messages } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default async function EmbedOfferPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; campaignId: string }>;
  searchParams: Promise<{ theme?: string }>;
}) {
  const [{ handle, campaignId }, sp] = await Promise.all([params, searchParams]);
  const cleanHandle = handle.replace(/^@/, "").toLowerCase();
  const now = new Date();

  const [creator, campaign] = await Promise.all([
    db.user.findUnique({
      where: { handle: cleanHandle },
      select: {
        id: true,
        handle: true,
        displayName: true,
        profileTheme: true,
        audienceStatus: true,
        suspended: true,
        isDemo: true,
      },
    }),
    db.campaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        name: true,
        description: true,
        objective: true,
        state: true,
        startAt: true,
        endAt: true,
        isDemo: true,
        creativeBrief: true,
        advertiser: { select: { displayName: true, suspended: true } },
      },
    }),
  ]);

  if (
    !creator ||
    !creator.handle ||
    creator.suspended ||
    (!isDevelopment() && creator.isDemo) ||
    !campaign ||
    campaign.state !== "ACTIVE" ||
    campaign.startAt > now ||
    campaign.endAt <= now ||
    campaign.advertiser.suspended ||
    (!isDevelopment() && campaign.isDemo)
  ) {
    notFound();
  }

  const promo = await db.promoCode.findUnique({
    where: { creatorId_campaignId: { creatorId: creator.id, campaignId: campaign.id } },
    select: { code: true, discountLabel: true, active: true },
  });
  let targetHref = `/offers/${campaign.id}`;
  try {
    const entry = await getCreatorCampaignEntry(creator.handle, campaign.id, "DIRECT");
    targetHref = entry.url;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const brief = campaign.creativeBrief as { headline?: string; cta?: string } | null;
  const rawTheme = (sp.theme || "").trim().toLowerCase();
  const isCompact = rawTheme === "compact";
  const theme =
    rawTheme === "champagne" || rawTheme === "obsidian"
      ? rawTheme
      : creator.profileTheme || "obsidian";

  return (
    <main className={`embed-shell${isCompact ? " embed-compact" : ""}`} data-theme={theme}>
      <article className="embed-card">
        <div className="embed-brand-row">
          <span className="embed-wordmark">ruvora</span>
          <span className="verified-badge">{m.p11EmbedPartnerDisclosure}</span>
        </div>
        <h1 className="embed-name">{campaign.name}</h1>
        <p className="embed-meta">
          @{creator.handle} · {campaign.advertiser.displayName} · {campaign.objective}
        </p>
        <p className="embed-bio">{brief?.headline || campaign.description}</p>
        {promo?.active && (
          <div className="promo-inline-pill">
            <span>{promo.discountLabel || campaign.name}</span>
            <code>{promo.code}</code>
          </div>
        )}
        <div className="embed-actions">
          <Link
            href={targetHref}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-small"
          >
            {brief?.cta || m.p11EmbedOpenOffer} ↗
          </Link>
          <Link
            href={`/@${creator.handle}`}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-small button-secondary"
          >
            @{creator.handle}
          </Link>
        </div>
      </article>
    </main>
  );
}
