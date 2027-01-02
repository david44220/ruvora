import { z } from "zod";
import {
  COMMERCE_PAYMENT_SOURCES,
  CREATOR_STORE_MIN_PRICE_MINOR,
  computeCommerceFeeSplit,
  SAAS_PLANS,
  type SaasPlanCode,
} from "./pass28";

// ============================================================================
// 1. Annual SaaS Billing Cycle (-17%, 2 Months Free) & White-Label Theme Studio
// ============================================================================

export const BILLING_CYCLES = ["MONTHLY", "ANNUAL"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const WHITE_LABEL_THEMES = ["obsidian_gold", "ivory_gallery", "nocturne_bronze"] as const;
export type WhiteLabelTheme = (typeof WHITE_LABEL_THEMES)[number];

export const WORKSPACE_ANNUAL_FEES_MINOR: Record<SaasPlanCode, bigint> = {
  FREE: 0n,
  PRO: 49000n, // €490.00 / year (2 months free vs €588/year)
  AGENCY: 149000n, // €1,490.00 / year (2 months free vs €1,788/year)
};

export function getWorkspacePlanFeeMinor(code: SaasPlanCode, cycle: BillingCycle): bigint {
  return cycle === "ANNUAL" ? WORKSPACE_ANNUAL_FEES_MINOR[code] : SAAS_PLANS[code].monthlyFeeMinor;
}

export function getBillingCyclePeriodBounds(
  cycle: BillingCycle,
  now: Date = new Date(),
): {
  periodKey: string;
  start: Date;
  end: Date;
} {
  const year = now.getUTCFullYear();
  if (cycle === "ANNUAL") {
    const start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0));
    return { periodKey: `${year}-AN`, start, end };
  }
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  return {
    periodKey: `${year}-${String(month + 1).padStart(2, "0")}`,
    start,
    end,
  };
}

export function normalizeWhiteLabelTheme(raw: string | null | undefined): WhiteLabelTheme {
  if (raw === "ivory_gallery" || raw === "nocturne_bronze") return raw;
  return "obsidian_gold";
}

// ============================================================================
// 2. Creator Pro Membership (CreatorSubscription — 97/3 Split, 0 RU / 0 XP)
// ============================================================================

export const CREATOR_PLAN_CODES = ["FREE", "CREATOR_PRO"] as const;
export type CreatorPlanCode = (typeof CREATOR_PLAN_CODES)[number];

export interface CreatorPlanConfig {
  code: CreatorPlanCode;
  monthlyFeeMinor: bigint;
  annualFeeMinor: bigint;
  commerceFeeBps: bigint;
  maxStoreProducts: number;
  maxAlertRules: number;
  whiteLabelMediaKit: boolean;
}

export const CREATOR_PLANS: Record<CreatorPlanCode, CreatorPlanConfig> = {
  FREE: {
    code: "FREE",
    monthlyFeeMinor: 0n,
    annualFeeMinor: 0n,
    commerceFeeBps: 500n, // 5.00% platform / 95.00% creator
    maxStoreProducts: 12,
    maxAlertRules: 15,
    whiteLabelMediaKit: false,
  },
  CREATOR_PRO: {
    code: "CREATOR_PRO",
    monthlyFeeMinor: 1900n, // €19.00 / month
    annualFeeMinor: 19000n, // €190.00 / year (-17%, 2 months free)
    commerceFeeBps: 300n, // 3.00% platform / 97.00% creator
    maxStoreProducts: 50,
    maxAlertRules: 30,
    whiteLabelMediaKit: true,
  },
};

export function getCreatorPlanConfig(code: string | null | undefined): CreatorPlanConfig {
  return code === "CREATOR_PRO" ? CREATOR_PLANS.CREATOR_PRO : CREATOR_PLANS.FREE;
}

export function getCreatorPlanFeeMinor(code: CreatorPlanCode, cycle: BillingCycle): bigint {
  const plan = CREATOR_PLANS[code];
  return cycle === "ANNUAL" ? plan.annualFeeMinor : plan.monthlyFeeMinor;
}

