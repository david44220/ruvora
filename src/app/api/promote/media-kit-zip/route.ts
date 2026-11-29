import { NextRequest } from "next/server";
import { clientIp, getCurrentUser, limitRate } from "@/server/auth";
import { db } from "@/server/db";
import { isDevelopment } from "@/server/environment";
import { AppError, assert } from "@/server/errors";
import { getCreatorCampaignEntry } from "@/server/attribution";
import { generateCampaignBriefPdf } from "@/server/pdf";
import { renderShareCard } from "@/server/share-card";
import { buildVideoScript } from "@/lib/video-scripts";
import { buildSocialPostTemplate } from "@/lib/social-channels";
import { buildZipArchive } from "@/lib/zip";
import type { CreativeBrief } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Authenticated 1-click full Creator Media Kit ZIP bundle (zero external zip deps).
 * Bundles Story 9:16 PNG + 3 Carousel 4:5 PNGs + EN/FR Scripts (.txt) + Campaign Brief (.pdf).
 * Strictly 0 EUR / 0 RU.
 */
export async function GET(request: NextRequest) {
  try {
    await limitRate("media-kit-zip-ip", clientIp(request), 12, 60);
    const user = await getCurrentUser();
    assert(user, "UNAUTHENTICATED", "Sign in to download a creator media kit.", 401);
    assert(
      user.handle && !user.suspended,
      "PROFILE_NOT_FOUND",
      "Configure your public profile handle first.",
      400,
    );

    const sp = request.nextUrl.searchParams;
    const campaignId = sp.get("campaignId")?.trim() ?? "";
    assert(
      campaignId.length >= 4 && campaignId.length <= 80,
      "CAMPAIGN_NOT_FOUND",
      "Campaign ID is required.",
      400,
    );
    const locale = sp.get("lang") === "en" ? "en" : "fr";

    const now = new Date();
    const campaign = await db.campaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        name: true,
        description: true,
        state: true,
        startAt: true,
        endAt: true,
        isDemo: true,
        creativeBrief: true,
      },
    });
    assert(
      campaign &&
        campaign.state === "ACTIVE" &&
        campaign.startAt <= now &&
        campaign.endAt > now &&
        (isDevelopment() || !campaign.isDemo),
      "CAMPAIGN_INACTIVE",
      "This campaign is not available for a media kit download.",
      404,
    );

    const promo = await db.promoCode.findUnique({
      where: { creatorId_campaignId: { creatorId: user.id, campaignId: campaign.id } },
      select: { code: true, discountLabel: true, active: true },
    });
    const activePromoCode = promo?.active ? promo.code : null;
    const discountLabel = promo?.active ? promo.discountLabel : null;

    const origin = process.env.APP_URL || "http://localhost:3000";
    let shareUrl = `${origin}/@${user.handle}`;
    try {
      const entry = await getCreatorCampaignEntry(user.handle, campaign.id, "INSTAGRAM_STORY");
      shareUrl = `${origin}${entry.url}`;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
    }

    const [storyRes, slide1Res, slide2Res, slide3Res, briefPdf] = await Promise.all([
      renderShareCard("promo", user.handle, locale, { format: "story", campaignId: campaign.id }),
      renderShareCard("carousel", user.handle, locale, {
        format: "portrait",
        campaignId: campaign.id,
        slide: "1",
      }),
      renderShareCard("carousel", user.handle, locale, {
        format: "portrait",
        campaignId: campaign.id,
        slide: "2",
      }),
      renderShareCard("carousel", user.handle, locale, {
        format: "portrait",
        campaignId: campaign.id,
        slide: "3",
      }),
      generateCampaignBriefPdf(campaign.id, user, locale),
    ]);

    const brief = (campaign.creativeBrief as CreativeBrief | null) ?? null;
    const scriptInput = {
      locale,
      campaignName: campaign.name,
      description: campaign.description,
      creatorHandle: user.handle,
      shareUrl,
      promoCode: activePromoCode,
      discountLabel,
      brief,
    } as const;
    const tiktok = buildVideoScript("TIKTOK_15S", scriptInput);
    const reels = buildVideoScript("REELS_30S", scriptInput);
    const shorts = buildVideoScript("YOUTUBE_SHORTS_30S", scriptInput);
    const caption = buildSocialPostTemplate({
      kind: "CAMPAIGN",
      locale,
      channel: "INSTAGRAM_STORY",
      url: shareUrl,
      creatorHandle: user.handle,
      campaignName: campaign.name,
      campaignDescription: campaign.description,
      headline: brief?.headline,
      talkingPoints: brief?.talkingPoints,
      hashtags: brief?.hashtags,
      cta: brief?.cta,
      disclosureNote: brief?.disclosureNote,
      suggestedHooks: brief?.suggestedHooks,
      promoCode: activePromoCode,
      discountLabel,
    });

    const scriptsText = [
      `RUVORA CREATOR MEDIA KIT — ${campaign.name}`,
      `Creator: @${user.handle}`,
      `Tracked Link: ${shareUrl}`,
      activePromoCode ? `Personal Promo Code: ${activePromoCode}` : "",
      `Mandatory Disclosure: ${caption.disclosure}`,
      "",
      "=== READY-TO-POST CAPTION ===",
      caption.caption,
      "",
      `=== TIKTOK 15S ===\n${tiktok.fullText}`,
      "",
      `=== INSTAGRAM REELS 30S ===\n${reels.fullText}`,
      "",
      `=== YOUTUBE SHORTS 30S ===\n${shorts.fullText}`,
      "",
    ]
      .filter((line) => line !== undefined)
      .join("\n");

    const entries: { name: string; data: Uint8Array }[] = [];
    if (storyRes.ok) {
      entries.push({
        name: "01-story-9x16.png",
        data: new Uint8Array(await storyRes.arrayBuffer()),
      });
    }
    if (slide1Res.ok) {
      entries.push({
        name: "02-carousel-slide1-4x5.png",
        data: new Uint8Array(await slide1Res.arrayBuffer()),
      });
    }
    if (slide2Res.ok) {
      entries.push({
        name: "03-carousel-slide2-4x5.png",
        data: new Uint8Array(await slide2Res.arrayBuffer()),
      });
    }
    if (slide3Res.ok) {
      entries.push({
        name: "04-carousel-slide3-4x5.png",
        data: new Uint8Array(await slide3Res.arrayBuffer()),
      });
    }
    entries.push({
      name: "05-scripts-sociaux.txt",
      data: new TextEncoder().encode(scriptsText),
    });
    entries.push({
      name: "06-brief-campagne.pdf",
      data: new Uint8Array(briefPdf.buffer),
    });

    const zipBytes = buildZipArchive(entries);
    const safeName =
      campaign.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "offer";

    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="ruvora-kit-${safeName}.zip"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return Response.json(
        { error: { code: error.code, message: error.message } },
        { status: error.status },
      );
    }
    return Response.json(
      { error: { code: "INTERNAL_ERROR", message: "Could not build media kit archive." } },
      { status: 500 },
    );
  }
}
