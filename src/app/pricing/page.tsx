import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { publicSiteOrigin } from "@/lib/seo";
import { getPublicPricingOverview } from "@/server/pass29";
import {
  PricingPageScreen,
  type PublicPricingData,
} from "@/components/pass29-pricing-and-public-ux";
import {
  FEATURED_BOOST_PACKAGES,
  MAX_CONCURRENT_FEATURED_BOOSTS,
  PRIORITY_REVIEW_FEE_MINOR,
  SAAS_PLANS,
} from "@/lib/pass28";
import {
  CREATOR_PLANS,
  CREATOR_SPOTLIGHT_PACKAGES,
  DEAL_ESCROW_PLATFORM_FEE_BPS,
  KYB_VERIFICATION_FEE_MINOR,
  MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
  WORKSPACE_ANNUAL_FEES_MINOR,
} from "@/lib/pass29";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const origin = publicSiteOrigin();
  return {
    title: `${m.p29PricingTitle} · Ruvora`,
    description: m.p29PricingSubtitle,
    alternates: { canonical: `${origin}/pricing` },
    openGraph: {
      title: `${m.p29PricingTitle} · Ruvora`,
      description: m.p29PricingSubtitle,
      url: `${origin}/pricing`,
    },
  };
}

function buildFallbackPricing(): PublicPricingData {
  return {
    currency: "EUR",
    development: false,
    annualDiscountPct: 17,
    creatorPlans: Object.values(CREATOR_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: p.annualFeeMinor.toString(),
      commerceFeeBps: Number(p.commerceFeeBps),
      maxStoreProducts: p.maxStoreProducts,
      maxAlertRules: p.maxAlertRules,
      whiteLabelMediaKit: p.whiteLabelMediaKit,
    })),
    workspacePlans: Object.values(SAAS_PLANS).map((p) => ({
      code: p.code,
      monthlyFeeMinor: p.monthlyFeeMinor.toString(),
      annualFeeMinor: WORKSPACE_ANNUAL_FEES_MINOR[p.code].toString(),
      maxWorkspaceSeats: p.maxWorkspaceSeats,
      maxAlertRules: p.maxAlertRules,
      maxShortlists: p.maxShortlists,
      whiteLabelEnabled: p.whiteLabelEnabled,
    })),
    addOns: {
      dealEscrowFeeBps: Number(DEAL_ESCROW_PLATFORM_FEE_BPS),
      priorityReviewFeeMinor: PRIORITY_REVIEW_FEE_MINOR.toString(),
      kybVerificationFeeMinor: KYB_VERIFICATION_FEE_MINOR.toString(),
      featuredPlacementPackages: Object.values(FEATURED_BOOST_PACKAGES).map((p) => ({
        durationDays: p.durationDays,
        feeMinor: p.feeMinor.toString(),
      })),
      creatorSpotlightPackages: Object.values(CREATOR_SPOTLIGHT_PACKAGES).map((p) => ({
        durationDays: p.durationDays,
        feeMinor: p.feeMinor.toString(),
      })),
    },
    availability: {
      featuredSlotsUsed: 0,
      featuredSlotsMax: MAX_CONCURRENT_FEATURED_BOOSTS,
      spotlightSlotsUsed: 0,
      spotlightSlotsMax: MAX_CONCURRENT_CREATOR_SPOTLIGHTS,
    },
  };
}

export default async function PricingPage() {
  let data: PublicPricingData = buildFallbackPricing();
  try {
    data = await getPublicPricingOverview();
  } catch {
    // Safe fallback when DB is unavailable at static build time
  }
  return <PricingPageScreen data={data} />;
}
