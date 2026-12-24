import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { appOrigin, isDevelopment } from "./environment";
import { AppError, assert } from "./errors";
import { getCreatorCampaignEntry } from "./attribution";
import { generateCampaignBriefPdf } from "./pdf";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { signCanonicalPayload } from "./security/ed25519";
import {
  canonicalizeJson,
  type CanonicalLedgerReceiptPayload,
  type SignedLedgerReceiptEnvelope,
} from "../lib/pass18";
import { buildBrandedQrCardSvg } from "../lib/pass17";
import { encodeQr } from "../lib/qr";
import { buildSocialPostTemplate } from "../lib/social-channels";
import { buildVideoScript } from "../lib/video-scripts";
import { buildZipArchive } from "../lib/zip";
import type { CreativeBrief } from "../lib/types";

const sha256Hex = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

// ============================================================================
// 1. Verifiable Double-Entry Zero-Sum Ledger Receipt (0 EUR / 0 RU, Zero IDOR)
// ============================================================================

const entryIdSchema = z.string().trim().min(4).max(128);

export async function exportVerifiableLedgerReceipt(
  actor: User,
  rawEntryId: string,
): Promise<{
  envelope: SignedLedgerReceiptEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  ed25519Signature: string;
  rawBodySha256: string;
}> {
  const entryId = entryIdSchema.parse(rawEntryId);
  const entry = await db.ledgerEntry.findUnique({
    where: { id: entryId },
    include: {
      account: { select: { id: true, kind: true, userId: true } },
      transaction: {
        include: {
          entries: {
            include: { account: { select: { id: true, kind: true } } },
            orderBy: { id: "asc" },
          },
        },
      },
    },
  });

  // Fail closed with 404 to prevent IDOR enumeration of other users' ledger entries.
  assert(entry, "RECEIPT_NOT_FOUND", "Ledger entry receipt is not available.", 404);

  const isDirectOwner =
    entry.account.userId === actor.id ||
    entry.accountId === `user:${actor.id}` ||
    entry.accountId === `advertiser:${actor.id}`;
  const isAdmin = actor.roles.includes("ADMIN");

  let isWorkspaceBillingMember = false;
  if (!isDirectOwner && !isAdmin && entry.account.userId) {
    try {
      await resolveAdvertiserWorkspace(actor, entry.account.userId, "BILLING");
      isWorkspaceBillingMember = true;
    } catch {
      isWorkspaceBillingMember = false;
    }
  }

  assert(
    isDirectOwner || isAdmin || isWorkspaceBillingMember,
    "RECEIPT_NOT_FOUND",
    "Ledger entry receipt is not available.",
    404,
  );

  const tx = entry.transaction;
  let totalDebitMinor = 0n;
  let totalCreditMinor = 0n;
  let netSum = 0n;

  const entriesSummary = tx.entries.map((leg, index) => {
    netSum += leg.amountMinor;
    if (leg.amountMinor < 0n) {
      totalDebitMinor += 0n - leg.amountMinor;
    } else {
      totalCreditMinor += leg.amountMinor;
    }
    return {
      index: index + 1,
      accountKind: leg.account.kind,
      signedAmountMinor: leg.amountMinor.toString(),
    };
  });

  assert(
    tx.entries.length >= 2 && netSum === 0n,
    "LEDGER_UNBALANCED",
    "Ledger transaction failed balanced integrity check.",
    500,
  );

  const simulated = isDevelopment() || tx.isDemo || actor.isDemo;
  const payload: CanonicalLedgerReceiptPayload = {
    schema: "ruvora.ledger_receipt.v1",
    environment: simulated ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    simulatedNotice: simulated
      ? "SIMULATED / DEVELOPMENT ACCOUNTING RECORD — Does not represent a live external bank or payment-provider transfer."
      : null,
    transactionId: tx.id,
    kind: tx.kind || "LEDGER_JOURNAL",
    description: tx.description || tx.kind || "Balanced ledger posting",
    reference: tx.referenceId ?? null,
    currency: "EUR",
    createdAt: tx.createdAt.toISOString(),
    entriesCount: tx.entries.length,
    totalDebitMinor: totalDebitMinor.toString(),
    totalCreditMinor: totalCreditMinor.toString(),
    netSumMinor: "0",
    balanced: true,
    actorEntry: {
      entryId: entry.id,
      accountKind: entry.account.kind,
      signedAmountMinor: entry.amountMinor.toString(),
    },
    entriesSummary,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  const envelope: SignedLedgerReceiptEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    rawFileNotice:
      "Verify offline at /economy using WebCrypto SHA-256 + Ed25519 over canonicalizeJson(payload) and SUM(entriesSummary.signedAmountMinor) == 0.",
  };

  const body = JSON.stringify(envelope, null, 2);
  const rawBodySha256 = sha256Hex(body);
  const safeTxSlug = tx.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "tx";

  return {
    envelope,
    body,
    filename: `ruvora-ledger-receipt-${safeTxSlug}.json`,
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    rawBodySha256,
  };
}

