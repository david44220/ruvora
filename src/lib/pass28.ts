import { z } from "zod";
import { hasLegalDisclosure } from "./pass16";

// ============================================================================
// 1. Advertiser & Agency SaaS Plans (Operations-Only Capacity Tiers, 0 RU/XP)
// ============================================================================

export const SAAS_PLAN_CODES = ["FREE", "PRO", "AGENCY"] as const;
export type SaasPlanCode = (typeof SAAS_PLAN_CODES)[number];

export interface SaasPlanConfig {
  code: SaasPlanCode;
  monthlyFeeMinor: bigint;
  maxWorkspaceSeats: number;
  maxAlertRules: number;
  maxShortlists: number;
  whiteLabelEnabled: boolean;
}

export const SAAS_PLANS: Record<SaasPlanCode, SaasPlanConfig> = {
  FREE: {
    code: "FREE",
    monthlyFeeMinor: 0n,
    maxWorkspaceSeats: 3,
    maxAlertRules: 15,
    maxShortlists: 5,
    whiteLabelEnabled: false,
  },
  PRO: {
    code: "PRO",
    monthlyFeeMinor: 4900n, // €49.00 / month
    maxWorkspaceSeats: 10,
    maxAlertRules: 30,
    maxShortlists: 20,
    whiteLabelEnabled: false,
  },
  AGENCY: {
    code: "AGENCY",
    monthlyFeeMinor: 14900n, // €149.00 / month
    maxWorkspaceSeats: 50,
    maxAlertRules: 100,
    maxShortlists: 100,
    whiteLabelEnabled: true,
  },
};

export function getWorkspacePlanConfig(code: string | null | undefined): SaasPlanConfig {
  if (code === "PRO") return SAAS_PLANS.PRO;
  if (code === "AGENCY") return SAAS_PLANS.AGENCY;
  return SAAS_PLANS.FREE;
}

export function getCurrentBillingPeriodKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getBillingPeriodBounds(now: Date = new Date()): {
  periodKey: string;
  start: Date;
  end: Date;
} {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  return {
    periodKey: getCurrentBillingPeriodKey(now),
    start,
    end,
  };
}

export const updateWorkspaceSubscriptionSchema = z
  .object({
    planCode: z.enum(SAAS_PLAN_CODES),
    billingCycle: z.enum(["MONTHLY", "ANNUAL"]).optional().default("MONTHLY"),
    brandLabel: z.string().trim().max(60).optional().default(""),
    brandAccentHex: z
      .string()
      .trim()
      .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Must be a valid #RRGGBB hex color")
      .optional()
      .default(""),
    whiteLabelTheme: z
      .enum(["obsidian_gold", "ivory_gallery", "nocturne_bronze"])
      .optional()
      .default("obsidian_gold"),
    hideRuvoraFooter: z.boolean().optional().default(false),
  })
  .strict();

// ============================================================================
// 2. Featured Placement Boosts (Capped at 3 Active Platform-Wide, 0 RU/XP)
// ============================================================================

export const FEATURED_BOOST_DURATIONS = [7, 14] as const;
export type FeaturedBoostDuration = (typeof FEATURED_BOOST_DURATIONS)[number];

export const MAX_CONCURRENT_FEATURED_BOOSTS = 3;

export const FEATURED_BOOST_PACKAGES: Record<
  FeaturedBoostDuration,
  { durationDays: FeaturedBoostDuration; feeMinor: bigint }
> = {
  7: { durationDays: 7, feeMinor: 2900n }, // €29.00 for 7 days
  14: { durationDays: 14, feeMinor: 4900n }, // €49.00 for 14 days
};

export const createFeaturedBoostSchema = z
  .object({
    durationDays: z.union([z.literal(7), z.literal(14)]),
  })
  .strict();

// ============================================================================
// 3. Priority Review Pass (Queue Ordering Only, Zero Moderation Relaxation)
// ============================================================================