export interface CreatorProRoiResult {
  monthlyCommerceGrossMinor: bigint;
  cycle: BillingCycle;
  standardFeeMinor: bigint;
  proCommissionMinor: bigint;
  subscriptionMonthlyEquivalentMinor: bigint;
  totalProCostMinor: bigint;
  netMonthlyDeltaMinor: bigint;
  breakEvenMonthlyGrossMinor: bigint;
  profitable: boolean;
  zeroRuOrXpGranted: true;
}

/**
 * Pure exact-BigInt ROI & break-even calculator for Creator Pro (5% -> 3% commerce fee).
 */
export function computeCreatorProRoiBreakEven(
  monthlyCommerceGrossMinor: bigint,
  cycle: BillingCycle = "MONTHLY",
): CreatorProRoiResult {
  const gross = monthlyCommerceGrossMinor < 0n ? 0n : monthlyCommerceGrossMinor;
  const standardFeeMinor = (gross * CREATOR_PLANS.FREE.commerceFeeBps) / 10000n;
  const proCommissionMinor = (gross * CREATOR_PLANS.CREATOR_PRO.commerceFeeBps) / 10000n;
  // Monthly equivalent: €19.00/mo or floor(€190.00 / 12) = €15.83/mo
  const subscriptionMonthlyEquivalentMinor =
    cycle === "ANNUAL"
      ? CREATOR_PLANS.CREATOR_PRO.annualFeeMinor / 12n
      : CREATOR_PLANS.CREATOR_PRO.monthlyFeeMinor;
  const totalProCostMinor = proCommissionMinor + subscriptionMonthlyEquivalentMinor;
  const netMonthlyDeltaMinor = standardFeeMinor - totalProCostMinor;
  // 200 bps savings => break-even = subMonthly * 10000 / 200 = subMonthly * 50
  const breakEvenMonthlyGrossMinor = subscriptionMonthlyEquivalentMinor * 50n;

  return {
    monthlyCommerceGrossMinor: gross,
    cycle,
    standardFeeMinor,
    proCommissionMinor,
    subscriptionMonthlyEquivalentMinor,
    totalProCostMinor,
    netMonthlyDeltaMinor,
    breakEvenMonthlyGrossMinor,
    profitable: netMonthlyDeltaMinor > 0n,
    zeroRuOrXpGranted: true,
  };
}

export const updateCreatorSubscriptionSchema = z
  .object({
    planCode: z.enum(CREATOR_PLAN_CODES),
    billingCycle: z.enum(BILLING_CYCLES).optional().default("MONTHLY"),
    mediaKitTheme: z.enum(WHITE_LABEL_THEMES).optional().default("obsidian_gold"),
    hideRuvoraFooter: z.boolean().optional().default(false),
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).optional().default("USER_WALLET"),
  })
  .strict();

// ============================================================================
// 3. Deal Room Partnership Escrow (92% Creator / 8% Platform, 0 RU / 0 XP)
// ============================================================================

export const DEAL_ESCROW_PLATFORM_FEE_BPS = 800n; // 8.00%
export const DEAL_ESCROW_MIN_MINOR = 5000n; // €50.00
export const DEAL_ESCROW_MAX_MINOR = 5000000n; // €50,000.00

export function computeDealEscrowSplit(grossMinor: bigint) {
  return computeCommerceFeeSplit(grossMinor, DEAL_ESCROW_PLATFORM_FEE_BPS);
}

export const fundPartnershipEscrowSchema = z
  .object({
    grossMinor: z
      .number()
      .int()
      .min(Number(DEAL_ESCROW_MIN_MINOR))
      .max(Number(DEAL_ESCROW_MAX_MINOR)),
  })
  .strict();

