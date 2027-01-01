import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  SAAS_PLANS,
  FEATURED_BOOST_PACKAGES,
  MAX_CONCURRENT_FEATURED_BOOSTS,
  PRIORITY_REVIEW_FEE_MINOR,
  CREATOR_COMMERCE_PLATFORM_FEE_BPS,
  getWorkspacePlanConfig,
  getCurrentBillingPeriodKey,
  getBillingPeriodBounds,
  updateWorkspaceSubscriptionSchema,
  createFeaturedBoostSchema,
  computeCommerceFeeSplit,
  slugifyStoreProductTitle,
  createStoreProductSchema,
  purchaseStoreProductSchema,
  createSupportTipSchema,
  upsertPartnershipAgreementSchema,
  brandCounterSignAgreementSchema,
  maskEmailForCertificate,
  buildCanonicalAgreementTermsString,
  evaluateUgcDeliverablePrecheck,
  buildRevenuePnlSummary,
  normalizeWorkspaceLens,
  normalizeGlassFrost,
  CANONICAL_PUBLIC_STAGE_ARTWORKS,
  isDigestDue,
  DIGEST_MIN_INTERVAL_MS,
} from "@/lib/pass28";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

describe("Pass 28 pure domain logic & cryptographic schemas", () => {
  it("defines exact BigInt SaaS plans, featured boost packages, and priority review fee", () => {
    expect(SAAS_PLANS.FREE.monthlyFeeMinor).toBe(0n);
    expect(SAAS_PLANS.PRO.monthlyFeeMinor).toBe(4900n);
    expect(SAAS_PLANS.AGENCY.monthlyFeeMinor).toBe(14900n);
    expect(SAAS_PLANS.AGENCY.whiteLabelEnabled).toBe(true);
    expect(SAAS_PLANS.PRO.whiteLabelEnabled).toBe(false);
    expect(getWorkspacePlanConfig("AGENCY").maxWorkspaceSeats).toBe(50);
    expect(getWorkspacePlanConfig("UNKNOWN").code).toBe("FREE");

    expect(FEATURED_BOOST_PACKAGES[7].feeMinor).toBe(2900n);
    expect(FEATURED_BOOST_PACKAGES[14].feeMinor).toBe(4900n);
    expect(MAX_CONCURRENT_FEATURED_BOOSTS).toBe(3);
    expect(PRIORITY_REVIEW_FEE_MINOR).toBe(1900n);

    const period = getBillingPeriodBounds(new Date("2026-12-15T10:00:00.000Z"));
    expect(period.periodKey).toBe("2026-12");
    expect(getCurrentBillingPeriodKey(new Date("2026-01-02T00:00:00.000Z"))).toBe("2026-01");
    expect(period.end.getTime()).toBeGreaterThan(period.start.getTime());
  });

  it("validates SaaS subscription and featured boost payloads strictly", () => {
    expect(
      updateWorkspaceSubscriptionSchema.safeParse({
        planCode: "AGENCY",
        brandLabel: "Maison Lumière Studio",
        brandAccentHex: "#d4a259",
      }).success,
    ).toBe(true);

    expect(
      updateWorkspaceSubscriptionSchema.safeParse({
        planCode: "AGENCY",
        brandAccentHex: "not-a-hex",
      }).success,
    ).toBe(false);

    expect(createFeaturedBoostSchema.safeParse({ durationDays: 7 }).success).toBe(true);
    expect(createFeaturedBoostSchema.safeParse({ durationDays: 14 }).success).toBe(true);
    expect(createFeaturedBoostSchema.safeParse({ durationDays: 30 }).success).toBe(false);
  });

  it("computes exact integer BigInt 500 bps commerce splits with zero rounding leakage", () => {
    expect(CREATOR_COMMERCE_PLATFORM_FEE_BPS).toBe(500n);
    for (const gross of [200n, 333n, 999n, 1500n, 4999n, 50000n, 500000n]) {
      const split = computeCommerceFeeSplit(gross);
      expect(split.platformFeeMinor + split.creatorNetMinor).toBe(gross);
      expect(split.creatorNetMinor).toBeGreaterThan(0n);
      expect(split.platformFeeMinor).toBe((gross * 500n) / 10000n);
    }

    expect(computeCommerceFeeSplit(10000n)).toEqual({
      grossMinor: 10000n,
      feeBps: 500n,
      platformFeeMinor: 500n,
      creatorNetMinor: 9500n,
    });
    expect(() => computeCommerceFeeSplit(0n)).toThrow("GROSS_MUST_BE_POSITIVE");
    expect(() => computeCommerceFeeSplit(-500n)).toThrow("GROSS_MUST_BE_POSITIVE");
    expect(() => computeCommerceFeeSplit(1000n, 6000n)).toThrow("INVALID_FEE_BPS");
  });

  it("validates creator storefront products, purchases, tips, and slug generation", () => {
    expect(slugifyStoreProductTitle("Pack LUTs Cinéma & Presets 2026!")).toBe(
      "pack-luts-cinema-presets-2026",
    );
    expect(slugifyStoreProductTitle("!!!")).toBe("offer");

    expect(
      createStoreProductSchema.safeParse({
        title: "Creator Notion Media Kit",
        description: "Editable Notion template + rate card",
        kind: "DIGITAL_LINK",
        priceMinor: 1900,
        deliveryUrl: "https://example.com/downloads/notion-kit",
      }).success,
    ).toBe(true);

    // Below €2 minimum or above €5,000 maximum
    expect(
      createStoreProductSchema.safeParse({
        title: "Too Cheap",
        kind: "DIGITAL_LINK",
        priceMinor: 100,
      }).success,
    ).toBe(false);
    expect(
      createStoreProductSchema.safeParse({
        title: "Too Expensive",
        kind: "DIGITAL_LINK",
        priceMinor: 600000,
      }).success,
    ).toBe(false);

    expect(purchaseStoreProductSchema.safeParse({ paymentSource: "USER_WALLET" }).success).toBe(
      true,
    );
    expect(
      createSupportTipSchema.safeParse({
        grossMinor: 500,
        paymentSource: "SIMULATED_CLEARING",
        message: "Merci pour tes guides créateurs !",
        isPublic: true,
      }).success,
    ).toBe(true);
    expect(createSupportTipSchema.safeParse({ grossMinor: 100 }).success).toBe(false);
    expect(createSupportTipSchema.safeParse({ grossMinor: 100000 }).success).toBe(false);
  });

  it("validates Deal Room agreement schemas, canonical hashing, and email masking", () => {
    expect(maskEmailForCertificate("alice.martin@brand.fr")).toBe("al*****@brand.fr");
    expect(maskEmailForCertificate("a@b.co")).toBe("a*@b.co");

    const parsed = upsertPartnershipAgreementSchema.safeParse({
      title: "Q1 Product Launch Reels & Story Package",
      deliverablesSummary:
        "2 vertical Reels (45s) + 3 Stories with tracked /go/ link & disclosure.",
      compensationLabel: "€1,200 fixed + campaign RU performance",
      timelineLabel: "Delivery within 14 days of brief approval",
    });
    expect(parsed.success).toBe(true);

    const canonical = buildCanonicalAgreementTermsString({
      inquiryId: "inq_1",
      creatorHandle: "Mira",
      brandName: "Maison Helios",
      title: "Q1 Launch",
      deliverablesSummary: "2 Reels + 3 Stories",
      compensationLabel: "€1,200",
      timelineLabel: "14 days",
      usageRightsLabel: "90 days organic",
    });
    expect(canonical).toContain('"creatorHandle":"mira"');

    expect(
      brandCounterSignAgreementSchema.safeParse({
        token: "a".repeat(32),
        signerName: "Claire Moreau",
        signerEmail: "claire@maisonhelios.fr",
        confirmTerms: true,
      }).success,
    ).toBe(true);
    expect(
      brandCounterSignAgreementSchema.safeParse({
        token: "a".repeat(32),
        signerName: "Claire Moreau",
        signerEmail: "claire@maisonhelios.fr",
        confirmTerms: false,
      }).success,
    ).toBe(false);
  });

  it("enforces Zero-SSRF, IDN Homoglyph, BlockedDomain, and promo checks in UGC Pre-Check", () => {
    const clean = evaluateUgcDeliverablePrecheck({
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      captionText:
        "Découvrez mon test complet avec le code MIRA20 via /go/mira-helios #publicité @mira",
      expectedPromoCode: "MIRA20",
      expectedTrackingSlug: "mira-helios",
      expectedCreatorHandle: "mira",
      blockedDomains: ["evil-phish.example"],
    });
    expect(clean.valid).toBe(true);
    expect(clean.score).toBe(100);
    expect(clean.detectedPlatform).toBe("YouTube");
    expect(clean.checks.every((c) => c.passed)).toBe(true);

    const ssrf = evaluateUgcDeliverablePrecheck({
      url: "https://127.0.0.1/internal",
    });
    expect(ssrf.valid).toBe(false);
    expect(ssrf.score).toBe(0);
    expect(ssrf.checks.find((c) => c.code === "SSRF_HOST_SAFE")?.passed).toBe(false);

    const metadata = evaluateUgcDeliverablePrecheck({
      url: "https://169.254.169.254/latest/meta-data/",
    });
    expect(metadata.valid).toBe(false);

    const httpOnly = evaluateUgcDeliverablePrecheck({
      url: "http://youtube.com/watch?v=abc",
    });
    expect(httpOnly.valid).toBe(false);
    expect(httpOnly.checks.find((c) => c.code === "HTTPS_SCHEME")?.passed).toBe(false);

    const punycode = evaluateUgcDeliverablePrecheck({
      url: "https://xn--pple-43d.com/promo",
    });
    expect(punycode.valid).toBe(false);
    expect(punycode.checks.find((c) => c.code === "IDN_HOMOGLYPH_SAFE")?.passed).toBe(false);

    const blocked = evaluateUgcDeliverablePrecheck({
      url: "https://sub.evil-phish.example/video",
      blockedDomains: ["evil-phish.example"],
    });
    expect(blocked.valid).toBe(false);
    expect(blocked.checks.find((c) => c.code === "DOMAIN_NOT_BLOCKED")?.passed).toBe(false);
  });

  it("aggregates exact BigInt Admin Revenue P&L across all 6 ledger origins", () => {
    const summary = buildRevenuePnlSummary({
      revenueEntries: [
        { kind: "ACTIVITY_VALIDATION", amountMinor: 3000n },
        { kind: "SAAS_SUBSCRIPTION_FEE", amountMinor: 4900n },
        { kind: "FEATURED_PLACEMENT_FEE", amountMinor: 2900n },
        { kind: "CREATOR_STORE_SALE", amountMinor: 100n },
        { kind: "CREATOR_SUPPORT_TIP", amountMinor: 50n },
        { kind: "PRIORITY_REVIEW_FEE", amountMinor: 1900n },
      ],
      distributionPoolMinor: 7000n,
    });
    expect(summary.totalPlatformRevenueMinor).toBe("12850");
    expect(summary.distributionPoolMinor).toBe("7000");
    expect(summary.totalEntriesCount).toBe(6);
    const sumRowAmounts = summary.origins.reduce((acc, r) => acc + BigInt(r.amountMinor), 0n);
    expect(sumRowAmounts).toBe(12850n);
  });

  it("normalizes Workspace Lens, Frost Intensity, Canonical Artworks, and 7-day Digest Scheduling", () => {
    expect(normalizeWorkspaceLens("creator")).toBe("creator");
    expect(normalizeWorkspaceLens("invalid")).toBe("all");
    expect(normalizeGlassFrost("light")).toBe("light");
    expect(normalizeGlassFrost("dense")).toBe("dense");
    expect(normalizeGlassFrost("unknown")).toBe("signature");
    expect(CANONICAL_PUBLIC_STAGE_ARTWORKS.heroBg).toBe("/assets/hero/ruvora-flagship-1280.webp");
    expect(CANONICAL_PUBLIC_STAGE_ARTWORKS.heroCard).toBe("/assets/orbs/ruvora-orb-960.webp");
    expect(CANONICAL_PUBLIC_STAGE_ARTWORKS.eventBanner).toBe(
      "/assets/events/ruvora-event-1280.webp",
    );

    const now = new Date("2026-12-31T12:00:00.000Z");
    expect(isDigestDue(null, now)).toBe(true);
    expect(isDigestDue(new Date(now.getTime() - DIGEST_MIN_INTERVAL_MS + 1000), now)).toBe(false);
    expect(isDigestDue(new Date(now.getTime() - DIGEST_MIN_INTERVAL_MS), now)).toBe(true);
  });

  it("verifies all 3 new Pass 28 cryptographic artifact schemas offline and detects tampering", () => {
    // 20th: ruvora.commerce_receipt.v1
    const commercePayload = {
      schema: "ruvora.commerce_receipt.v1",
      environment: "DEVELOPMENT_SIMULATED",
      commerceKind: "CREATOR_STORE_SALE",
      orderId: "ord_123",
      creatorHandle: "mira",
      grossMinor: "2000",
      platformFeeMinor: "100",
      creatorNetMinor: "1900",
      entriesSummary: [
        { index: 0, accountKind: "USER_PAYABLE", signedAmountMinor: "-2000" },
        { index: 1, accountKind: "PLATFORM_REVENUE", signedAmountMinor: "100" },
        { index: 2, accountKind: "USER_PAYABLE", signedAmountMinor: "1900" },
      ],
    };
    const commerceSha = createHash("sha256")
      .update(canonicalizeJson(commercePayload), "utf8")
      .digest("hex");
    const inspectedCommerce = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: commercePayload, canonicalPayloadSha256: commerceSha }),
    );
    expect(inspectedCommerce.kind).toBe("COMMERCE_RECEIPT_V1");
    expect(inspectedCommerce.zeroSumVerified).toBe(true);
    expect(inspectedCommerce.embeddedSha256).toBe(commerceSha);

    // Tampered split must fail zeroSumVerified
    const tamperedCommerce = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: { ...commercePayload, creatorNetMinor: "1950" },
        canonicalPayloadSha256: commerceSha,
      }),
    );
    expect(tamperedCommerce.kind).toBe("COMMERCE_RECEIPT_V1");
    expect(tamperedCommerce.zeroSumVerified).toBe(false);

    // 21st: ruvora.partnership_agreement.v1
    const agreementPayload = {
      schema: "ruvora.partnership_agreement.v1",
      environment: "DEVELOPMENT_SIMULATED",
      agreementId: "agr_123",
      title: "Spring Creator Sprint",
      status: "EXECUTED",
      termsHashSha256: "a".repeat(64),
    };
    const agreementSha = createHash("sha256")
      .update(canonicalizeJson(agreementPayload), "utf8")
      .digest("hex");
    const inspectedAgreement = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: agreementPayload, canonicalPayloadSha256: agreementSha }),
    );
    expect(inspectedAgreement.kind).toBe("PARTNERSHIP_AGREEMENT_V1");
    expect(inspectedAgreement.embeddedSha256).toBe(agreementSha);

    // 22nd: ruvora.revenue_pnl_report.v1
    const pnlPayload = {
      schema: "ruvora.revenue_pnl_report.v1",
      environment: "DEVELOPMENT_SIMULATED",
      totalPlatformRevenueMinor: "7800",
      totalEntriesCount: 2,
      origins: [
        { kind: "SAAS_SUBSCRIPTION_FEE", txCount: 1, amountMinor: "4900", shareBps: 6282 },
        { kind: "FEATURED_PLACEMENT_FEE", txCount: 1, amountMinor: "2900", shareBps: 3718 },
      ],
    };
    const pnlSha = createHash("sha256").update(canonicalizeJson(pnlPayload), "utf8").digest("hex");
    const inspectedPnl = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: pnlPayload, canonicalPayloadSha256: pnlSha }),
    );
    expect(inspectedPnl.kind).toBe("REVENUE_PNL_REPORT_V1");
    expect(inspectedPnl.reserveConservedVerified).toBe(true);

    const tamperedPnl = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: { ...pnlPayload, totalPlatformRevenueMinor: "9999" },
        canonicalPayloadSha256: pnlSha,
      }),
    );
    expect(tamperedPnl.reserveConservedVerified).toBe(false);
  });
});