export const PRIORITY_REVIEW_FEE_MINOR = 1900n; // €19.00 flat fee
export const PRIORITY_REVIEW_TARGET_KINDS = ["CAMPAIGN", "EVENT"] as const;
export type PriorityReviewTargetKind = (typeof PRIORITY_REVIEW_TARGET_KINDS)[number];

// ============================================================================
// 4. Creator Storefront & Direct Support (Exact BigInt 5% Split, 0 RU/XP)
// ============================================================================

export const CREATOR_COMMERCE_PLATFORM_FEE_BPS = 500n; // 5.00%
export const CREATOR_STORE_MIN_PRICE_MINOR = 200n; // €2.00
export const CREATOR_STORE_MAX_PRICE_MINOR = 500000n; // €5,000.00
export const MAX_CREATOR_STORE_PRODUCTS = 12;

export const CREATOR_TIP_MIN_MINOR = 200n; // €2.00
export const CREATOR_TIP_MAX_MINOR = 50000n; // €500.00
export const CREATOR_TIP_PRESETS_MINOR = [200, 500, 1000, 2500, 5000] as const;

export const STORE_PRODUCT_KINDS = ["DIGITAL_LINK", "SERVICE_BRIEF"] as const;
export type StoreProductKind = (typeof STORE_PRODUCT_KINDS)[number];

export const COMMERCE_PAYMENT_SOURCES = ["USER_WALLET", "SIMULATED_CLEARING"] as const;
export type CommercePaymentSource = (typeof COMMERCE_PAYMENT_SOURCES)[number];

export interface CommerceFeeSplit {
  grossMinor: bigint;
  feeBps: bigint;
  platformFeeMinor: bigint;
  creatorNetMinor: bigint;
}

/**
 * Exact integer BigInt fee split for Creator Storefront sales and Direct Support tips.
 * Guarantees platformFeeMinor + creatorNetMinor === grossMinor with zero floating-point drift.
 */
export function computeCommerceFeeSplit(
  grossMinor: bigint,
  feeBps: bigint = CREATOR_COMMERCE_PLATFORM_FEE_BPS,
): CommerceFeeSplit {
  if (grossMinor <= 0n) {
    throw new Error("GROSS_MUST_BE_POSITIVE");
  }
  if (feeBps < 0n || feeBps > 5000n) {
    throw new Error("INVALID_FEE_BPS");
  }
  const platformFeeMinor = (grossMinor * feeBps) / 10000n;
  const creatorNetMinor = grossMinor - platformFeeMinor;
  if (creatorNetMinor <= 0n || platformFeeMinor + creatorNetMinor !== grossMinor) {
    throw new Error("INVALID_COMMERCE_SPLIT");
  }
  return {
    grossMinor,
    feeBps,
    platformFeeMinor,
    creatorNetMinor,
  };
}

export function slugifyStoreProductTitle(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  return base.length >= 2 ? base : "offer";
}

export const createStoreProductSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional().default(""),
    kind: z.enum(STORE_PRODUCT_KINDS).default("DIGITAL_LINK"),
    priceMinor: z
      .number()
      .int()
      .min(Number(CREATOR_STORE_MIN_PRICE_MINOR))
      .max(Number(CREATOR_STORE_MAX_PRICE_MINOR)),
    deliveryUrl: z
      .union([z.string().trim().max(400), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    active: z.boolean().optional().default(true),
    sortOrder: z.number().int().min(0).max(99).optional().default(0),
  })
  .strict();

export const updateStoreProductSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    kind: z.enum(STORE_PRODUCT_KINDS).optional(),
    priceMinor: z
      .number()
      .int()
      .min(Number(CREATOR_STORE_MIN_PRICE_MINOR))
      .max(Number(CREATOR_STORE_MAX_PRICE_MINOR))
      .optional(),
    deliveryUrl: z
      .union([z.string().trim().max(400), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    active: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(99).optional(),
  })
  .strict();

export const purchaseStoreProductSchema = z
  .object({
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).default("USER_WALLET"),
    buyerNote: z.string().trim().max(280).optional().default(""),
    promoCode: z.string().trim().max(32).optional().default(""),
  })
  .strict();