export const submitEscrowDeliverableSchema = z
  .object({
    deliverableUrl: z.string().trim().min(8).max(500),
    deliverableNote: z.string().trim().max(500).optional().default(""),
    captionText: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export const settlePartnershipEscrowSchema = z
  .object({
    action: z.enum(["RELEASE", "REFUND"]),
    reason: z.string().trim().max(300).optional().default(""),
  })
  .strict();

// ============================================================================
// 4. Creator Spotlight Boost on /creators Directory (0 RU / 0 XP)
// ============================================================================

export const CREATOR_SPOTLIGHT_DURATIONS = [7, 14, 30] as const;
export type CreatorSpotlightDuration = (typeof CREATOR_SPOTLIGHT_DURATIONS)[number];

export const MAX_CONCURRENT_CREATOR_SPOTLIGHTS = 6;

export const CREATOR_SPOTLIGHT_PACKAGES: Record<
  CreatorSpotlightDuration,
  { durationDays: CreatorSpotlightDuration; feeMinor: bigint }
> = {
  7: { durationDays: 7, feeMinor: 1500n }, // €15.00
  14: { durationDays: 14, feeMinor: 2500n }, // €25.00
  30: { durationDays: 30, feeMinor: 4500n }, // €45.00
};

export const createCreatorSpotlightBoostSchema = z
  .object({
    durationDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).optional().default("USER_WALLET"),
  })
  .strict();

// ============================================================================
// 5. Verified Brand / Agency KYB Seal (€99/year, 4-Eyes MFA, Auto-Refund Reject)
// ============================================================================

export const KYB_VERIFICATION_FEE_MINOR = 9900n; // €99.00 / year

export const applyWorkspaceVerifiedBadgeSchema = z
  .object({
    legalName: z.string().trim().min(2).max(120),
    registrationRef: z
      .string()
      .trim()
      .min(3)
      .max(60)
      .regex(/^[A-Za-z0-9\s._/-]+$/, "Registration reference contains invalid characters"),
    websiteUrl: z.string().trim().min(8).max(400),
  })
  .strict();

export const reviewWorkspaceVerifiedBadgeSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT", "REVOKE"]),
    reviewNote: z.string().trim().min(3).max(300),
  })
  .strict();

// ============================================================================
// 6. Storefront Promo Codes (Exact BigInt Discount + Atomic Quota)
// ============================================================================

export const STORE_PROMO_DISCOUNT_TYPES = ["PERCENT", "FIXED_MINOR"] as const;
export type StorePromoDiscountType = (typeof STORE_PROMO_DISCOUNT_TYPES)[number];
export const MAX_STORE_PROMO_CODES = 20;

export function normalizeStorePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

export interface StorePromoDiscountResult {
  listPriceMinor: bigint;
  discountMinor: bigint;
  finalGrossMinor: bigint;
}

/**
 * Pure exact-BigInt storefront promo discount calculator.
 * Enforces CREATOR_STORE_MIN_PRICE_MINOR (€2.00) floor so ledger commerce never drops to 0 or negative.
 */
export function applyStorePromoDiscount(
  listPriceMinor: bigint,
  promo: { discountType: StorePromoDiscountType; discountValue: number },
): StorePromoDiscountResult {
  if (listPriceMinor < CREATOR_STORE_MIN_PRICE_MINOR) {
    throw new Error("INVALID_LIST_PRICE");
  }
  const rawDiscount =
    promo.discountType === "PERCENT"
      ? (listPriceMinor * BigInt(Math.max(1, Math.min(80, Math.trunc(promo.discountValue))))) / 100n
      : BigInt(Math.max(0, Math.trunc(promo.discountValue)));

  const maxAllowedDiscount = listPriceMinor - CREATOR_STORE_MIN_PRICE_MINOR;
  const discountMinor = rawDiscount > maxAllowedDiscount ? maxAllowedDiscount : rawDiscount;
  const finalGrossMinor = listPriceMinor - discountMinor;

  return {
    listPriceMinor,
    discountMinor,
    finalGrossMinor,
  };
}

export const createStorePromoCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform(normalizeStorePromoCode)
      .refine((v) => /^[A-Z0-9_-]{3,24}$/.test(v), "Code must be 3-24 chars (A-Z, 0-9, _, -)"),
    discountType: z.enum(STORE_PROMO_DISCOUNT_TYPES),
    discountValue: z.number().int().min(1).max(250000),
    maxUses: z.number().int().min(1).max(10000).optional().default(50),
    expiresAt: z
      .union([z.string().datetime(), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.discountType === "PERCENT" && (val.discountValue < 5 || val.discountValue > 80)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percent discount must be between 5% and 80%.",
      });
    }
    if (
      val.discountType === "FIXED_MINOR" &&
      (val.discountValue < 100 || val.discountValue > 250000)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Fixed discount must be between 100 and 250000 minor EUR cents.",
      });
    }
  });

