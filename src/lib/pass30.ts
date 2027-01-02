import { z } from "zod";
import {
  COMMERCE_PAYMENT_SOURCES,
  CREATOR_STORE_MIN_PRICE_MINOR,
  computeCommerceFeeSplit,
  slugifyStoreProductTitle,
} from "./pass28";
import { DEAL_ESCROW_PLATFORM_FEE_BPS } from "./pass29";

// ============================================================================
// 1. Creator Private Club / Monthly Memberships (95/5 Std, 97/3 Pro, 0 RU/XP)
// ============================================================================

export const CLUB_TIER_MIN_MINOR = 300n; // €3.00 / month
export const CLUB_TIER_MAX_MINOR = 19900n; // €199.00 / month
export const MAX_ACTIVE_CLUB_TIERS = 3;

export function slugifyClubTierName(name: string): string {
  return slugifyStoreProductTitle(name).slice(0, 36);
}

export const createClubTierSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(400).optional().default(""),
    monthlyPriceMinor: z
      .number()
      .int()
      .min(Number(CLUB_TIER_MIN_MINOR))
      .max(Number(CLUB_TIER_MAX_MINOR)),
    perks: z.array(z.string().trim().min(2).max(120)).min(1).max(6),
    exclusiveResourceUrl: z
      .union([z.string().trim().max(400), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .strict();

export const toggleClubTierSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const subscribeClubTierSchema = z
  .object({
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).optional().default("USER_WALLET"),
  })
  .strict();

// ============================================================================
// 2. Creator Storefront Bundles (2-5 Products, 15%-40% Discount, €2.00 Floor)
// ============================================================================

export const STORE_BUNDLE_MIN_PRODUCTS = 2;
export const STORE_BUNDLE_MAX_PRODUCTS = 5;
export const STORE_BUNDLE_MIN_DISCOUNT_PCT = 15;
export const STORE_BUNDLE_MAX_DISCOUNT_PCT = 40;
export const MAX_CREATOR_STORE_BUNDLES = 8;

export interface StoreBundlePriceResult {
  individualTotalMinor: bigint;
  discountPct: number;
  discountMinor: bigint;
  bundlePriceMinor: bigint;
}

/**
 * Pure exact-BigInt storefront bundle price calculator.
 * Enforces 2..5 products, 15..40% discount, and CREATOR_STORE_MIN_PRICE_MINOR (€2.00) floor.
 */
export function computeStoreBundlePrice(
  productPricesMinor: readonly bigint[],
  discountPct: number,
): StoreBundlePriceResult {
  if (
    productPricesMinor.length < STORE_BUNDLE_MIN_PRODUCTS ||
    productPricesMinor.length > STORE_BUNDLE_MAX_PRODUCTS
  ) {
    throw new Error("INVALID_BUNDLE_PRODUCT_COUNT");
  }
  const pct = Math.trunc(discountPct);
  if (pct < STORE_BUNDLE_MIN_DISCOUNT_PCT || pct > STORE_BUNDLE_MAX_DISCOUNT_PCT) {
    throw new Error("INVALID_BUNDLE_DISCOUNT");
  }
  let individualTotalMinor = 0n;
  for (const price of productPricesMinor) {
    if (price < CREATOR_STORE_MIN_PRICE_MINOR) {
      throw new Error("INVALID_BUNDLE_ITEM_PRICE");
    }
    individualTotalMinor += price;
  }
  const rawDiscount = (individualTotalMinor * BigInt(pct)) / 100n;
  const maxDiscount = individualTotalMinor - CREATOR_STORE_MIN_PRICE_MINOR;
  const discountMinor = rawDiscount > maxDiscount ? maxDiscount : rawDiscount;
  const bundlePriceMinor = individualTotalMinor - discountMinor;

  return {
    individualTotalMinor,
    discountPct: pct,
    discountMinor,
    bundlePriceMinor,
  };
}

export const createStoreBundleSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().default(""),
    productIds: z
      .array(z.string().trim().min(4).max(64))
      .min(STORE_BUNDLE_MIN_PRODUCTS)
      .max(STORE_BUNDLE_MAX_PRODUCTS),
    discountPct: z
      .number()
      .int()
      .min(STORE_BUNDLE_MIN_DISCOUNT_PCT)
      .max(STORE_BUNDLE_MAX_DISCOUNT_PCT),
  })
  .strict();