export const createSupportTipSchema = z
  .object({
    grossMinor: z
      .number()
      .int()
      .min(Number(CREATOR_TIP_MIN_MINOR))
      .max(Number(CREATOR_TIP_MAX_MINOR)),
    paymentSource: z.enum(COMMERCE_PAYMENT_SOURCES).default("USER_WALLET"),
    message: z.string().trim().max(240).optional().default(""),
    isPublic: z.boolean().optional().default(true),
  })
  .strict();

export const moderateSupportTipSchema = z
  .object({
    hiddenByCreator: z.boolean(),
  })
  .strict();

// ============================================================================
// 5. Deal Room Signed Collaboration Agreement (PartnershipAgreement)
// ============================================================================

export const PARTNERSHIP_AGREEMENT_STATUSES = [
  "DRAFT",
  "CREATOR_SIGNED",
  "EXECUTED",
  "VOIDED",
] as const;
export type PartnershipAgreementStatus = (typeof PARTNERSHIP_AGREEMENT_STATUSES)[number];

export const upsertPartnershipAgreementSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    deliverablesSummary: z.string().trim().min(10).max(1500),
    compensationLabel: z.string().trim().min(2).max(120),
    timelineLabel: z.string().trim().min(2).max(120),
    usageRightsLabel: z
      .string()
      .trim()
      .min(3)
      .max(240)
      .optional()
      .default("Organic social & owned channels — 90 days"),
  })
  .strict();

export const brandCounterSignAgreementSchema = z
  .object({
    token: z.string().trim().min(16).max(128),
    signerName: z.string().trim().min(2).max(80),
    signerEmail: z.string().trim().email().max(120),
    confirmTerms: z.literal(true),
  })
  .strict();

export function maskEmailForCertificate(email: string): string {
  const clean = email.trim().toLowerCase();
  const at = clean.indexOf("@");
  if (at <= 0) return "***";
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  const maskedLocal =
    local.length <= 2
      ? `${local[0] ?? "*"}*`
      : `${local.slice(0, 2)}${"*".repeat(Math.min(5, local.length - 2))}`;
  return `${maskedLocal}@${domain}`;
}

export function buildCanonicalAgreementTermsString(input: {
  inquiryId: string;
  creatorHandle: string;
  brandName: string;
  title: string;
  deliverablesSummary: string;
  compensationLabel: string;
  timelineLabel: string;
  usageRightsLabel: string;
}): string {
  return JSON.stringify({
    brandName: input.brandName.trim(),
    compensationLabel: input.compensationLabel.trim(),
    creatorHandle: input.creatorHandle.trim().toLowerCase(),
    deliverablesSummary: input.deliverablesSummary.trim(),
    inquiryId: input.inquiryId,
    timelineLabel: input.timelineLabel.trim(),
    title: input.title.trim(),
    usageRightsLabel: input.usageRightsLabel.trim(),
  });
}

// ============================================================================
// 6. Automated UGC Deliverable Proof Pre-Check (Static, 0 DB Writes, 0 SSRF)
// ============================================================================

export const ugcPrecheckRequestSchema = z
  .object({
    url: z.string().trim().min(4).max(500),
    captionText: z.string().trim().max(1500).optional().default(""),
    expectedPromoCode: z.string().trim().max(40).optional().default(""),
    expectedTrackingSlug: z.string().trim().max(80).optional().default(""),
    expectedCreatorHandle: z.string().trim().max(40).optional().default(""),
  })
  .strict();

export interface UgcPrecheckItem {
  code:
    | "HTTPS_SCHEME"
    | "SSRF_HOST_SAFE"
    | "IDN_HOMOGLYPH_SAFE"
    | "DOMAIN_NOT_BLOCKED"
    | "PLATFORM_RECOGNIZED"
    | "PROMO_CODE_PRESENT"
    | "TRACKING_SLUG_PRESENT"
    | "CREATOR_HANDLE_PRESENT"
    | "LEGAL_DISCLOSURE_PRESENT";
  passed: boolean;
  severity: "error" | "warn" | "info";
  detail: string;
}

