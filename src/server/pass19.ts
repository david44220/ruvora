import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { buildEventIcs } from "../lib/ics";
import { buildBrandedQrCardSvg } from "../lib/pass17";
import { canonicalizeJson } from "../lib/pass18";
import {
  buildWorkspaceAuditCsv,
  filterWorkspaceAuditItems,
  type CanonicalEventSettlementProofPayload,
} from "../lib/pass19";
import { encodeQr } from "../lib/qr";
import { buildEventSocialTemplate } from "../lib/social-channels";
import { buildZipArchive } from "../lib/zip";
import { db } from "./db";
import { appOrigin, isDevelopment } from "./environment";
import { assert } from "./errors";
import { listWorkspaceAuditLogs, resolveAdvertiserWorkspace } from "./workspaces";
import { signCanonicalPayload } from "./security/ed25519";
import type { Ed25519SignatureBlock } from "../lib/pass21";

const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(100);

function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

const PUBLIC_EVENT_STATES = new Set([
  "ACTIVE",
  "SCHEDULED",
  "PAUSED",
  "COMPLETED",
  "SETTLING",
  "SETTLED",
  "RANKING_FROZEN",
]);

interface StoredSettlementSnapshot {
  preview?: {
    awardedMinor?: string;
    refundMinor?: string;
    snapshot?: { fundedMinor?: string };
    allocations?: { userId: string; rank?: number; amountMinor: string }[];
    ranking?: { userId: string; rank: number; points: number }[];
  };
}

/**
 * Exports a publicly verifiable cryptographic settlement proof (.JSON) for a settled sponsored event.
 * - Zero private email PII and zero internal user IDs exposed (uses public rank + public @handle only).
 * - Proves exact BigInt reserve conservation: SUM(allocations) === awardedMinor AND awardedMinor + refundMinor === fundedMinor.
 * - Visibly labelled DEVELOPMENT_SIMULATED when generated in development or for a demo event.
 */
export async function exportEventSettlementProof(
  rawSlug: string,
  actor: User | null,
): Promise<{
  envelope: {
    payload: CanonicalEventSettlementProofPayload;
    canonicalPayloadSha256: string;
    signature: Ed25519SignatureBlock;
    verificationTarget: string;
  };
  canonicalPayloadSha256: string;
  ed25519Signature: string;
  filename: string;
}> {
  const slug = slugSchema.parse(rawSlug);
  const dev = isDevelopment();
  const event = await db.event.findUnique({
    where: { slug },
    include: {
      settlements: { where: { state: "FINALIZED" }, orderBy: { finalizedAt: "desc" }, take: 1 },
    },
  });

  const canAccess =
    Boolean(event) &&
    (dev || !event!.isDemo) &&
    (PUBLIC_EVENT_STATES.has(event!.state) ||
      actor?.id === event!.ownerId ||
      actor?.id === event!.sponsorId ||
      Boolean(actor?.roles.includes("ADMIN")));

  assert(canAccess && event, "EVENT_NOT_FOUND", "Event not found.", 404);

  const final = event.settlements[0];
  assert(
    final && final.state === "FINALIZED" && final.finalizedAt,
    "EVENT_NOT_SETTLED",
    "This event does not have a finalized settlement proof yet.",
    404,
  );

  const stored = (final.snapshot ?? {}) as StoredSettlementSnapshot;
  const preview = stored.preview;
  assert(
    preview && Array.isArray(preview.allocations),
    "EVENT_SNAPSHOT_INVALID",
    "Finalized event settlement snapshot is unavailable.",
    503,
  );

  const userIds = [
    ...new Set(preview.allocations.map((a) => a.userId).filter((id): id is string => Boolean(id))),
  ];
  const users = userIds.length
    ? await db.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, handle: true },
      })
    : [];
  const handleByUserId = new Map(users.map((u) => [u.id, u.handle]));
  const rankByUserId = new Map((preview.ranking ?? []).map((r) => [r.userId, r.rank]));

  const fundedBig = BigInt(preview.snapshot?.fundedMinor ?? event.prizeBudgetMinor.toString());
  const awardedBig = BigInt(preview.awardedMinor ?? "0");
  const refundBig = BigInt(preview.refundMinor ?? "0");

  const sanitizedAllocations = preview.allocations
    .map((alloc, idx) => ({
      rank: alloc.rank ?? rankByUserId.get(alloc.userId) ?? idx + 1,
      handle: handleByUserId.get(alloc.userId) ?? null,
      amountMinor: String(alloc.amountMinor),
    }))
    .sort((a, b) => a.rank - b.rank);

  const allocSum = sanitizedAllocations.reduce((acc, a) => acc + BigInt(a.amountMinor), 0n);
  const reserveConservedExact =
    fundedBig >= 0n &&
    awardedBig >= 0n &&
    refundBig >= 0n &&
    allocSum === awardedBig &&
    awardedBig + refundBig === fundedBig;

  assert(
    reserveConservedExact,
    "EVENT_RESERVE_IMBALANCE",
    "Event settlement reserve conservation check failed.",
    500,
  );

  const payload: CanonicalEventSettlementProofPayload = {
    schema: "ruvora.event_settlement_proof.v1",
    environment: dev || event.isDemo ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    eventSlug: event.slug,
    eventTitle: event.title,
    configVersion: event.configVersion,
    settlementId: final.id,
    settlementFingerprint: final.fingerprint,
    finalizedAt: final.finalizedAt.toISOString(),
    currency: "EUR",
    fundedMinor: fundedBig.toString(),
    awardedMinor: awardedBig.toString(),
    refundMinor: refundBig.toString(),
    reserveConservedExact: true,
    allocationsCount: sanitizedAllocations.length,
    allocations: sanitizedAllocations,
    disclaimer:
      "Event Points apply strictly to event ranking and never convert to Money, Reward Units, or XP. Development values are simulated.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);
  return {
    envelope: {
      payload,
      canonicalPayloadSha256,
      signature,
      verificationTarget: `${appOrigin()}/economy#sha256-verifier`,
    },
    canonicalPayloadSha256,
    ed25519Signature: signature.signatureBase64Url,
    filename: `ruvora-event-settlement-proof-${event.slug}.json`,
  };
}