export const toggleStoreBundleSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const purchaseStoreBundleSchema = z
  .object({
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).optional().default("USER_WALLET"),
    buyerNote: z.string().trim().max(280).optional().default(""),
    promoCode: z.string().trim().max(32).optional().default(""),
  })
  .strict();

// ============================================================================
// 3. Multi-Milestone Deal Room Escrow (2-4 Milestones, Exact BigInt Sum)
// ============================================================================

export const ESCROW_MILESTONE_MIN_COUNT = 2;
export const ESCROW_MILESTONE_MAX_COUNT = 4;
export const ESCROW_MILESTONE_MIN_MINOR = 1000n; // €10.00 min per milestone

export interface ValidatedMilestoneInput {
  sequence: number;
  title: string;
  amountMinor: bigint;
}

/**
 * Pure validator guaranteeing exact BigInt conservation: SUM(milestones) === grossMinor.
 */
export function validateEscrowMilestones(
  grossMinor: bigint,
  milestones: readonly { title: string; amountMinor: bigint }[],
): ValidatedMilestoneInput[] {
  if (
    milestones.length < ESCROW_MILESTONE_MIN_COUNT ||
    milestones.length > ESCROW_MILESTONE_MAX_COUNT
  ) {
    throw new Error("INVALID_MILESTONE_COUNT");
  }
  let sum = 0n;
  const out: ValidatedMilestoneInput[] = [];
  for (let i = 0; i < milestones.length; i++) {
    const item = milestones[i]!;
    const title = item.title.trim();
    if (title.length < 2 || title.length > 120) {
      throw new Error("INVALID_MILESTONE_TITLE");
    }
    if (item.amountMinor < ESCROW_MILESTONE_MIN_MINOR) {
      throw new Error("INVALID_MILESTONE_AMOUNT");
    }
    sum += item.amountMinor;
    out.push({
      sequence: i + 1,
      title,
      amountMinor: item.amountMinor,
    });
  }
  if (sum !== grossMinor) {
    throw new Error("MILESTONE_SUM_MISMATCH");
  }
  return out;
}

export const configureEscrowMilestonesSchema = z
  .object({
    milestones: z
      .array(
        z
          .object({
            title: z.string().trim().min(2).max(120),
            amountMinor: z.number().int().min(Number(ESCROW_MILESTONE_MIN_MINOR)),
          })
          .strict(),
      )
      .min(ESCROW_MILESTONE_MIN_COUNT)
      .max(ESCROW_MILESTONE_MAX_COUNT),
  })
  .strict();