export interface UgcPrecheckResult {
  valid: boolean;
  score: number;
  normalizedUrl: string | null;
  hostname: string | null;
  detectedPlatform: string;
  checks: UgcPrecheckItem[];
}

const KNOWN_UGC_PLATFORMS: { pattern: RegExp; name: string }[] = [
  { pattern: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, name: "YouTube" },
  { pattern: /(^|\.)tiktok\.com$/i, name: "TikTok" },
  { pattern: /(^|\.)instagram\.com$/i, name: "Instagram" },
  { pattern: /(^|\.)twitch\.tv$/i, name: "Twitch" },
  { pattern: /(^|\.)(x|twitter)\.com$/i, name: "X / Twitter" },
  { pattern: /(^|\.)linkedin\.com$/i, name: "LinkedIn" },
  { pattern: /(^|\.)vimeo\.com$/i, name: "Vimeo" },
  { pattern: /(^|\.)behance\.net$/i, name: "Behance" },
  { pattern: /(^|\.)github\.com$/i, name: "GitHub" },
];

function isPrivateOrUnsafeHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "::" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".lan") ||
    lower.endsWith(".home.arpa")
  ) {
    return true;
  }
  // IPv4 literal checks
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  // IPv6 ULA / link-local
  if (lower.includes(":") && /^(fe80:|fc|fd|::ffff:127\.|::ffff:10\.)/i.test(lower)) {
    return true;
  }
  return false;
}