/**
 * Generates an in-memory 1-Click Sponsored Event Press & Promoter Kit (.ZIP) at strictly 0 EUR / 0 RU.
 * Bundles:
 *  - 01-rules-and-tiers.txt (EN/FR titles, rules, reward tiers & milestones)
 *  - 02-event.ics (RFC 5545 calendar invite)
 *  - 03-promo-scripts.txt (3 ready-to-post promotional scripts)
 *  - 04-qr-event.svg (branded Ruvora Luxury Warm Futurism QR card)
 *  - 05-manifest.json (ruvora.event_kit_manifest.v1 + SHA-256 checksums)
 */
export async function generateEventKitZip(
  rawSlug: string,
  actor: User | null,
  locale: "en" | "fr",
): Promise<{
  zipBytes: Uint8Array;
  filename: string;
  manifestSha256: string;
}> {
  const slug = slugSchema.parse(rawSlug);
  const dev = isDevelopment();
  const event = await db.event.findUnique({ where: { slug } });

  const canAccess =
    Boolean(event) &&
    (dev || !event!.isDemo) &&
    ((event!.visibility === "PUBLIC" && PUBLIC_EVENT_STATES.has(event!.state)) ||
      actor?.id === event!.ownerId ||
      actor?.id === event!.sponsorId ||
      Boolean(actor?.roles.includes("ADMIN")));

  assert(canAccess && event, "EVENT_NOT_FOUND", "Event not found.", 404);

  const origin = appOrigin();
  const eventUrl = `${origin}/events/${encodeURIComponent(event.slug)}`;
  const localized = (event.localizedContent ?? {}) as {
    en?: { title?: string; description?: string; rules?: string };
    fr?: { title?: string; description?: string; rules?: string };
  };
  const cfg = (event.configuration ?? {}) as {
    rewardTiers?: { fromRank: number; toRank: number; shareBps: number }[];
    milestones?: { points: number; title: { en: string; fr: string } }[];
    allowedCountries?: string[];
  };

  const titleEn = localized.en?.title || event.title;
  const titleFr = localized.fr?.title || event.title;
  const descEn = localized.en?.description || event.description;
  const descFr = localized.fr?.description || event.description;
  const rulesEn = localized.en?.rules || "Official Ruvora event rules apply.";
  const rulesFr = localized.fr?.rules || "Le règlement officiel des événements Ruvora s'applique.";

  const tiersLines = (cfg.rewardTiers ?? []).map(
    (tier) =>
      `  - Rank #${tier.fromRank}${tier.toRank > tier.fromRank ? `–#${tier.toRank}` : ""}: ${(tier.shareBps / 100).toFixed(2)}% (${tier.shareBps} bps)`,
  );
  const milestoneLines = (cfg.milestones ?? []).map(
    (m) => `  - ${m.points} Event Points: ${m.title.fr} / ${m.title.en}`,
  );

  // 1. Rules & Tiers text sheet
  const rulesSheet = [
    `RUVORA EVENT KIT — ${locale === "fr" ? titleFr : titleEn}`,
    `Slug: ${event.slug}`,
    `URL: ${eventUrl}`,
    `Sponsor: ${event.sponsor || "Ruvora Community"}`,
    `Window (UTC): ${event.startAt.toISOString()} -> ${event.endAt.toISOString()}`,
    `Config Version: ${event.configVersion}`,
    `Environment: ${dev || event.isDemo ? "DEVELOPMENT_SIMULATED" : "PRODUCTION"}`,
    cfg.allowedCountries?.length ? `Eligible Countries: ${cfg.allowedCountries.join(", ")}` : null,
    "",
    "=== FRANÇAIS ===",
    `Titre : ${titleFr}`,
    `Description : ${descFr}`,
    `Règlement : ${rulesFr}`,
    "",
    "=== ENGLISH ===",
    `Title: ${titleEn}`,
    `Description: ${descEn}`,
    `Rules: ${rulesEn}`,
    "",
    "=== REWARD TIERS / PALIERS ===",
    ...(tiersLines.length > 0 ? tiersLines : ["  - Community ranking event (0 EUR prize pool)"]),
    "",
    "=== MILESTONES / JALONS ===",
    ...(milestoneLines.length > 0 ? milestoneLines : ["  - Standard leaderboard milestones"]),
    "",
    "DISCLAIMER: Event Points apply strictly to event ranking. Money, Reward Units, XP, and Event Points are permanently separate systems. 0 EUR / 0 RU minted by this kit.",
    "",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
  const rulesBytes = new TextEncoder().encode(rulesSheet);

  // 2. RFC 5545 Calendar invite (.ics)
  const icsContent = buildEventIcs({
    id: event.id,
    slug: event.slug,
    title: locale === "fr" ? titleFr : titleEn,
    description: locale === "fr" ? descFr : descEn,
    startAt: event.startAt,
    endAt: event.endAt,
    appUrl: origin,
  });
  const icsBytes = new TextEncoder().encode(icsContent);

  // 3. 3 Promotional Social Scripts
  const baseTpl = buildEventSocialTemplate({
    locale,
    title: locale === "fr" ? titleFr : titleEn,
    description: locale === "fr" ? descFr : descEn,
    url: eventUrl,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt.toISOString(),
  });
  const scriptsText = [
    `RUVORA EVENT PROMO SCRIPTS — ${locale === "fr" ? titleFr : titleEn}`,
    `Event URL: ${eventUrl}`,
    "",
    "=== 1. LAUNCH / ANNONCE ===",
    baseTpl.caption,
    "",
    "=== 2. LEADERBOARD / CLASSEMENT ===",
    locale === "fr"
      ? `Le classement en direct de « ${titleFr} » est ouvert sur Ruvora ! Rejoignez l'événement, cumulez vos Points d'Événement sur des activités validées et suivez le podium transparent : ${eventUrl}`
      : `The live leaderboard for "${titleEn}" is open on Ruvora! Join the event, earn Event Points from validated activities, and track the transparent podium: ${eventUrl}`,
    "",
    "=== 3. LAST CALL / DERNIÈRE LIGNE DROITE ===",
    locale === "fr"
      ? `Dernière ligne droite avant la clôture de « ${titleFr} » (${event.endAt.toISOString().slice(0, 10)} UTC). Inscription & règlement complet : ${eventUrl}`
      : `Final stretch before "${titleEn}" closes (${event.endAt.toISOString().slice(0, 10)} UTC). Full rules & live ranking: ${eventUrl}`,
    "",
  ].join("\n");
  const scriptsBytes = new TextEncoder().encode(scriptsText);

  // 4. Branded Ruvora QR Card (.SVG)
  const qr = encodeQr(eventUrl);
  const qrSvg = buildBrandedQrCardSvg({
    qrViewBox: qr.viewBox,
    qrSvgPath: qr.svgPath,
    title: locale === "fr" ? titleFr : titleEn,
    subtitleUrl: eventUrl,
    badgeText: event.sponsor || (locale === "fr" ? "ÉVÉNEMENT RUVORA" : "RUVORA EVENT"),
  });
  const qrBytes = new TextEncoder().encode(qrSvg);

  // 5. Cryptographic Manifest (.JSON) verifiable on /economy
  const manifest = {
    schema: "ruvora.event_kit_manifest.v1",
    generatedAt: new Date().toISOString(),
    environment: dev || event.isDemo ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    eventId: event.id,
    eventSlug: event.slug,
    eventTitle: locale === "fr" ? titleFr : titleEn,
    locale,
    economicEffect: "NONE_0_EUR_0_RU",
    files: [
      {
        name: "01-rules-and-tiers.txt",
        bytes: rulesBytes.byteLength,
        sha256: sha256Hex(rulesBytes),
      },
      { name: "02-event.ics", bytes: icsBytes.byteLength, sha256: sha256Hex(icsBytes) },
      {
        name: "03-promo-scripts.txt",
        bytes: scriptsBytes.byteLength,
        sha256: sha256Hex(scriptsBytes),
      },
      { name: "04-qr-event.svg", bytes: qrBytes.byteLength, sha256: sha256Hex(qrBytes) },
    ],
  };
  const manifestSha256 = sha256Hex(canonicalizeJson(manifest));
  const manifestBytes = new TextEncoder().encode(
    JSON.stringify({ manifest, manifestSha256 }, null, 2),
  );

  const zipBytes = buildZipArchive([
    { name: "01-rules-and-tiers.txt", data: rulesBytes },
    { name: "02-event.ics", data: icsBytes },
    { name: "03-promo-scripts.txt", data: scriptsBytes },
    { name: "04-qr-event.svg", data: qrBytes },
    { name: "05-manifest.json", data: manifestBytes },
  ]);

  return {
    zipBytes,
    filename: `ruvora-event-kit-${event.slug}-${locale}.zip`,
    manifestSha256,
  };
}

/**
 * Exports a workspace-isolated, OWASP formula-safe, SHA-256-fingerprinted Agency Workspace Audit CSV.
 * Fail-closed RBAC: strictly requires OWNER_ONLY (workspace owner or platform ADMIN).
 */
export async function exportWorkspaceAuditCsv(
  user: User,
  workspaceId: string | null | undefined,
  options?: { category?: string | null; memberQuery?: string; actionQuery?: string },
): Promise<{
  csv: string;
  filename: string;
  sha256: string;
  count: number;
}> {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "OWNER_ONLY");
  const auditData = await listWorkspaceAuditLogs(user, ctx.ownerId, {
    category: options?.category ?? "all",
    limit: 100,
  });

  const filtered = filterWorkspaceAuditItems(auditData.items, {
    memberQuery: options?.memberQuery ?? "",
    actionQuery: options?.actionQuery ?? "",
  });

  const csv = buildWorkspaceAuditCsv(filtered);
  const sha256 = sha256Hex(csv);
  const safeSlug = ctx.ownerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12);
  return {
    csv,
    filename: `ruvora-workspace-audit-${safeSlug}.csv`,
    sha256,
    count: filtered.length,
  };
}
