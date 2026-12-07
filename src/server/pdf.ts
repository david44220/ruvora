import type { User } from "@prisma/client";
import { db } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { resolveAdvertiserWorkspace } from "./workspaces";

/**
 * Pure zero-dependency PDF 1.4 document generator (Type1 Helvetica / Helvetica-Bold).
 * Produces compact, spec-compliant, printable invoices and creator statements
 * without adding external PDF/browser supply-chain dependencies.
 */
function pdfEscape(text: string): string {
  // Normalize accented Latin characters cleanly to WinAnsi-safe ASCII/Latin-1 bytes
  const clean = text
    .replace(/[\r\n\t]+/g, " ")
    .replace(/€/g, "EUR")
    .replace(/—|–/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "?");
  return clean.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export type PdfLine = {
  text: string;
  size?: number;
  bold?: boolean;
  gapBefore?: number;
};

export function buildPdfDocument(title: string, lines: PdfLine[]): Buffer {
  const ops: string[] = [];
  let y = 790;
  const pageWidth = 595;
  const left = 48;

  // Header band
  ops.push("0.043 0.039 0.035 rg");
  ops.push(`0 755 ${pageWidth} 87 re f`);
  ops.push("0.929 0.741 0.537 rg");
  ops.push(`BT /F2 20 Tf ${left} 800 Td (${pdfEscape("RUVORA")}) Tj ET`);
  ops.push("0.957 0.941 0.910 rg");
  ops.push(`BT /F1 11 Tf ${left} 778 Td (${pdfEscape(title)}) Tj ET`);

  y = 725;
  ops.push("0.10 0.10 0.10 rg");

  for (const line of lines) {
    const size = line.size ?? 10;
    y -= line.gapBefore ?? 0;
    if (y < 60) break;
    const font = line.bold ? "/F2" : "/F1";
    ops.push(`BT ${font} ${size} Tf ${left} ${y} Td (${pdfEscape(line.text)}) Tj ET`);
    y -= size + 6;
  }

  // Footer divider
  ops.push("0.82 0.78 0.72 RG 0.5 w 48 48 m 547 48 l S");
  ops.push("0.42 0.40 0.38 rg");
  ops.push(
    `BT /F1 8 Tf ${left} 34 Td (${pdfEscape("Ruvora Platform - Append-only EUR subledger statement - Generated " + new Date().toISOString())}) Tj ET`,
  );

  const streamContent = ops.join("\n");
  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj",
    `6 0 obj << /Length ${Buffer.byteLength(streamContent, "utf8")} >> stream\n${streamContent}\nendstream endobj`,
  ];

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteLen = Buffer.byteLength(chunks[0]!, "utf8");
  for (const obj of objects) {
    offsets.push(byteLen);
    const entry = `${obj}\n`;
    chunks.push(entry);
    byteLen += Buffer.byteLength(entry, "utf8");
  }
  const xrefStart = byteLen;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  return Buffer.from(chunks.join(""), "utf8");
}

function parsePeriodRange(period: string): { start: Date; end: Date; label: string } {
  assert(
    /^\d{4}-(0[1-9]|1[0-2])$/.test(period),
    "INVALID_PERIOD",
    "Period must follow YYYY-MM format.",
    400,
  );
  const [y, m] = period.split("-").map(Number) as [number, number];
  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, 0, 0, 0));
  return { start, end, label: period };
}