export const updateStorePromoCodeSchema = z
  .object({
    active: z.boolean().optional(),
    maxUses: z.number().int().min(1).max(10000).optional(),
  })
  .strict();

// ============================================================================
// 7. Sponsored Event Co-Hosting (EventCoHost — P1 Roadmap)
// ============================================================================

export const EVENT_COHOST_ROLES = ["CO_HOST", "PROMOTER"] as const;
export type EventCoHostRole = (typeof EVENT_COHOST_ROLES)[number];
export const MAX_EVENT_COHOSTS = 5;

export const inviteEventCoHostSchema = z
  .object({
    creatorHandle: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .transform((v) => v.replace(/^@/, "").toLowerCase()),
    role: z.enum(EVENT_COHOST_ROLES).optional().default("CO_HOST"),
    note: z.string().trim().max(240).optional().default(""),
  })
  .strict();

export const respondEventCoHostSchema = z
  .object({
    decision: z.enum(["ACCEPT", "DECLINE"]),
  })
  .strict();

// ============================================================================
// 8. Commerce Velocity Guard (Anti-Abuse & AML Ceiling, 429 + Durable Audit)
// ============================================================================

export const COMMERCE_VELOCITY_MAX_DAILY_MINOR = 200000n; // €2,000.00 / 24h per buyer
export const COMMERCE_VELOCITY_MAX_HOURLY_TX = 15; // 15 commerce tx / 1h per buyer

export interface CommerceVelocityEvaluation {
  allowed: boolean;
  reasonCode: "DAILY_VOLUME_LIMIT" | "HOURLY_COUNT_LIMIT" | null;
  projected24hMinor: bigint;
  projected1hCount: number;
  dailyLimitMinor: bigint;
  hourlyCountLimit: number;
}

export function evaluateCommerceVelocity(input: {
  last24hMinor: bigint;
  last1hCount: number;
  incomingMinor: bigint;
}): CommerceVelocityEvaluation {
  const projected24hMinor = input.last24hMinor + input.incomingMinor;
  const projected1hCount = input.last1hCount + 1;

  if (projected1hCount > COMMERCE_VELOCITY_MAX_HOURLY_TX) {
    return {
      allowed: false,
      reasonCode: "HOURLY_COUNT_LIMIT",
      projected24hMinor,
      projected1hCount,
      dailyLimitMinor: COMMERCE_VELOCITY_MAX_DAILY_MINOR,
      hourlyCountLimit: COMMERCE_VELOCITY_MAX_HOURLY_TX,
    };
  }
  if (projected24hMinor > COMMERCE_VELOCITY_MAX_DAILY_MINOR) {
    return {
      allowed: false,
      reasonCode: "DAILY_VOLUME_LIMIT",
      projected24hMinor,
      projected1hCount,
      dailyLimitMinor: COMMERCE_VELOCITY_MAX_DAILY_MINOR,
      hourlyCountLimit: COMMERCE_VELOCITY_MAX_HOURLY_TX,
    };
  }
  return {
    allowed: true,
    reasonCode: null,
    projected24hMinor,
    projected1hCount,
    dailyLimitMinor: COMMERCE_VELOCITY_MAX_DAILY_MINOR,
    hourlyCountLimit: COMMERCE_VELOCITY_MAX_HOURLY_TX,
  };
}

// ============================================================================
// 9. XSS-Safe Vector .SVG Revenue P&L Breakdown Chart Builder
// ============================================================================

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const PNL_CHART_PALETTE = [
  "#edbd89",
  "#d99b66",
  "#7ecfa3",
  "#a797ec",
  "#e28c8c",
  "#8fc6e8",
  "#e8c97e",
  "#c6a47e",
  "#9fb4c7",
] as const;