export function evaluateUgcDeliverablePrecheck(input: {
  url: string;
  captionText?: string;
  expectedPromoCode?: string;
  expectedTrackingSlug?: string;
  expectedCreatorHandle?: string;
  blockedDomains?: readonly string[];
}): UgcPrecheckResult {
  const checks: UgcPrecheckItem[] = [];
  const rawUrl = input.url.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(rawUrl);
  } catch {
    parsed = null;
  }

  if (!parsed) {
    checks.push({
      code: "HTTPS_SCHEME",
      passed: false,
      severity: "error",
      detail: "URL syntax is invalid",
    });
    return {
      valid: false,
      score: 0,
      normalizedUrl: null,
      hostname: null,
      detectedPlatform: "Unknown",
      checks,
    };
  }

  const httpsOk = parsed.protocol === "https:";
  checks.push({
    code: "HTTPS_SCHEME",
    passed: httpsOk,
    severity: "error",
    detail: httpsOk ? "HTTPS scheme confirmed" : `Rejected scheme: ${parsed.protocol}`,
  });

  const hostname = parsed.hostname.toLowerCase();
  const hasCredsOrOddPort =
    Boolean(parsed.username || parsed.password) || (parsed.port !== "" && parsed.port !== "443");
  const ssrfSafe =
    !isPrivateOrUnsafeHostname(hostname) && !hasCredsOrOddPort && hostname.includes(".");
  checks.push({
    code: "SSRF_HOST_SAFE",
    passed: ssrfSafe,
    severity: "error",
    detail: ssrfSafe
      ? `Public host verified (${hostname})`
      : "Private, local, or unsafe host blocked",
  });

  const hasPunycodeOrNonAscii =
    hostname.includes("xn--") || /[^\x20-\x7e]/.test(rawUrl.split("/")[2] ?? hostname);
  checks.push({
    code: "IDN_HOMOGLYPH_SAFE",
    passed: !hasPunycodeOrNonAscii,
    severity: "error",
    detail: hasPunycodeOrNonAscii
      ? "Punycode / IDN homoglyph hostname flagged"
      : "Clean ASCII hostname",
  });

  const normalizedBlocked = (input.blockedDomains ?? [])
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const matchedBlock = normalizedBlocked.find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  checks.push({
    code: "DOMAIN_NOT_BLOCKED",
    passed: !matchedBlock,
    severity: "error",
    detail: matchedBlock ? `Domain blocked by platform policy (${matchedBlock})` : "Domain allowed",
  });

  const matchedPlatform = KNOWN_UGC_PLATFORMS.find((p) => p.pattern.test(hostname));
  const detectedPlatform = matchedPlatform ? matchedPlatform.name : "Web";
  checks.push({
    code: "PLATFORM_RECOGNIZED",
    passed: Boolean(matchedPlatform),
    severity: "info",
    detail: matchedPlatform
      ? `Recognized platform: ${matchedPlatform.name}`
      : "Custom HTTPS domain (non-standard social platform)",
  });

  const combinedText = `${rawUrl}\n${input.captionText ?? ""}`.toLowerCase();
  const expectedPromo = (input.expectedPromoCode ?? "").trim();
  if (expectedPromo) {
    const promoOk = combinedText.includes(expectedPromo.toLowerCase());
    checks.push({
      code: "PROMO_CODE_PRESENT",
      passed: promoOk,
      severity: "warn",
      detail: promoOk
        ? `Promo code ${expectedPromo} detected`
        : `Promo code ${expectedPromo} not detected`,
    });
  }

  const expectedSlug = (input.expectedTrackingSlug ?? "").trim();
  if (expectedSlug) {
    const slugClean = expectedSlug.replace(/^\/go\//i, "").toLowerCase();
    const slugOk = combinedText.includes(`/go/${slugClean}`) || combinedText.includes(slugClean);
    checks.push({
      code: "TRACKING_SLUG_PRESENT",
      passed: slugOk,
      severity: "warn",
      detail: slugOk
        ? `Tracking slug /go/${slugClean} detected`
        : `Tracking slug /go/${slugClean} missing`,
    });
  }

  const expectedHandle = (input.expectedCreatorHandle ?? "").trim().replace(/^@/, "");
  if (expectedHandle) {
    const handleOk = combinedText.includes(expectedHandle.toLowerCase());
    checks.push({
      code: "CREATOR_HANDLE_PRESENT",
      passed: handleOk,
      severity: "info",
      detail: handleOk
        ? `Creator @${expectedHandle} referenced`
        : `Handle @${expectedHandle} not found in URL/caption`,
    });
  }

  const caption = (input.captionText ?? "").trim();
  if (caption.length > 0) {
    const disclosureOk = hasLegalDisclosure(caption);
    checks.push({
      code: "LEGAL_DISCLOSURE_PRESENT",
      passed: disclosureOk,
      severity: "warn",
      detail: disclosureOk
        ? "Commercial disclosure tag detected"
        : "Add #ad / #publicité / #partenariat disclosure in caption",
    });
  }

  const hasError = checks.some((c) => c.severity === "error" && !c.passed);
  let score = hasError ? 0 : 70;
  if (!hasError) {
    if (matchedPlatform) score += 10;
    const bonusChecks = checks.filter(
      (c) =>
        c.code === "PROMO_CODE_PRESENT" ||
        c.code === "TRACKING_SLUG_PRESENT" ||
        c.code === "CREATOR_HANDLE_PRESENT" ||
        c.code === "LEGAL_DISCLOSURE_PRESENT",
    );
    if (bonusChecks.length === 0) {
      score = Math.min(100, score + 20);
    } else {
      const passedCount = bonusChecks.filter((c) => c.passed).length;
      score = Math.min(100, score + Math.round((passedCount / bonusChecks.length) * 20));
    }
  }

  return {
    valid: !hasError,
    score,
    normalizedUrl: hasError ? null : parsed.toString(),
    hostname,
    detectedPlatform,
    checks,
  };
}

// ============================================================================
// 7. Admin Revenue & Margin P&L Console by Ledger Origin (Exact BigInt)
// ============================================================================