function formatMinorEur(minor: bigint): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const euros = abs / 100n;
  const cents = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${euros}.${cents} EUR`;
}

export async function generateAdvertiserInvoicePdf(
  user: User,
  period: string,
  workspaceId?: string,
) {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "BILLING");
  const { start, end, label } = parsePeriodRange(period);
  const owner = await db.user.findUniqueOrThrow({
    where: { id: ctx.ownerId },
    select: {
      id: true,
      displayName: true,
      email: true,
      billingEntityName: true,
      vatNumber: true,
      country: true,
    },
  });

  const campaigns = await db.campaign.findMany({
    where: { advertiserId: owner.id },
    select: { id: true, name: true },
  });
  const campaignIds = campaigns.map((c) => c.id);

  const [deposits, validatedActivities] = await Promise.all([
    db.paymentOperation.findMany({
      where: {
        userId: owner.id,
        kind: "ADVERTISER_DEPOSIT",
        state: "SETTLED",
        createdAt: { gte: start, lt: end },
      },
      orderBy: { createdAt: "asc" },
    }),
    campaignIds.length
      ? db.activity.findMany({
          where: {
            campaignId: { in: campaignIds },
            state: "VALIDATED",
            validatedAt: { gte: start, lt: end },
          },
          include: { campaign: { select: { name: true } } },
          orderBy: { validatedAt: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const totalDeposits = deposits.reduce((sum, d) => sum + d.amountMinor, 0n);
  const totalValidatedSpend = validatedActivities.reduce((sum, a) => sum + a.billableMinor, 0n);
  const invoiceNumber = `RUV-ADV-${label.replace("-", "")}-${owner.id.slice(-6).toUpperCase()}`;

  const lines: PdfLine[] = [];
  if (isDevelopment()) {
    lines.push({
      text: "DEVELOPMENT SIMULATION - NOT A STATUTORY TAX INVOICE",
      size: 11,
      bold: true,
    });
  }
  lines.push(
    { text: `Statement / Invoice Number: ${invoiceNumber}`, size: 12, bold: true, gapBefore: 8 },
    {
      text: `Billing Period: ${label} (${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)})`,
    },
    { text: `Advertiser Entity: ${owner.billingEntityName || owner.displayName}` },
    { text: `Contact Email: ${owner.email}${owner.country ? ` | Country: ${owner.country}` : ""}` },
    { text: `VAT / SIRET: ${owner.vatNumber || "Not provided"}` },
    { text: "Summary (Exact EUR Subledger)", size: 12, bold: true, gapBefore: 12 },
    {
      text: `Settled Deposits in Period: ${formatMinorEur(totalDeposits)} (${deposits.length} operation(s))`,
    },
    {
      text: `Validated Campaign Spend:   ${formatMinorEur(totalValidatedSpend)} (${validatedActivities.length} action(s))`,
    },
    { text: "Campaign Spend Breakdown", size: 11, bold: true, gapBefore: 10 },
  );

  const byCampaign = new Map<string, { name: string; count: number; minor: bigint }>();
  for (const act of validatedActivities) {
    const row = byCampaign.get(act.campaignId) ?? { name: act.campaign.name, count: 0, minor: 0n };
    row.count += 1;
    row.minor += act.billableMinor;
    byCampaign.set(act.campaignId, row);
  }
  if (byCampaign.size === 0) {
    lines.push({ text: "No validated billable deliveries recorded during this period." });
  } else {
    for (const row of byCampaign.values()) {
      lines.push({
        text: `- ${row.name.slice(0, 48)}: ${row.count} validated action(s) = ${formatMinorEur(row.minor)}`,
      });
    }
  }

  return {
    filename: `${invoiceNumber}.pdf`,
    buffer: buildPdfDocument(`Advertiser Billing Statement ${label}`, lines),
  };
}

export async function generateCreatorStatementPdf(user: User, period: string) {
  const { start, end, label } = parsePeriodRange(period);
  const accountId = `user:${user.id}`;
  const entries = await db.ledgerEntry.findMany({
    where: {
      accountId,
      transaction: { createdAt: { gte: start, lt: end } },
    },
    include: { transaction: true },
    orderBy: { transaction: { createdAt: "asc" } },
    take: 40,
  });

  const credits = entries.filter((e) => e.amountMinor > 0n).reduce((s, e) => s + e.amountMinor, 0n);
  const debits = entries.filter((e) => e.amountMinor < 0n).reduce((s, e) => s + -e.amountMinor, 0n);
  const net = credits - debits;
  const statementId = `RUV-CRE-${label.replace("-", "")}-${user.id.slice(-6).toUpperCase()}`;

  const lines: PdfLine[] = [];
  if (isDevelopment()) {
    lines.push({
      text: "DEVELOPMENT SIMULATION - NOT AN OFFICIAL TAX CERTIFICATE",
      size: 11,
      bold: true,
    });
  }
  lines.push(
    { text: `Creator Earnings Statement: ${statementId}`, size: 12, bold: true, gapBefore: 8 },
    {
      text: `Period: ${label} (${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)})`,
    },
    {
      text: `Account Holder: ${user.billingEntityName || user.displayName}${user.handle ? ` (@${user.handle})` : ""}`,
    },
    { text: `Tax / VAT ID: ${user.vatNumber || "Not provided"}` },
    { text: "Ledger Totals (Exact EUR Minor Units)", size: 12, bold: true, gapBefore: 12 },
    { text: `Distributions & Prize Credits: +${formatMinorEur(credits)}` },
    { text: `Payout Reservations / Debits:  -${formatMinorEur(debits)}` },
    { text: `Net Movement in Period:        ${formatMinorEur(net)}`, bold: true },
    { text: "Ledger Journal Entries", size: 11, bold: true, gapBefore: 10 },
  );

  if (entries.length === 0) {
    lines.push({ text: "No monetary ledger entries posted during this period." });
  } else {
    for (const entry of entries.slice(0, 28)) {
      lines.push({
        text: `${entry.transaction.createdAt.toISOString().slice(0, 10)} | ${entry.transaction.kind} | ${formatMinorEur(entry.amountMinor)}`,
        size: 9,
      });
    }
  }

  return {
    filename: `${statementId}.pdf`,
    buffer: buildPdfDocument(`Creator Earnings Statement ${label}`, lines),
  };
}

export async function generateCreatorMediaKitPdf(handle: string) {
  const normalized = handle.trim().toLowerCase().replace(/^@/, "");
  assert(
    /^[a-z0-9_]{3,24}$/.test(normalized),
    "PROFILE_NOT_FOUND",
    "This creator profile is not available.",
    404,
  );
  const user = await db.user.findUnique({
    where: { handle: normalized },
    select: {
      id: true,
      displayName: true,
      handle: true,
      bio: true,
      category: true,
      city: true,
      country: true,
      followers: true,
      audienceStatus: true,
      audienceVerifiedPlatform: true,
      audienceVerifiedAt: true,
      socialLinks: true,
      serviceOffers: true,
      isDemo: true,
      suspended: true,
      economicHold: true,
      createdAt: true,
    },
  });
  assert(
    user && !user.suspended && !user.economicHold && (isDevelopment() || !user.isDemo),
    "PROFILE_NOT_FOUND",
    "This creator profile is not available.",
    404,
  );

  const [validatedActions, attributedSessions, showcaseItems, activityXp, questXp] =
    await Promise.all([
      db.activity.count({ where: { creatorId: user.id, state: "VALIDATED" } }),
      db.growthEvent.count({ where: { creatorId: user.id, type: "ATTRIBUTED_SESSION" } }),
      db.creatorShowcaseItem.findMany({
        where: {
          creatorId: user.id,
          pinned: true,
          campaign: { state: "ACTIVE", ...(isDevelopment() ? {} : { isDemo: false }) },
        },
        include: { campaign: { select: { name: true, objective: true } } },
        orderBy: [{ sortOrder: "asc" }],
        take: 6,
      }),
      db.xpEntry.aggregate({ where: { userId: user.id }, _sum: { amount: true } }),
      db.questClaim.aggregate({ where: { userId: user.id }, _sum: { xpAwarded: true } }),
    ]);

  const rejectedActions = await db.activity.count({
    where: { creatorId: user.id, state: "REJECTED" },
  });
  const totalReviewed = validatedActions + rejectedActions;
  const reliabilityScore =
    totalReviewed === 0
      ? 75
      : Math.max(0, Math.min(100, Math.round((validatedActions / totalReviewed) * 100)));
  const trustTier =
    validatedActions >= 20 && reliabilityScore >= 90
      ? "AMBASSADOR"
      : validatedActions >= 3 && reliabilityScore >= 75
        ? "TRUSTED"
        : "EXPLORER";

  const totalXp = (activityXp._sum.amount ?? 0) + (questXp._sum.xpAwarded ?? 0);
  const level = Math.floor(Math.sqrt(Math.max(0, totalXp) / 100)) + 1;
  const siteBase = (
    process.env.PUBLIC_SITE_URL ||
    process.env.APP_URL ||
    "https://ruvora.com"
  ).replace(/\/+$/, "");
  const profileUrl = `${siteBase}/@${user.handle}`;

  const socials = Array.isArray(user.socialLinks)
    ? (user.socialLinks as { platform?: string; followers?: number; url?: string }[]).filter(
        (s) => s && typeof s.platform === "string",
      )
    : [];

  const lines: PdfLine[] = [];
  if (isDevelopment() || user.isDemo) {
    lines.push({
      text: "DEVELOPMENT PROFILE - DEMONSTRATION MEDIA KIT",
      size: 11,
      bold: true,
    });
  }
  lines.push(
    { text: `${user.displayName} (@${user.handle})`, size: 15, bold: true, gapBefore: 6 },
    {
      text: `Category: ${user.category} | Location: ${[user.city, user.country].filter(Boolean).join(", ") || "Global"}`,
      size: 10,
    },
    { text: `Public Ruvora Link: ${profileUrl}`, size: 10, bold: true },
  );
  if (user.bio) {
    lines.push({ text: `Bio: ${user.bio.slice(0, 140)}`, size: 9, gapBefore: 4 });
  }

  lines.push(
    { text: "Audience & Trust Credentials", size: 12, bold: true, gapBefore: 12 },
    {
      text: `Declared / Verified Reach: ${user.followers.toLocaleString("en-US")} followers (${user.audienceStatus === "VERIFIED" ? `VERIFIED via ${user.audienceVerifiedPlatform || "bio challenge"}` : "SELF-DECLARED"})`,
    },
    {
      text: `Ruvora Trust Tier: ${trustTier} | Reliability Score: ${reliabilityScore}/100 | Level ${level} (${totalXp} XP)`,
    },
    {
      text: `Verified Platform Activity: ${attributedSessions} attributed session(s) | ${validatedActions} independently validated action(s)`,
    },
    { text: "Connected Social Channels", size: 12, bold: true, gapBefore: 12 },
  );

  if (socials.length === 0) {
    lines.push({ text: "No public social links listed yet." });
  } else {
    for (const s of socials.slice(0, 8)) {
      lines.push({
        text: `- ${s.platform}: ${(s.followers ?? 0).toLocaleString("en-US")} followers (${(s.url ?? "").slice(0, 62)})`,
        size: 9,
      });
    }
  }

  const rateCard = Array.isArray(user.serviceOffers)
    ? (
        user.serviceOffers as {
          title?: string;
          platform?: string;
          turnaroundDays?: number;
          indicativePriceLabel?: string;
        }[]
      ).filter((o) => o && typeof o.title === "string")
    : [];
  if (rateCard.length > 0) {
    lines.push({
      text: "Indicative Collaboration Formats (Declarative Rate Card)",
      size: 12,
      bold: true,
      gapBefore: 12,
    });
    for (const item of rateCard.slice(0, 6)) {
      lines.push({
        text: `- ${String(item.title).slice(0, 48)} [${String(item.platform ?? "Multi")}] | ${item.turnaroundDays ?? 5}d | ${String(item.indicativePriceLabel ?? "On quote")}`,
        size: 9,
      });
    }
  }

  lines.push({ text: "Active Curated Showcase Collections", size: 12, bold: true, gapBefore: 12 });
  if (showcaseItems.length === 0) {
    lines.push({ text: "No active campaigns currently pinned on public showcase." });
  } else {
    for (const item of showcaseItems) {
      lines.push({
        text: `- [${item.collectionName}] ${item.campaign.name.slice(0, 46)} (${item.campaign.objective})`,
        size: 9,
      });
    }
  }

  lines.push(
    { text: "Partnership & Compliance Note", size: 11, bold: true, gapBefore: 14 },
    {
      text: "All Ruvora creator collaborations use transparent partner disclosures (#ad / #collaboration),",
      size: 9,
    },
    {
      text: "server-issued attribution links (/go/[slug]), and independent validation. No guaranteed ROI or earnings.",
      size: 9,
    },
  );

  return {
    filename: `ruvora-mediakit-${user.handle}.pdf`,
    buffer: buildPdfDocument(`Creator Media Kit - @${user.handle}`, lines),
  };
}

/**
 * Generates a printable 1-page Creative Brief & Brand Pack PDF 1.4 for an active campaign
 * (or any campaign owned by the authenticated advertiser/workspace/admin).
 * Strictly excludes internal advertiser balances, escrow figures, and private review notes.
 */
export async function generateCampaignBriefPdf(
  campaignId: string,
  requester: User | null,
  locale: "en" | "fr" = "en",
): Promise<{ filename: string; buffer: Buffer }> {
  const dev = isDevelopment();
  const now = new Date();
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: { advertiser: { select: { id: true, displayName: true } } },
  });

  const isOwnerOrAdmin = Boolean(
    requester &&
    campaign &&
    (requester.roles.includes("ADMIN") || requester.id === campaign.advertiserId),
  );
  const isPublicActive = Boolean(
    campaign &&
    campaign.state === "ACTIVE" &&
    campaign.startAt <= now &&
    campaign.endAt > now &&
    (dev || !campaign.isDemo),
  );

  assert(
    campaign && (isPublicActive || isOwnerOrAdmin),
    "CAMPAIGN_INACTIVE",
    "This campaign brief is unavailable.",
    404,
  );

  const raw = (campaign.creativeBrief as Record<string, unknown> | null) ?? {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const arr = (v: unknown) =>
    Array.isArray(v)
      ? v
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim())
      : [];

  const headline = str(raw.headline);
  const talkingPoints = arr(raw.talkingPoints);
  const hashtags = arr(raw.hashtags);
  const cta = str(raw.cta);
  const disclosureNote = str(raw.disclosureNote);
  const suggestedHooks = arr(raw.suggestedHooks);
  const dos = arr(raw.dos);
  const donts = arr(raw.donts);
  const brandTone = str(raw.brandTone);
  const colorPalette = arr(raw.colorPalette).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c));
  const assetUrls = arr(raw.assetUrls);

  const isFr = locale === "fr";
  const lines: PdfLine[] = [];
  if (dev || campaign.isDemo) {
    lines.push({
      text: isFr
        ? "CAMPAGNE DE DEMONSTRATION - ENVIRONNEMENT DE DEVELOPPEMENT"
        : "DEVELOPMENT CAMPAIGN - DEMONSTRATION CREATIVE BRIEF",
      size: 10,
      bold: true,
    });
  }
  lines.push(
    { text: campaign.name, size: 15, bold: true, gapBefore: 6 },
    {
      text: `${isFr ? "Annonceur" : "Advertiser"}: ${campaign.advertiser.displayName} | ${isFr ? "Objectif" : "Objective"}: ${campaign.objective} | Mode: ${campaign.deliveryMode}`,
      size: 10,
    },
  );
  if (headline) {
    lines.push({
      text: `${isFr ? "Angle principal" : "Headline"}: ${headline.slice(0, 120)}`,
      size: 10,
      bold: true,
      gapBefore: 6,
    });
  }
  if (campaign.description) {
    lines.push({ text: campaign.description.slice(0, 150), size: 9, gapBefore: 3 });
  }
  if (brandTone || colorPalette.length > 0) {
    lines.push({
      text: isFr ? "Identite & Tonalite" : "Brand Voice & Palette",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    if (brandTone) lines.push({ text: `${isFr ? "Tonalite" : "Tone"}: ${brandTone}`, size: 9 });
    if (colorPalette.length > 0) {
      lines.push({
        text: `${isFr ? "Palette" : "Palette"}: ${colorPalette.join("  ")}`,
        size: 9,
      });
    }
  }
  if (talkingPoints.length > 0) {
    lines.push({
      text: isFr ? "Points cles a mentionner" : "Key Talking Points",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    for (const pt of talkingPoints.slice(0, 5)) {
      lines.push({ text: `- ${pt.slice(0, 110)}`, size: 9 });
    }
  }
  if (suggestedHooks.length > 0) {
    lines.push({
      text: isFr ? "Accroches suggerees (Story / Reels / TikTok)" : "Suggested Hooks",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    for (const hk of suggestedHooks.slice(0, 3)) {
      lines.push({ text: `- "${hk.slice(0, 108)}"`, size: 9 });
    }
  }
  if (dos.length > 0) {
    lines.push({
      text: isFr ? "A faire (Do's)" : "Recommended (Do's)",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    for (const item of dos.slice(0, 4)) {
      lines.push({ text: `[+] ${item.slice(0, 108)}`, size: 9 });
    }
  }
  if (donts.length > 0) {
    lines.push({
      text: isFr ? "A eviter (Don'ts)" : "Avoid (Don'ts)",
      size: 11,
      bold: true,
      gapBefore: 8,
    });
    for (const item of donts.slice(0, 4)) {
      lines.push({ text: `[-] ${item.slice(0, 108)}`, size: 9 });
    }
  }
  if (cta || hashtags.length > 0 || disclosureNote) {
    lines.push({
      text: isFr ? "Appel a l'action & Transparence commerciale" : "CTA & Commercial Disclosure",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    if (cta) lines.push({ text: `CTA: ${cta}`, size: 9 });
    if (hashtags.length > 0) lines.push({ text: `Hashtags: ${hashtags.join(" ")}`, size: 9 });
    lines.push({
      text: `${isFr ? "Mention obligatoire" : "Required disclosure"}: ${disclosureNote || (isFr ? "#collaboration #lienpartenaire" : "#ad #partnerlink")}`,
      size: 9,
      bold: true,
    });
  }
  if (assetUrls.length > 0) {
    lines.push({
      text: isFr ? "Ressources approuvees" : "Approved Asset URLs",
      size: 11,
      bold: true,
      gapBefore: 8,
    });
    for (const u of assetUrls.slice(0, 4)) {
      lines.push({ text: `- ${u.slice(0, 92)}`, size: 8 });
    }
  }

  lines.push({
    text: isFr
      ? "Conformite Ruvora : attribution via /go/[slug] uniquement, validation independante, aucune garantie de gains."
      : "Ruvora Compliance: server-tracked /go/[slug] attribution only, independent validation, no guaranteed income.",
    size: 8,
    gapBefore: 12,
  });

  const safeSlug =
    campaign.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || campaign.id.slice(0, 12);

  return {
    filename: `ruvora-brief-${safeSlug}.pdf`,
    buffer: buildPdfDocument(
      `${isFr ? "Brief Creatif" : "Creative Brief"} - ${campaign.name.slice(0, 48)}`,
      lines,
    ),
  };
}

/**
 * Generates a client-ready Executive Campaign Report PDF 1.4 scoped to the campaign's advertiser workspace.
 * Aggregates exact bigint EUR spend/escrow, eCPC/CPA, top performing creators, A/B variants,
 * social channels, and promo code redemptions with zero external PDF dependencies.
 */
export async function generateCampaignExecutiveReportPdf(
  user: User,
  campaignId: string,
  locale: "en" | "fr" = "en",
  workspaceId?: string,
): Promise<{ filename: string; buffer: Buffer }> {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      advertiser: { select: { displayName: true, billingEntityName: true, handle: true } },
    },
  });
  assert(
    campaign && (campaign.advertiserId === ctx.ownerId || user.roles.includes("ADMIN")),
    "CAMPAIGN_NOT_FOUND",
    "Campaign not found.",
    404,
  );

  const [escrowAgg, activities, growthRows, promoCodes] = await Promise.all([
    db.ledgerEntry.aggregate({
      where: { accountId: `campaign:${campaign.id}` },
      _sum: { amountMinor: true },
    }),
    db.activity.findMany({
      where: { campaignId: campaign.id },
      select: {
        state: true,
        type: true,
        billableMinor: true,
        creatorId: true,
        abVariantId: true,
        promoCodeUsed: true,
        creator: { select: { displayName: true, handle: true } },
      },
      take: 2000,
    }),
    db.growthEvent.groupBy({
      by: ["type", "socialChannel"],
      where: { campaignId: campaign.id },
      _count: { _all: true },
    }),
    db.promoCode.findMany({
      where: { campaignId: campaign.id },
      select: { code: true, usesCount: true, maxUses: true, expiresAt: true, active: true },
      orderBy: { usesCount: "desc" },
      take: 6,
    }),
  ]);

  const remainingMinor = escrowAgg._sum.amountMinor ?? 0n;
  const validated = activities.filter((a) => a.state === "VALIDATED");
  const pendingCount = activities.filter((a) => a.state === "PENDING_VALIDATION").length;
  const rejectedCount = activities.filter((a) => a.state === "REJECTED").length;
  const totalSpendMinor = validated.reduce((sum, a) => sum + a.billableMinor, 0n);

  const visits = growthRows
    .filter((r) => r.type === "VISIT")
    .reduce((sum, r) => sum + r._count._all, 0);
  const sessions = growthRows
    .filter((r) => r.type === "ATTRIBUTED_SESSION")
    .reduce((sum, r) => sum + r._count._all, 0);
  const kitShares = growthRows
    .filter((r) => r.type === "SOCIAL_KIT_SHARED")
    .reduce((sum, r) => sum + r._count._all, 0);

  const consumedPct =
    campaign.budgetMinor > 0n
      ? Math.max(
          0,
          Math.min(
            100,
            Number(((campaign.budgetMinor - remainingMinor) * 100n) / campaign.budgetMinor),
          ),
        )
      : 0;
  const cpaMinor = validated.length > 0 ? totalSpendMinor / BigInt(validated.length) : 0n;
  const ecpcMinor = visits > 0 ? totalSpendMinor / BigInt(visits) : 0n;

  // Top creators breakdown
  const byCreator = new Map<string, { label: string; count: number; spend: bigint }>();
  for (const act of validated) {
    if (!act.creatorId) continue;
    const label = act.creator?.handle
      ? `@${act.creator.handle}`
      : act.creator?.displayName || act.creatorId.slice(0, 10);
    const cur = byCreator.get(act.creatorId) ?? { label, count: 0, spend: 0n };
    cur.count += 1;
    cur.spend += act.billableMinor;
    byCreator.set(act.creatorId, cur);
  }
  const topCreators = Array.from(byCreator.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // A/B variant comparison
  const declaredVariants = Array.isArray(campaign.abVariants)
    ? (campaign.abVariants as { id?: string; label?: string }[])
    : [];
  const variantLabelMap = new Map(
    declaredVariants.filter((v) => v?.id).map((v) => [v.id!, v.label || v.id!]),
  );
  const byVariant = new Map<string, { label: string; count: number; spend: bigint }>();
  for (const act of validated) {
    if (!act.abVariantId) continue;
    const cur = byVariant.get(act.abVariantId) ?? {
      label: variantLabelMap.get(act.abVariantId) || act.abVariantId,
      count: 0,
      spend: 0n,
    };
    cur.count += 1;
    cur.spend += act.billableMinor;
    byVariant.set(act.abVariantId, cur);
  }

  // Social channels breakdown
  const byChannel = new Map<string, { visits: number; sessions: number }>();
  for (const row of growthRows) {
    const ch = row.socialChannel || "DIRECT";
    const cur = byChannel.get(ch) ?? { visits: 0, sessions: 0 };
    if (row.type === "VISIT") cur.visits += row._count._all;
    if (row.type === "ATTRIBUTED_SESSION") cur.sessions += row._count._all;
    byChannel.set(ch, cur);
  }
  const topChannels = Array.from(byChannel.entries())
    .sort((a, b) => b[1].visits + b[1].sessions - (a[1].visits + a[1].sessions))
    .slice(0, 5);

  const isFr = locale === "fr";
  const lines: PdfLine[] = [];
  if (isDevelopment() || campaign.isDemo) {
    lines.push({
      text: isFr
        ? "ENVIRONNEMENT DE DEVELOPPEMENT / SIMULATION - DONNEES NON CONTRACTUELLES"
        : "DEVELOPMENT SIMULATION REPORT - NON-CONTRACTUAL DEMONSTRATION DATA",
      size: 10,
      bold: true,
    });
  }

  lines.push(
    { text: campaign.name.slice(0, 72), size: 15, bold: true, gapBefore: 6 },
    {
      text: `${isFr ? "Annonceur" : "Advertiser"}: ${campaign.advertiser.billingEntityName || campaign.advertiser.displayName} | ${isFr ? "Statut" : "Status"}: ${campaign.state} | ${isFr ? "Objectif" : "Objective"}: ${campaign.objective}`,
      size: 9,
    },
    {
      text: `${isFr ? "Periode" : "Window"}: ${campaign.startAt.toISOString().slice(0, 10)} -> ${campaign.endAt.toISOString().slice(0, 10)} | ID: ${campaign.id}`,
      size: 9,
    },
    {
      text: isFr
        ? "1. Synthese Financiere & Performance (EUR exact)"
        : "1. Financial & Delivery Summary (Exact EUR)",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    {
      text: `${isFr ? "Budget total" : "Total Budget"}: ${formatMinorEur(campaign.budgetMinor)} | ${isFr ? "Sequestre restant" : "Escrow Remaining"}: ${formatMinorEur(remainingMinor)} (${consumedPct}% ${isFr ? "consomme" : "consumed"})`,
      size: 9,
    },
    {
      text: `${isFr ? "Depense validee" : "Validated Spend"}: ${formatMinorEur(totalSpendMinor)} | ${isFr ? "Cout unitaire" : "Unit Cost"}: ${formatMinorEur(campaign.unitCostMinor)} | CPA: ${formatMinorEur(cpaMinor)} | eCPC: ${formatMinorEur(ecpcMinor)}`,
      size: 9,
    },
    {
      text: `${isFr ? "Activites validees" : "Validated Actions"}: ${validated.length} | ${isFr ? "En attente" : "Pending"}: ${pendingCount} | ${isFr ? "Rejetees" : "Rejected"}: ${rejectedCount}`,
      size: 9,
    },
    {
      text: `${isFr ? "Trafic trace" : "Tracked Funnel"}: ${visits} ${isFr ? "clic(s)/visite(s)" : "visit(s)"} | ${sessions} ${isFr ? "session(s) attribuee(s)" : "attributed session(s)"} | ${kitShares} ${isFr ? "partage(s) kit" : "kit share(s)"}`,
      size: 9,
    },
    {
      text: isFr ? "2. Top Createurs Performants" : "2. Top Performing Creators",
      size: 11,
      bold: true,
      gapBefore: 10,
    },
  );

  if (topCreators.length === 0) {
    lines.push({
      text: isFr
        ? "Aucune livraison createur validee pour le moment."
        : "No validated creator deliveries recorded yet.",
      size: 9,
    });
  } else {
    for (const c of topCreators) {
      lines.push({
        text: `- ${c.label}: ${c.count} ${isFr ? "action(s) validee(s)" : "validated action(s)"} (${formatMinorEur(c.spend)})`,
        size: 9,
      });
    }
  }

  lines.push({
    text: isFr ? "3. Canaux Sociaux & Variantes A/B" : "3. Social Channels & A/B Variants",
    size: 11,
    bold: true,
    gapBefore: 10,
  });

  if (topChannels.length === 0) {
    lines.push({
      text: isFr ? "Aucun trafic social enregistre." : "No social channel traffic recorded yet.",
      size: 9,
    });
  } else {
    for (const [ch, stats] of topChannels) {
      lines.push({
        text: `- ${ch}: ${stats.visits} ${isFr ? "visite(s)" : "visit(s)"}, ${stats.sessions} ${isFr ? "session(s)" : "session(s)"}`,
        size: 9,
      });
    }
  }

  if (byVariant.size > 0) {
    for (const [vid, stats] of byVariant.entries()) {
      lines.push({
        text: `- A/B [${vid}] ${stats.label.slice(0, 34)}: ${stats.count} ${isFr ? "validee(s)" : "validated"} (${formatMinorEur(stats.spend)})`,
        size: 9,
      });
    }
  }

  if (promoCodes.length > 0) {
    lines.push({
      text: isFr ? "4. Codes Promo Createurs" : "4. Creator Promo Codes",
      size: 11,
      bold: true,
      gapBefore: 10,
    });
    for (const p of promoCodes) {
      const cap = p.maxUses ? `/${p.maxUses}` : "";
      const exp = p.expiresAt ? ` | exp ${p.expiresAt.toISOString().slice(0, 10)}` : "";
      lines.push({
        text: `- ${p.code}: ${p.usesCount}${cap} ${isFr ? "utilisation(s)" : "use(s)"}${exp} (${p.active ? "ACTIVE" : "INACTIVE"})`,
        size: 9,
      });
    }
  }

  lines.push({
    text: isFr
      ? "Audit Ruvora : montants derives du grand livre en ajout seul (EUR). Aucune garantie de ROI."
      : "Ruvora Audit Note: figures derived from append-only EUR subledger. No guaranteed ROI or outcome.",
    size: 8,
    gapBefore: 12,
  });

  const safeSlug =
    campaign.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || campaign.id.slice(0, 12);

  return {
    filename: `ruvora-report-${safeSlug}.pdf`,
    buffer: buildPdfDocument(
      `${isFr ? "Rapport Executif Campagne" : "Campaign Executive Report"} - ${campaign.name.slice(0, 40)}`,
      lines,
    ),
  };
}

/**
 * Pass 15: Indicative Commercial Proposal / Collaboration Summary PDF (%PDF-1.4)
 * generated from Creator Partnerships CRM V3. Strictly declarative (0 EUR / 0 RU).
 */
export async function generateInquiryProposalPdf(
  creator: User,
  inquiryId: string,
  locale: "en" | "fr" = "fr",
): Promise<{ filename: string; buffer: Buffer }> {
  const isFr = locale === "fr";
  const inquiry = await db.brandInquiry.findUnique({
    where: { id: inquiryId },
    select: {
      id: true,
      creatorId: true,
      brandName: true,
      network: true,
      budgetRange: true,
      message: true,
      status: true,
      agreedEstimateLabel: true,
      followUpAt: true,
      createdAt: true,
    },
  });
  assert(
    inquiry && inquiry.creatorId === creator.id,
    "INQUIRY_NOT_FOUND",
    "Brand partnership inquiry not found.",
    404,
  );

  const profile = await db.user.findUniqueOrThrow({
    where: { id: creator.id },
    select: {
      displayName: true,
      handle: true,
      category: true,
      city: true,
      country: true,
      followers: true,
      audienceVerifiedAt: true,
      audienceVerifiedPlatform: true,
      serviceOffers: true,
    },
  });

  const handle = profile.handle || "creator";
  const rawOffers = Array.isArray(profile.serviceOffers)
    ? (profile.serviceOffers as Array<{
        title?: string;
        platform?: string;
        priceLabel?: string;
        turnaroundDays?: number;
      }>)
    : [];

  const lines: PdfLine[] = [
    {
      text: isFr
        ? "PROPOSITION INDICATIVE DE COLLABORATION CREATRICE / MARQUE"
        : "INDICATIVE CREATOR / BRAND COLLABORATION PROPOSAL",
      size: 12,
      bold: true,
      gapBefore: 2,
    },
    {
      text: `${isFr ? "Document de synthese" : "Summary ref"}: #${inquiry.id.slice(0, 10)} | ${isFr ? "Statut CRM" : "CRM Stage"}: ${inquiry.status} | ${new Date().toISOString().slice(0, 10)}`,
      size: 9,
      gapBefore: 2,
    },
    {
      text: isFr ? "1. Identite & Portee Createur" : "1. Creator Identity & Reach",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    {
      text: `${profile.displayName} (@${handle}) - ${profile.category || "Creator"}${profile.city ? ` - ${profile.city}` : ""}${profile.country ? ` (${profile.country})` : ""}`,
      size: 10,
    },
    {
      text: `${isFr ? "Audience declaree" : "Declared audience"}: ${profile.followers.toLocaleString("en-US")} | ${isFr ? "Statut" : "Status"}: ${
        profile.audienceVerifiedAt
          ? `${isFr ? "Audience Verifiee" : "Verified Audience"}${profile.audienceVerifiedPlatform ? ` (${profile.audienceVerifiedPlatform})` : ""}`
          : isFr
            ? "Auto-declaree"
            : "Self-declared"
      }`,
      size: 9,
    },
    {
      text: `${isFr ? "Ruvora Link & Media Kit Web" : "Ruvora Link & Web Media Kit"}: /@${handle} | /media-kit/${handle}`,
      size: 9,
    },
    {
      text: isFr ? "2. Details de la Demande Marque" : "2. Brand Partnership Scope",
      size: 11,
      bold: true,
      gapBefore: 12,
    },
    {
      text: `${isFr ? "Marque" : "Brand"}: ${inquiry.brandName} | ${isFr ? "Canal principal" : "Primary channel"}: ${inquiry.network} | ${isFr ? "Fourchette initiale" : "Initial range"}: ${inquiry.budgetRange}`,
      size: 10,
    },
    {
      text: `${isFr ? "Estimation / Perimetre convenu" : "Agreed estimate / deliverables"}: ${
        inquiry.agreedEstimateLabel?.trim() ||
        (isFr ? "A preciser conjointement" : "To be finalized jointly")
      }`,
      size: 10,
      bold: true,
      gapBefore: 4,
    },
    ...(inquiry.followUpAt
      ? [
          {
            text: `${isFr ? "Echeance / Date de suivi" : "Follow-up milestone"}: ${inquiry.followUpAt.toISOString().slice(0, 10)}`,
            size: 9,
          },
        ]
      : []),
    {
      text: `${isFr ? "Brief marque" : "Brand brief"}: ${inquiry.message.slice(0, 170)}`,
      size: 9,
      gapBefore: 4,
    },
  ];

  if (rawOffers.length > 0) {
    lines.push({
      text: isFr
        ? "3. Grille Tarifaire Indicative du Createur"
        : "3. Creator Indicative Rate Card Formats",
      size: 11,
      bold: true,
      gapBefore: 12,
    });
    for (const offer of rawOffers.slice(0, 6)) {
      if (!offer?.title) continue;
      lines.push({
        text: `- ${offer.title.slice(0, 42)} (${offer.platform || "Multi"}): ${offer.priceLabel || "-"} ${
          offer.turnaroundDays ? `| ${offer.turnaroundDays}d` : ""
        }`,
        size: 9,
      });
    }
  }

  lines.push({
    text: isFr
      ? "Avertissement : Proposition purement indicative et non contractuelle. Aucun paiement, contrat ou Reward Unit (0 EUR / 0 RU) n'est engage par ce document."
      : "Disclaimer: Purely indicative, non-binding summary. No payment, contract, or Reward Units (0 EUR / 0 RU) are created by this document.",
    size: 8,
    gapBefore: 14,
  });

  const safeBrand =
    inquiry.brandName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 26) || "partner";

  return {
    filename: `ruvora-proposal-${handle}-${safeBrand}.pdf`,
    buffer: buildPdfDocument(
      `${isFr ? "Proposition Collaboration" : "Collaboration Proposal"} - ${inquiry.brandName.slice(0, 36)}`,
      lines,
    ),
  };
}