export function buildRevenuePnlStackedSvg(input: {
  title: string;
  subtitle: string;
  totalEurFormatted: string;
  origins: { label: string; amountMinor: string; shareBps: number }[];
}): string {
  const safeTitle = escapeXml(input.title.slice(0, 80));
  const safeSub = escapeXml(input.subtitle.slice(0, 120));
  const safeTotal = escapeXml(input.totalEurFormatted.slice(0, 40));

  const barX = 28;
  const barY = 78;
  const barW = 664;
  const barH = 28;
  const rows = input.origins.slice(0, 9);
  const totalMinor = rows.reduce((s, r) => s + BigInt(r.amountMinor || "0"), 0n);

  let cursorX = barX;
  const segments: string[] = [];
  const legendItems: string[] = [];

  rows.forEach((row, idx) => {
    const color = PNL_CHART_PALETTE[idx % PNL_CHART_PALETTE.length];
    const amt = BigInt(row.amountMinor || "0");
    const segW =
      totalMinor > 0n && amt > 0n
        ? Math.max(4, Math.round((Number(amt) / Number(totalMinor)) * barW))
        : 0;
    if (segW > 0 && cursorX < barX + barW) {
      const clampedW = Math.min(segW, barX + barW - cursorX);
      segments.push(
        `<rect x="${cursorX}" y="${barY}" width="${clampedW}" height="${barH}" fill="${color}" />`,
      );
      cursorX += clampedW;
    }

    const col = idx % 3;
    const rowIdx = Math.floor(idx / 3);
    const lx = 28 + col * 224;
    const ly = 132 + rowIdx * 28;
    const pct = (row.shareBps / 100).toFixed(1);
    const label = escapeXml(`${row.label.slice(0, 22)} (${pct}%)`);
    legendItems.push(
      `<rect x="${lx}" y="${ly - 10}" width="10" height="10" rx="2" fill="${color}" />` +
        `<text x="${lx + 16}" y="${ly - 1}" fill="#f4f0e8" font-size="11" font-family="system-ui, sans-serif">${label}</text>`,
    );
  });

  if (segments.length === 0) {
    segments.push(
      `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="6" fill="#2a241f" />`,
    );
  }

  const height = 140 + Math.ceil(Math.max(1, rows.length) / 3) * 28 + 18;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${height}" viewBox="0 0 720 ${height}" role="img" aria-label="${safeTitle}">`,
    `<rect width="720" height="${height}" rx="16" fill="#12100d" stroke="#3b3127" stroke-width="1" />`,
    `<text x="28" y="34" fill="#f4f0e8" font-size="16" font-weight="600" font-family="system-ui, sans-serif">${safeTitle}</text>`,
    `<text x="28" y="54" fill="#b8aa99" font-size="11" font-family="system-ui, sans-serif">${safeSub}</text>`,
    `<text x="692" y="38" text-anchor="end" fill="#edbd89" font-size="16" font-weight="700" font-family="system-ui, sans-serif">${safeTotal}</text>`,
    `<g clip-path="url(#pnl-bar-clip)">${segments.join("")}</g>`,
    `<defs><clipPath id="pnl-bar-clip"><rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="6" /></clipPath></defs>`,
    `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="6" fill="none" stroke="#4c3e30" stroke-width="1" />`,
    ...legendItems,
    `</svg>`,
  ].join("");
}

// ============================================================================
// 10. Extended Public Ambient Stage Pages (+5 Detail & Trust Pages)
// ============================================================================

export type Pass29PublicStagePage =
  | "explore"
  | "deals"
  | "creators"
  | "packs"
  | "events"
  | "economy"
  | "pricing"
  | "offer_detail"
  | "event_detail"
  | "collection"
  | "status"
  | "guide";

export const PASS29_PUBLIC_STAGE_ARTWORKS: Record<Pass29PublicStagePage, string> = {
  explore: "/assets/hero/ruvora-flagship-1280.webp",
  deals: "/assets/hero/ruvora-flagship-1280.webp",
  creators: "/assets/orbs/ruvora-orb-960.webp",
  packs: "/assets/orbs/ruvora-orb-960.webp",
  events: "/assets/events/ruvora-event-1280.webp",
  economy: "/assets/orbs/ruvora-orb-960.webp",
  pricing: "/assets/hero/ruvora-flagship-1280.webp",
  offer_detail: "/assets/hero/ruvora-flagship-1280.webp",
  event_detail: "/assets/events/ruvora-event-1280.webp",
  collection: "/assets/orbs/ruvora-orb-960.webp",
  status: "/assets/orbs/ruvora-orb-960.webp",
  guide: "/assets/hero/ruvora-flagship-1280.webp",
};