export const REVENUE_ORIGIN_KINDS = [
  "ACTIVITY_VALIDATION",
  "SAAS_SUBSCRIPTION_FEE",
  "CREATOR_PRO_SUBSCRIPTION_FEE",
  "FEATURED_PLACEMENT_FEE",
  "CREATOR_SPOTLIGHT_FEE",
  "CREATOR_STORE_SALE",
  "CREATOR_SUPPORT_TIP",
  "CREATOR_MEMBERSHIP_FEE",
  "DEAL_ESCROW_FEE",
  "UGC_USAGE_LICENSE_FEE",
  "PRIORITY_REVIEW_FEE",
  "KYB_VERIFICATION_FEE",
] as const;
export type RevenueOriginKind = (typeof REVENUE_ORIGIN_KINDS)[number];

export interface RevenuePnlOriginRow {
  kind: string;
  txCount: number;
  amountMinor: string;
  shareBps: number;
}

export interface RevenuePnlSummary {
  totalPlatformRevenueMinor: string;
  distributionPoolMinor: string;
  totalEntriesCount: number;
  origins: RevenuePnlOriginRow[];
}

export function buildRevenuePnlSummary(input: {
  revenueEntries: readonly { kind: string; amountMinor: bigint }[];
  distributionPoolMinor: bigint;
}): RevenuePnlSummary {
  const byKind = new Map<string, { txCount: number; totalMinor: bigint }>();
  for (const canonical of REVENUE_ORIGIN_KINDS) {
    byKind.set(canonical, { txCount: 0, totalMinor: 0n });
  }

  let totalRevenue = 0n;
  for (const entry of input.revenueEntries) {
    const existing = byKind.get(entry.kind) ?? { txCount: 0, totalMinor: 0n };
    existing.txCount += 1;
    existing.totalMinor += entry.amountMinor;
    byKind.set(entry.kind, existing);
    totalRevenue += entry.amountMinor;
  }

  const origins: RevenuePnlOriginRow[] = [];
  for (const [kind, bucket] of byKind.entries()) {
    const shareBps =
      totalRevenue > 0n && bucket.totalMinor > 0n
        ? Number((bucket.totalMinor * 10000n) / totalRevenue)
        : 0;
    origins.push({
      kind,
      txCount: bucket.txCount,
      amountMinor: bucket.totalMinor.toString(),
      shareBps,
    });
  }

  return {
    totalPlatformRevenueMinor: totalRevenue.toString(),
    distributionPoolMinor: input.distributionPoolMinor.toString(),
    totalEntriesCount: input.revenueEntries.length,
    origins,
  };
}

// ============================================================================
// 8. Luxury UI State Constants (Workspace Lens, Frost Intensity, Public Stage)
// ============================================================================

export const WORKSPACE_LENS_OPTIONS = ["all", "creator", "advertiser", "admin"] as const;
export type WorkspaceLens = (typeof WORKSPACE_LENS_OPTIONS)[number];
export const WORKSPACE_LENS_STORAGE_KEY = "ruvora:workspace-lens";

export const GLASS_FROST_OPTIONS = ["light", "signature", "dense"] as const;
export type GlassFrostIntensity = (typeof GLASS_FROST_OPTIONS)[number];
export const GLASS_FROST_STORAGE_KEY = "ruvora:glass-frost";

export function normalizeWorkspaceLens(raw: string | null | undefined): WorkspaceLens {
  if (raw === "creator" || raw === "advertiser" || raw === "admin") return raw;
  return "all";
}

export function normalizeGlassFrost(raw: string | null | undefined): GlassFrostIntensity {
  if (raw === "light" || raw === "dense") return raw;
  return "signature";
}

/**
 * Strictly references only the 3 canonical Ruvora WebP artworks declared in VISUAL_ASSET_MANIFEST.md.
 */
export const CANONICAL_PUBLIC_STAGE_ARTWORKS = {
  heroBg: "/assets/hero/ruvora-flagship-1280.webp",
  heroCard: "/assets/orbs/ruvora-orb-960.webp",
  eventBanner: "/assets/events/ruvora-event-1280.webp",
} as const;

export const digestScheduleSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict();

export const DIGEST_MIN_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export function isDigestDue(lastSentAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!lastSentAt) return true;
  return now.getTime() - lastSentAt.getTime() >= DIGEST_MIN_INTERVAL_MS;
}