// ============================================================================
// 2. 1-Click Ready-to-Post Campaign Kit (.ZIP) with SHA-256 Manifest
// ============================================================================

const campaignIdSchema = z.string().trim().min(4).max(80);

export async function generateCampaignKitZip(
  rawCampaignId: string,
  actor: User | null,
  locale: "en" | "fr",
): Promise<{
  zipBytes: Uint8Array;
  filename: string;
  manifestSha256: string;
}> {
  const campaignId = campaignIdSchema.parse(rawCampaignId);
  const now = new Date();
  const dev = isDevelopment();

  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      advertiser: { select: { displayName: true, suspended: true, economicHold: true } },
    },
  });

  assert(
    campaign &&
      campaign.state === "ACTIVE" &&
      campaign.startAt <= now &&
      campaign.endAt > now &&
      !campaign.advertiser.suspended &&
      !campaign.advertiser.economicHold &&
      (dev || !campaign.isDemo),
    "CAMPAIGN_INACTIVE",
    "This campaign offer is unavailable for a Campaign Kit download.",
    404,
  );

  const escrowAgg = await db.ledgerEntry.aggregate({
    where: { accountId: `campaign:${campaign.id}` },
    _sum: { amountMinor: true },
  });
  const remaining = escrowAgg._sum.amountMinor ?? 0n;
  assert(
    remaining >= campaign.unitCostMinor,
    "INSUFFICIENT_FUNDS",
    "This campaign currently has no funded capacity remaining.",
    404,
  );

  const origin = appOrigin();
  let targetUrl = `${origin}/offers/${encodeURIComponent(campaign.id)}`;
  let creatorHandle: string | null = null;
  let activePromoCode: string | null = null;
  let discountLabel: string | null = null;

  if (actor && actor.handle && !actor.suspended && !actor.economicHold) {
    creatorHandle = actor.handle;
    const promo = await db.promoCode.findUnique({
      where: { creatorId_campaignId: { creatorId: actor.id, campaignId: campaign.id } },
      select: { code: true, discountLabel: true, active: true },
    });
    if (promo?.active) {
      activePromoCode = promo.code;
      discountLabel = promo.discountLabel;
    }
    try {
      const entry = await getCreatorCampaignEntry(actor.handle, campaign.id, "INSTAGRAM_STORY");
      targetUrl = `${origin}${entry.url}`;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
    }
  }

  // 1. Official %PDF-1.4 Brief (reuses src/server/pdf.ts — zero duplicated PDF logic)
  const briefPdf = await generateCampaignBriefPdf(campaign.id, actor, locale);
  const pdfBytes = new Uint8Array(briefPdf.buffer);

  // 2. 3 Short-Form Video Scripts + 3 Caption Angles
  const brief = (campaign.creativeBrief as CreativeBrief | null) ?? null;
  const scriptInput = {
    locale,
    campaignName: campaign.name,
    description: campaign.description,
    creatorHandle,
    shareUrl: targetUrl,
    promoCode: activePromoCode,
    discountLabel,
    brief,
  } as const;

  const tiktok = buildVideoScript("TIKTOK_15S", scriptInput);
  const reels = buildVideoScript("REELS_30S", scriptInput);
  const shorts = buildVideoScript("YOUTUBE_SHORTS_30S", scriptInput);

  const angles = (["STORYTELLING", "PROOF", "QUICK_DEAL"] as const).map((angle) => ({
    angle,
    tpl: buildSocialPostTemplate({
      kind: "CAMPAIGN",
      locale,
      channel: "INSTAGRAM_STORY",
      angle,
      url: targetUrl,
      creatorHandle,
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
    }),
  }));

  const scriptsContent = [
    `RUVORA CAMPAIGN KIT — ${campaign.name}`,
    `Advertiser: ${campaign.advertiser.displayName}`,
    creatorHandle ? `Creator Handle: @${creatorHandle}` : "Mode: Public Offer Kit",
    `Link: ${targetUrl}`,
    activePromoCode ? `Promo Code: ${activePromoCode}` : null,
    "",
    ...angles.flatMap((a) => [`=== SOCIAL CAPTION (${a.angle}) ===`, a.tpl.caption, ""]),
    "=== TIKTOK 15S VIDEO SCRIPT ===",
    tiktok.fullText,
    "",
    "=== INSTAGRAM REELS 30S VIDEO SCRIPT ===",
    reels.fullText,
    "",
    "=== YOUTUBE SHORTS 30S VIDEO SCRIPT ===",
    shorts.fullText,
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const scriptsBytes = new TextEncoder().encode(scriptsContent);

  // 3. Mandatory Commercial Disclosure Guide (FR ARPP Loi 2023-451 / EU / FTC)
  const disclosureContent =
    locale === "fr"
      ? [
          "RUVORA — GUIDE DE CONFORMITÉ & MENTION COMMERCIALE OBLIGATOIRE",
          `Campagne : ${campaign.name} (${campaign.advertiser.displayName})`,
          "",
          "1. France (Loi n° 2023-451 & recommandations ARPP) :",
          '   Affichez clairement et dès le début : "Collaboration commerciale" ou "Publicité" (#pub / #partenariat).',
          "2. Union européenne & international (DSA / FTC) :",
          '   Activez le label natif "Partenariat rémunéré" de la plateforme ET conservez #ad / #sponsored visible sans clic sur "voir plus".',
          brief?.disclosureNote ? `3. Note spécifique annonceur : ${brief.disclosureNote}` : null,
          "",
          "Rappel Ruvora : les visites et partages génèrent uniquement de la télémétrie (0 € / 0 RU).",
        ]
          .filter((l): l is string => l !== null)
          .join("\n")
      : [
          "RUVORA — MANDATORY COMMERCIAL DISCLOSURE GUIDE",
          `Campaign: ${campaign.name} (${campaign.advertiser.displayName})`,
          "",
          "1. US FTC & Global Endorsement Guides:",
          '   Place a clear, unambiguous disclosure at the very top: "Paid partnership" or "#ad" / "#sponsored".',
          "2. France & European Union (Law 2023-451 / ARPP):",
          '   Explicitly display "Collaboration commerciale" or "Publicité" visibly before any truncation.',
          brief?.disclosureNote ? `3. Advertiser specific note: ${brief.disclosureNote}` : null,
          "",
          "Ruvora reminder: link clicks and shares create telemetry only (0 EUR / 0 RU).",
        ]
          .filter((l): l is string => l !== null)
          .join("\n");
  const disclosureBytes = new TextEncoder().encode(disclosureContent);

  // 4. Branded Luxury Warm Futurism Vector QR Card (.SVG)
  const qr = encodeQr(targetUrl);
  const qrSvgString = buildBrandedQrCardSvg({
    qrViewBox: qr.viewBox,
    qrSvgPath: qr.svgPath,
    title: campaign.name,
    subtitleUrl: targetUrl,
    badgeText: creatorHandle ? `@${creatorHandle.toUpperCase()}` : "RUVORA OFFER",
  });
  const qrBytes = new TextEncoder().encode(qrSvgString);

  // 5. Canonical SHA-256 Manifest (.json) — directly verifiable on /economy
  const simulated = dev || campaign.isDemo;
  const manifest = {
    schema: "ruvora.campaign_kit_manifest.v1" as const,
    environment: simulated ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    campaignId: campaign.id,
    campaignName: campaign.name,
    creatorHandle,
    generatedAt: now.toISOString(),
    economicEffect: "NONE_0_EUR_0_RU",
    files: [
      { name: "01-brief.pdf", bytes: pdfBytes.byteLength, sha256: sha256Hex(pdfBytes) },
      {
        name: "02-scripts-angles.txt",
        bytes: scriptsBytes.byteLength,
        sha256: sha256Hex(scriptsBytes),
      },
      {
        name: "03-disclosure.txt",
        bytes: disclosureBytes.byteLength,
        sha256: sha256Hex(disclosureBytes),
      },
      { name: "04-qr-offer.svg", bytes: qrBytes.byteLength, sha256: sha256Hex(qrBytes) },
    ],
  };
  const manifestSha256 = sha256Hex(canonicalizeJson(manifest));
  const manifestEnvelope = JSON.stringify(
    {
      manifest,
      manifestSha256,
    },
    null,
    2,
  );
  const manifestBytes = new TextEncoder().encode(manifestEnvelope);

  const zipBytes = buildZipArchive([
    { name: "01-brief.pdf", data: pdfBytes },
    { name: "02-scripts-angles.txt", data: scriptsBytes },
    { name: "03-disclosure.txt", data: disclosureBytes },
    { name: "04-qr-offer.svg", data: qrBytes },
    { name: "05-manifest.json", data: manifestBytes },
  ]);

  const safeSlug =
    campaign.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "campaign";

  return {
    zipBytes,
    filename: `ruvora-campaign-kit-${safeSlug}.zip`,
    manifestSha256,
  };
}