export const submitMilestoneDeliverableSchema = z
  .object({
    deliverableUrl: z.string().trim().min(8).max(500),
    deliverableNote: z.string().trim().max(500).optional().default(""),
    captionText: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export const settleMilestoneSchema = z
  .object({
    action: z.enum(["RELEASE", "REFUND"]),
    reason: z.string().trim().max(300).optional().default(""),
  })
  .strict();

// ============================================================================
// 4. UGC Paid-Media / Whitelisting Usage Rights Licenses (92% / 8%, 0 RU/XP)
// ============================================================================

export const UGC_LICENSE_DURATIONS = [30, 90, 365] as const;
export type UgcLicenseDuration = (typeof UGC_LICENSE_DURATIONS)[number];

export const UGC_LICENSE_CHANNELS = [
  "META_ADS",
  "TIKTOK_SPARK",
  "YOUTUBE_ADS",
  "SNAPCHAT_ADS",
  "PROGRAMMATIC_DISPLAY",
  "BRAND_WEBSITE",
] as const;
export type UgcLicenseChannel = (typeof UGC_LICENSE_CHANNELS)[number];

export const UGC_LICENSE_MIN_MINOR = 2500n; // €25.00
export const UGC_LICENSE_MAX_MINOR = 2500000n; // €25,000.00
export const UGC_LICENSE_PLATFORM_FEE_BPS = 800n; // 8.00% platform / 92.00% creator

export function computeUgcLicenseSplit(grossMinor: bigint) {
  if (grossMinor < UGC_LICENSE_MIN_MINOR || grossMinor > UGC_LICENSE_MAX_MINOR) {
    throw new Error("INVALID_LICENSE_AMOUNT");
  }
  return computeCommerceFeeSplit(grossMinor, UGC_LICENSE_PLATFORM_FEE_BPS);
}

export const createUgcUsageLicenseSchema = z
  .object({
    agreementId: z.string().trim().min(4).max(64).optional().nullable(),
    creatorHandle: z.string().trim().min(2).max(40).optional(),
    assetTitle: z.string().trim().min(3).max(140),
    assetUrl: z.string().trim().min(8).max(500),
    durationDays: z.union([z.literal(30), z.literal(90), z.literal(365)]),
    territory: z.string().trim().min(2).max(100).optional().default("Worldwide"),
    channels: z.array(z.enum(UGC_LICENSE_CHANNELS)).min(1).max(6),
    grossMinor: z
      .number()
      .int()
      .min(Number(UGC_LICENSE_MIN_MINOR))
      .max(Number(UGC_LICENSE_MAX_MINOR)),
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).optional().default("USER_WALLET"),
  })
  .strict();

// ============================================================================
// 5. Creator Booking Calendar Slots (0 EUR / 0 RU)
// ============================================================================

export const MAX_OPEN_BOOKING_SLOTS = 20;
export const BOOKING_SLOT_STATUSES = ["OPEN", "REQUESTED", "BOOKED", "CLOSED"] as const;
export type BookingSlotStatus = (typeof BOOKING_SLOT_STATUSES)[number];

export const createBookingSlotSchema = z
  .object({
    monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM month format"),
    slotLabel: z.string().trim().min(2).max(60),
    formatTitle: z.string().trim().min(2).max(100),
    indicativeMinor: z.number().int().min(0).max(5000000).optional().default(0),
  })
  .strict();

export const updateBookingSlotSchema = z
  .object({
    status: z.enum(BOOKING_SLOT_STATUSES),
  })
  .strict();

export const requestBookingSlotSchema = z
  .object({
    senderName: z.string().trim().min(2).max(80),
    companyName: z.string().trim().max(80).optional().default(""),
    senderEmail: z.string().trim().email().max(120),
    message: z.string().trim().min(10).max(1200),
    website: z.string().max(120).optional().default(""), // honeypot
  })
  .strict();

// ============================================================================
// 6. Deal Room Escrow Dispute Center (4-Eyes MFA Exact BigInt Split)
// ============================================================================

export const ESCROW_DISPUTE_RESOLUTION_MODES = [
  "RELEASE_TO_CREATOR",
  "REFUND_TO_BRAND",
  "CUSTOM_SPLIT",
] as const;
export type EscrowDisputeResolutionMode = (typeof ESCROW_DISPUTE_RESOLUTION_MODES)[number];

export interface EscrowDisputeSplitResult {
  remainingMinor: bigint;
  creatorGrossShareMinor: bigint;
  platformFeeMinor: bigint;
  creatorNetMinor: bigint;
  brandRefundMinor: bigint;
  creatorShareBps: number;
}

/**
 * Pure exact-BigInt arbitration split for Deal Room Escrow disputes.
 * Guarantees: creatorNetMinor + platformFeeMinor + brandRefundMinor === remainingMinor.
 * Platform takes 8% (800 bps) strictly on the creator share; brand refund carries 0% fee.
 */
export function computeEscrowDisputeSplit(
  remainingMinor: bigint,
  mode: EscrowDisputeResolutionMode,
  creatorShareBpsInput?: number | null,
): EscrowDisputeSplitResult {
  if (remainingMinor <= 0n) {
    throw new Error("REMAINING_ESCROW_MUST_BE_POSITIVE");
  }
  let bps: number;
  if (mode === "RELEASE_TO_CREATOR") {
    bps = 10000;
  } else if (mode === "REFUND_TO_BRAND") {
    bps = 0;
  } else {
    if (
      typeof creatorShareBpsInput !== "number" ||
      !Number.isInteger(creatorShareBpsInput) ||
      creatorShareBpsInput < 0 ||
      creatorShareBpsInput > 10000
    ) {
      throw new Error("INVALID_CREATOR_SHARE_BPS");
    }
    bps = creatorShareBpsInput;
  }

  const creatorGrossShareMinor = (remainingMinor * BigInt(bps)) / 10000n;
  const brandRefundMinor = remainingMinor - creatorGrossShareMinor;
  const platformFeeMinor =
    creatorGrossShareMinor > 0n
      ? (creatorGrossShareMinor * DEAL_ESCROW_PLATFORM_FEE_BPS) / 10000n
      : 0n;
  const creatorNetMinor = creatorGrossShareMinor - platformFeeMinor;

  if (creatorNetMinor + platformFeeMinor + brandRefundMinor !== remainingMinor) {
    throw new Error("DISPUTE_SPLIT_CONSERVATION_FAILED");
  }

  return {
    remainingMinor,
    creatorGrossShareMinor,
    platformFeeMinor,
    creatorNetMinor,
    brandRefundMinor,
    creatorShareBps: bps,
  };
}

export const openEscrowDisputeSchema = z
  .object({
    reason: z.string().trim().min(10).max(1200),
    evidenceUrl: z
      .union([z.string().trim().max(500), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .strict();

export const reviewEscrowDisputeSchema = z
  .object({
    resolutionMode: z.enum(ESCROW_DISPUTE_RESOLUTION_MODES),
    creatorShareBps: z.number().int().min(0).max(10000).optional(),
    note: z.string().trim().min(3).max(400),
  })
  .strict();

// ============================================================================
// 7. Confidential Expirable Media Kit Links + Optional 6-Digit PIN
// ============================================================================

export const MEDIA_KIT_LINK_DURATIONS = [7, 30] as const;
export const MAX_ACTIVE_MEDIA_KIT_LINKS = 10;

export const createMediaKitLinkSchema = z
  .object({
    label: z.string().trim().min(2).max(80),
    durationDays: z.union([z.literal(7), z.literal(30)]).default(7),
    pin: z
      .union([z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits"), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length === 6 ? v : null)),
    showDetailedRates: z.boolean().optional().default(true),
  })
  .strict();

export const unlockMediaKitLinkSchema = z
  .object({
    token: z.string().trim().min(16).max(128),
    pin: z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits"),
  })
  .strict();

// ============================================================================
// 8. Pre-Filled Bilingual Deal Room Agreement Templates (EN / FR)
// ============================================================================

export interface DealAgreementTemplate {
  id: string;
  code: "UGC_VIDEO" | "INTEGRATED_SPONSORSHIP" | "AMBASSADOR_3M" | "PAID_MEDIA_WHITELISTING";
  labelEn: string;
  labelFr: string;
  titleEn: string;
  titleFr: string;
  deliverablesEn: string;
  deliverablesFr: string;
  compensationEn: string;
  compensationFr: string;
  timelineEn: string;
  timelineFr: string;
  usageRightsEn: string;
  usageRightsFr: string;
}

export const DEAL_AGREEMENT_TEMPLATES: readonly DealAgreementTemplate[] = [
  {
    id: "tpl-ugc-video",
    code: "UGC_VIDEO",
    labelEn: "UGC Video Pack (9:16)",
    labelFr: "Pack Vidéo UGC (9:16)",
    titleEn: "UGC Short-Form Video Production Agreement",
    titleFr: "Accord de Production Vidéo UGC (Format 9:16)",
    deliverablesEn:
      "2 vertical 9:16 UGC videos (30-45s, 1080x1920) with 2 alternate hooks, clean raw rushes, and subtitles. Commercial disclosure (#ad / #partnership / French Law 2023-451 & FTC guidelines) included whenever published on creator channels.",
    deliverablesFr:
      "2 vidéos UGC verticales 9:16 (30-45 s, 1080x1920) avec 2 accroches alternatives, rushs propres et sous-titres. Mention commerciale explicite (#publicité / #partenariat — Loi n° 2023-451 & règles FTC) incluse sur toute publication créateur.",
    compensationEn: "€450 EUR flat fee (held in Ruvora Deal Escrow, 92/8 split on release)",
    compensationFr: "450 € EUR forfaitaires (séquestre Deal Room Ruvora, répartition 92/8)",
    timelineEn: "Script approval within 3 business days; final cut within 7 business days",
    timelineFr: "Validation script sous 3 jours ouvrés ; montage final sous 7 jours ouvrés",
    usageRightsEn: "Organic owned social channels — 90 days worldwide (paid ads require license)",
    usageRightsFr:
      "Réseaux organiques propres de la marque — 90 jours monde (publicité payante soumise à licence)",
  },
  {
    id: "tpl-integrated-sponsorship",
    code: "INTEGRATED_SPONSORSHIP",
    labelEn: "Integrated Sponsorship (YouTube / Reel)",
    labelFr: "Sponsoring Intégré (YouTube / Reel)",
    titleEn: "Sponsored Content Integration Agreement",
    titleFr: "Accord d’Intégration Sponsorisée",
    deliverablesEn:
      "1 dedicated 60-90s mid-roll integration + 1 pinned link in description/bio + 2 follow-up Stories within 48h. Mandatory visible commercial collaboration disclosure (French Law 2023-451 / FTC #ad / #collaborationcommerciale).",
    deliverablesFr:
      "1 intégration dédiée 60-90 s + 1 lien épinglé en description/bio + 2 Stories de rappel sous 48 h. Mention commerciale visible obligatoire (Loi n° 2023-451 / FTC : #collaborationcommerciale / #publicité).",
    compensationEn: "€900 EUR fixed fee (split in 2 milestones: 50% draft / 50% live)",
    compensationFr: "900 € EUR fixes (2 jalons : 50 % brouillon validé / 50 % publication)",
    timelineEn: "Draft preview 48h before live; publish window within 14 calendar days",
    timelineFr: "Aperçu 48 h avant mise en ligne ; fenêtre de publication sous 14 jours",
    usageRightsEn: "Organic repost on brand channels with creator credit — 90 days",
    usageRightsFr: "Republication organique sur les comptes marque avec crédit créateur — 90 jours",
  },
  {
    id: "tpl-ambassador-3m",
    code: "AMBASSADOR_3M",
    labelEn: "3-Month Brand Ambassador",
    labelFr: "Ambassadeur Marque (3 Mois)",
    titleEn: "Quarterly Creator Ambassador Retainer Agreement",
    titleFr: "Accord Ambassadeur Créateur — 3 Mois",
    deliverablesEn:
      "Monthly cadence over 3 months: 1 flagship short-form video + 3 Stories + 1 permanent link on Ruvora Link per month. Strict compliance with French Law 2023-451 & FTC disclosure rules on every post.",
    deliverablesFr:
      "Cadence mensuelle sur 3 mois : 1 vidéo courte principale + 3 Stories + 1 lien permanent sur Ruvora Link chaque mois. Conformité stricte Loi n° 2023-451 & FTC sur chaque publication.",
    compensationEn: "€2,400 EUR total (3 monthly milestones of €800 EUR each)",
    compensationFr: "2 400 € EUR au total (3 jalons mensuels de 800 € EUR chacun)",
    timelineEn: "3 consecutive months starting from agreement counter-signature",
    timelineFr: "3 mois consécutifs à compter de la contre-signature de l’accord",
    usageRightsEn: "Organic social repost + newsletter mention — 6 months Europe/Global",
    usageRightsFr: "Republication organique + mention newsletter — 6 mois Europe/Monde",
  },
  {
    id: "tpl-paid-media-whitelisting",
    code: "PAID_MEDIA_WHITELISTING",
    labelEn: "Paid-Media Whitelisting Add-On",
    labelFr: "Avenant Sponsorisation / Whitelisting",
    titleEn: "Paid-Media & Creator Whitelisting Usage Agreement",
    titleFr: "Avenant Droits d’Exploitation Publicitaire & Whitelisting",
    deliverablesEn:
      "Delivery of 1 ad-ready master asset (with clean hook variants) + authorization code (Spark Ads / Meta Partnership Ads) for paid amplification. Clear commercial disclosure required under French Law 2023-451 & FTC rules.",
    deliverablesFr:
      "Livraison d’1 master prêt pour diffusion média (avec variantes d’accroche) + code d’autorisation (Spark Ads / Meta Partnership Ads). Mention commerciale conforme Loi n° 2023-451 & FTC obligatoire.",
    compensationEn: "€600 EUR usage license fee (92% creator / 8% platform, 0 RU/XP)",
    compensationFr: "600 € EUR droits d’exploitation (92 % créateur / 8 % plateforme, 0 RU/XP)",
    timelineEn: "License effective immediately upon atomic ledger settlement",
    timelineFr: "Licence active immédiatement dès le règlement atomique au registre",
    usageRightsEn: "Paid social amplification (Meta Ads, TikTok Spark) — 90 days Worldwide",
    usageRightsFr: "Diffusion publicitaire payante (Meta Ads, TikTok Spark) — 90 jours Monde",
  },
] as const;

// ============================================================================
// 9. Anti-Hijack Email Change, Scoped Workspace API Keys & Terms Consent Ledger
// ============================================================================

export const requestEmailChangeSchema = z
  .object({
    newEmail: z.string().trim().email().max(120),
    currentPassword: z.string().min(1).max(200),
  })
  .strict();

export const WORKSPACE_API_KEY_SCOPES = [
  "campaigns:read",
  "analytics:read",
  "webhooks:read",
  "escrows:read",
] as const;
export type WorkspaceApiKeyScope = (typeof WORKSPACE_API_KEY_SCOPES)[number];

export const MAX_ACTIVE_WORKSPACE_API_KEYS = 8;

export const createWorkspaceApiKeySchema = z
  .object({
    label: z.string().trim().min(2).max(60),
    scopes: z.array(z.enum(WORKSPACE_API_KEY_SCOPES)).min(1).max(4),
    allowedCidrs: z.string().trim().max(300).optional().default(""),
    expiresInDays: z
      .union([z.literal(30), z.literal(90), z.literal(365), z.null()])
      .optional()
      .default(90),
  })
  .strict();

export const TERMS_CONTEXT_KINDS = [
  "CREATOR_PRO",
  "WORKSPACE_SAAS",
  "DEAL_ESCROW",
  "UGC_LICENSE",
  "CREATOR_CLUB",
  "STORE_BUNDLE",
] as const;
export type TermsContextKind = (typeof TERMS_CONTEXT_KINDS)[number];

export interface CommercialTermsDefinition {
  contextKind: TermsContextKind;
  version: string;
  summaryEn: string;
  summaryFr: string;
}

export const COMMERCIAL_TERMS_CATALOG: Record<TermsContextKind, CommercialTermsDefinition> = {
  CREATOR_PRO: {
    contextKind: "CREATOR_PRO",
    version: "2027.01.v1",
    summaryEn:
      "Creator Pro operational subscription (€19/mo or €190/yr): lowers store/tip/club platform fee from 5% to 3%, raises catalog to 50 items, unlocks White-Label Media Kit. Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Abonnement opérationnel Creator Pro (19 €/mois ou 190 €/an) : réduit la commission boutique/soutien/club de 5 % à 3 %, étend le catalogue à 50 produits et débloque le Media Kit Marque Blanche. Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
  WORKSPACE_SAAS: {
    contextKind: "WORKSPACE_SAAS",
    version: "2027.01.v1",
    summaryEn:
      "Workspace SaaS operational capacity tier (Pro €49/mo / €490/yr or Agency €149/mo / €1,490/yr): adds team seats, alert rules, shortlists, and white-label reporting. Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Forfait opérationnel Workspace SaaS (Pro 49 €/mois / 490 €/an ou Agency 149 €/mois / 1 490 €/an) : augmente les sièges équipe, règles d’alerte, sélections et marque blanche. Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
  DEAL_ESCROW: {
    contextKind: "DEAL_ESCROW",
    version: "2027.01.v1",
    summaryEn:
      "Deal Room Escrow terms: brand funds reserved in zero-sum ledger (92% creator / 8% platform upon release; 100% refund if refunded; 4-Eyes MFA arbitration if disputed). Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Conditions Séquestre Deal Room : fonds bloqués au registre somme nulle (92 % créateur / 8 % plateforme à libération ; remboursement 100 % sinon ; arbitrage 4-Yeux MFA en cas de litige). Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
  UGC_LICENSE: {
    contextKind: "UGC_LICENSE",
    version: "2027.01.v1",
    summaryEn:
      "UGC Paid-Media Usage Rights License: grants time-bound, territory-scoped commercial amplification rights over the specified creative asset (92% creator / 8% platform). Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Licence d’Exploitation Média UGC : accorde des droits de diffusion publicitaire bornés dans le temps et le territoire sur le créatif désigné (92 % créateur / 8 % plateforme). Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
  CREATOR_CLUB: {
    contextKind: "CREATOR_CLUB",
    version: "2027.01.v1",
    summaryEn:
      "Creator Private Club monthly membership: recurring operational support unlocking exclusive member links (95/5 Standard or 97/3 Creator Pro split, cancel anytime). Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Abonnement Club Privé Créateur : soutien mensuel donnant accès aux ressources exclusives membres (95/5 Standard ou 97/3 Creator Pro, résiliable en 1 clic). Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
  STORE_BUNDLE: {
    contextKind: "STORE_BUNDLE",
    version: "2027.01.v1",
    summaryEn:
      "Creator Storefront Bundle purchase: single atomic EUR settlement unlocking all bundled digital items (95/5 Standard or 97/3 Creator Pro split). Grants 0 RU, 0 XP, 0 Event Points.",
    summaryFr:
      "Achat Pack Boutique Créateur : règlement EUR atomique unique débloquant tous les contenus numériques inclus (95/5 Standard ou 97/3 Creator Pro). Accorde 0 RU, 0 XP, 0 Point Événement.",
  },
};

// ============================================================================
// 10. Ambient Depth UI Mode & Background Peek (Alt+G)
// ============================================================================

export const AMBIENT_DEPTH_OPTIONS = ["subtle", "cinema", "gallery"] as const;
export type AmbientDepth = (typeof AMBIENT_DEPTH_OPTIONS)[number];
export const AMBIENT_DEPTH_STORAGE_KEY = "ruvora:ambient-depth";

export function normalizeAmbientDepth(raw: string | null | undefined): AmbientDepth {
  if (raw === "subtle" || raw === "gallery") return raw;
  return "cinema";
}

// ============================================================================
// 11. Verifier V5 Audit Report Builder (25 Schemas)
// ============================================================================

export const VERIFIABLE_SCHEMA_COUNT = 25;

export interface VerificationAuditReportItem {
  label: string;
  kind: string;
  shaMatches: boolean;
  ed25519Status: string;
  keyPinMatched: boolean | null;
  zeroSumVerified: boolean | null;
  reserveConservedVerified: boolean | null;
  passed: boolean;
}

export function buildVerificationAuditReportJson(input: {
  generatedAt?: string;
  keyPinFingerprint?: string | null;
  items: readonly VerificationAuditReportItem[];
}) {
  const passedCount = input.items.filter((i) => i.passed).length;
  return {
    schema: "ruvora.verifier_audit_report.v1",
    verifierVersion: "V5",
    supportedSchemasCount: VERIFIABLE_SCHEMA_COUNT,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    keyPinFingerprint: input.keyPinFingerprint ?? null,
    summary: {
      totalChecked: input.items.length,
      passedCount,
      failedCount: input.items.length - passedCount,
      allPassed: input.items.length > 0 && passedCount === input.items.length,
    },
    items: input.items,
  };
}
