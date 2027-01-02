import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { summarizeThreatRadar } from "@/lib/pass21";
import { buildRevenuePnlSummary, REVENUE_ORIGIN_KINDS } from "@/lib/pass28";
import {
  AMBIENT_DEPTH_OPTIONS,
  buildVerificationAuditReportJson,
  COMMERCIAL_TERMS_CATALOG,
  computeEscrowDisputeSplit,
  computeStoreBundlePrice,
  computeUgcLicenseSplit,
  createClubTierSchema,
  createMediaKitLinkSchema,
  createStoreBundleSchema,
  createWorkspaceApiKeySchema,
  DEAL_AGREEMENT_TEMPLATES,
  normalizeAmbientDepth,
  slugifyClubTierName,
  validateEscrowMilestones,
  VERIFIABLE_SCHEMA_COUNT,
} from "@/lib/pass30";

describe("Pass 30 — Pure Domain Logic, BigInt Conservation, 24th & 25th Schemas", () => {
  it("computes storefront bundle price with exact BigInt math and enforces €2.00 floor", () => {
    const res = computeStoreBundlePrice([1500n, 2500n, 1000n], 25);
    expect(res.individualTotalMinor).toBe(5000n);
    expect(res.discountMinor).toBe(1250n);
    expect(res.bundlePriceMinor).toBe(3750n);
    expect(res.discountMinor + res.bundlePriceMinor).toBe(res.individualTotalMinor);

    // Enforces €2.00 floor even with 40% discount on two €2.00 items -> 400 - 160 = 240 (>= 200)
    const low = computeStoreBundlePrice([200n, 200n], 40);
    expect(low.bundlePriceMinor).toBe(240n);
    expect(low.bundlePriceMinor).toBeGreaterThanOrEqual(200n);

    expect(() => computeStoreBundlePrice([1000n], 20)).toThrow("INVALID_BUNDLE_PRODUCT_COUNT");
    expect(() => computeStoreBundlePrice([1000n, 1000n], 10)).toThrow("INVALID_BUNDLE_DISCOUNT");
    expect(() => computeStoreBundlePrice([1000n, 1000n], 45)).toThrow("INVALID_BUNDLE_DISCOUNT");
  });

  it("validates 2-4 multi-milestone escrow splits with exact BigInt sum conservation", () => {
    const validated = validateEscrowMilestones(100000n, [
      { title: "Script & Concept", amountMinor: 30000n },
      { title: "Draft Delivery", amountMinor: 30000n },
      { title: "Final Publication", amountMinor: 40000n },
    ]);
    expect(validated).toHaveLength(3);
    expect(validated.map((m) => m.sequence)).toEqual([1, 2, 3]);
    expect(validated.reduce((a, b) => a + b.amountMinor, 0n)).toBe(100000n);

    expect(() =>
      validateEscrowMilestones(100000n, [
        { title: "Milestone A", amountMinor: 50000n },
        { title: "Milestone B", amountMinor: 49999n },
      ]),
    ).toThrow("MILESTONE_SUM_MISMATCH");

    expect(() =>
      validateEscrowMilestones(50000n, [{ title: "Only One", amountMinor: 50000n }]),
    ).toThrow("INVALID_MILESTONE_COUNT");
  });

  it("computes UGC paid-media license 92% creator / 8% platform exact split", () => {
    const split = computeUgcLicenseSplit(50000n);
    expect(split.platformFeeMinor).toBe(4000n);
    expect(split.creatorNetMinor).toBe(46000n);
    expect(split.platformFeeMinor + split.creatorNetMinor).toBe(50000n);

    const odd = computeUgcLicenseSplit(2533n);
    expect(odd.platformFeeMinor + odd.creatorNetMinor).toBe(2533n);

    expect(() => computeUgcLicenseSplit(1000n)).toThrow("INVALID_LICENSE_AMOUNT");
  });

  it("computes 4-Eyes Deal Escrow Dispute splits with exact BigInt conservation", () => {
    const fullCreator = computeEscrowDisputeSplit(100000n, "RELEASE_TO_CREATOR");
    expect(fullCreator.brandRefundMinor).toBe(0n);
    expect(fullCreator.platformFeeMinor).toBe(8000n);
    expect(fullCreator.creatorNetMinor).toBe(92000n);
    expect(
      fullCreator.creatorNetMinor + fullCreator.platformFeeMinor + fullCreator.brandRefundMinor,
    ).toBe(100000n);

    const fullRefund = computeEscrowDisputeSplit(100000n, "REFUND_TO_BRAND");
    expect(fullRefund.brandRefundMinor).toBe(100000n);
    expect(fullRefund.platformFeeMinor).toBe(0n);
    expect(fullRefund.creatorNetMinor).toBe(0n);

    const custom = computeEscrowDisputeSplit(33333n, "CUSTOM_SPLIT", 6000);
    expect(custom.creatorGrossShareMinor).toBe(19999n);
    expect(custom.brandRefundMinor).toBe(13334n);
    expect(custom.platformFeeMinor).toBe(1599n);
    expect(custom.creatorNetMinor).toBe(18400n);
    expect(custom.creatorNetMinor + custom.platformFeeMinor + custom.brandRefundMinor).toBe(33333n);

    expect(() => computeEscrowDisputeSplit(10000n, "CUSTOM_SPLIT", 10001)).toThrow(
      "INVALID_CREATOR_SHARE_BPS",
    );
  });

  it("provides 4 bilingual Deal Room Agreement templates with Law 2023-451 / FTC disclosures", () => {
    expect(DEAL_AGREEMENT_TEMPLATES).toHaveLength(4);
    for (const tpl of DEAL_AGREEMENT_TEMPLATES) {
      expect(tpl.deliverablesEn).toMatch(/2023-451|FTC/i);
      expect(tpl.deliverablesFr).toMatch(/2023-451|FTC/i);
      expect(tpl.titleEn.length).toBeGreaterThan(5);
      expect(tpl.titleFr.length).toBeGreaterThan(5);
    }
  });

  it("registers 24th (ruvora.ugc_usage_license.v1) and 25th (ruvora.annual_tax_summary.v1) verifiable schemas", () => {
    const ugcPayload = {
      schema: "ruvora.ugc_usage_license.v1",
      environment: "DEVELOPMENT_SIMULATED",
      licenseId: "lic_test_1",
      assetTitle: "Hook 9:16",
      durationDays: 90,
      grossMinor: "50000",
      platformFeeMinor: "4000",
      creatorNetMinor: "46000",
      zeroRuMinted: true,
      zeroXpMinted: true,
      entriesSummary: [
        { accountKind: "USER_AVAILABLE", signedAmountMinor: "-50000" },
        { accountKind: "USER_AVAILABLE", signedAmountMinor: "46000" },
        { accountKind: "PLATFORM_REVENUE", signedAmountMinor: "4000" },
      ],
    };
    const ugcCanonical = canonicalizeJson(ugcPayload);
    const ugcSha = createHash("sha256").update(ugcCanonical, "utf8").digest("hex");
    const ugcInspected = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: ugcPayload, canonicalPayloadSha256: ugcSha }),
    );
    expect(ugcInspected.kind).toBe("UGC_USAGE_LICENSE_V1");
    expect(ugcInspected.zeroSumVerified).toBe(true);
    expect(ugcInspected.embeddedSha256).toBe(ugcSha);

    const taxPayload = {
      schema: "ruvora.annual_tax_summary.v1",
      environment: "DEVELOPMENT_SIMULATED",
      taxYear: 2027,
      holderHandle: "mira",
      totalGrossCreditsMinor: "125000",
      nonTaxAdviceDisclaimer: true,
      categories: [
        { code: "VALIDATED_ACTIVITIES", amountMinor: "45000" },
        { code: "STOREFRONT", amountMinor: "30000" },
        { code: "CREATOR_CLUB", amountMinor: "20000" },
        { code: "UGC_LICENSE", amountMinor: "30000" },
      ],
    };
    const taxCanonical = canonicalizeJson(taxPayload);
    const taxSha = createHash("sha256").update(taxCanonical, "utf8").digest("hex");
    const taxInspected = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: taxPayload, canonicalPayloadSha256: taxSha }),
    );
    expect(taxInspected.kind).toBe("ANNUAL_TAX_SUMMARY_V1");
    expect(taxInspected.reserveConservedVerified).toBe(true);
    expect(taxInspected.embeddedSha256).toBe(taxSha);

    // Tampered category total fails conservation check
    const tamperedTax = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: { ...taxPayload, totalGrossCreditsMinor: "999999" },
        canonicalPayloadSha256: taxSha,
      }),
    );
    expect(tamperedTax.reserveConservedVerified).toBe(false);
  });

  it("extends Admin Threat Radar to 14 tiles (apiKeyAnomalies) and Revenue P&L to 12 origins", () => {
    const radar = summarizeThreatRadar(
      "24h",
      {
        loginBurstCount: 0,
        payoutCooldownBlockedCount: 0,
        ssrfBlockedCount: 0,
        cspViolationCount: 0,
        panicLockCount: 0,
        circuitBreakerBlockedCount: 0,
        apiKeyAnomalies: 3,
      },
      false,
    );
    expect(radar.apiKeyAnomalies).toBe(3);
    expect(radar.totalAlerts).toBe(3);
    expect(radar.severity).toBe("CRITICAL");

    expect(REVENUE_ORIGIN_KINDS).toHaveLength(12);
    expect(REVENUE_ORIGIN_KINDS).toContain("CREATOR_MEMBERSHIP_FEE");
    expect(REVENUE_ORIGIN_KINDS).toContain("UGC_USAGE_LICENSE_FEE");

    const pnl = buildRevenuePnlSummary({
      revenueEntries: [
        { kind: "CREATOR_MEMBERSHIP_FEE", amountMinor: 500n },
        { kind: "UGC_USAGE_LICENSE_FEE", amountMinor: 4000n },
      ],
      distributionPoolMinor: 10000n,
    });
    expect(pnl.totalPlatformRevenueMinor).toBe("4500");
    expect(pnl.origins).toHaveLength(12);
  });

  it("validates strict Zod schemas, Ambient Depth, Commercial Terms Catalog, and Verifier V5 Report", () => {
    expect(slugifyClubTierName("Cercle Privé #1")).toBe("cercle-prive-1");
    expect(
      createClubTierSchema.safeParse({
        name: "Backstage",
        monthlyPriceMinor: 900,
        perks: ["Monthly template"],
      }).success,
    ).toBe(true);
    expect(
      createClubTierSchema.safeParse({
        name: "Too cheap",
        monthlyPriceMinor: 100,
        perks: ["x"],
      }).success,
    ).toBe(false);

    expect(
      createStoreBundleSchema.safeParse({
        title: "Starter Pack",
        productIds: ["prod_a", "prod_b"],
        discountPct: 20,
      }).success,
    ).toBe(true);

    expect(
      createMediaKitLinkSchema.safeParse({
        label: "Brand Pitch",
        durationDays: 7,
        pin: "123456",
      }).success,
    ).toBe(true);
    expect(
      createMediaKitLinkSchema.safeParse({
        label: "Bad Pin",
        durationDays: 7,
        pin: "12ab",
      }).success,
    ).toBe(false);

    expect(
      createWorkspaceApiKeySchema.safeParse({
        label: "BI Sync",
        scopes: ["campaigns:read", "analytics:read"],
      }).success,
    ).toBe(true);

    expect(AMBIENT_DEPTH_OPTIONS).toEqual(["subtle", "cinema", "gallery"]);
    expect(normalizeAmbientDepth("gallery")).toBe("gallery");
    expect(normalizeAmbientDepth("unknown")).toBe("cinema");
    expect(Object.keys(COMMERCIAL_TERMS_CATALOG)).toHaveLength(6);

    const report = buildVerificationAuditReportJson({
      items: [
        {
          label: "license.json",
          kind: "UGC_USAGE_LICENSE_V1",
          shaMatches: true,
          ed25519Status: "VERIFIED",
          keyPinMatched: true,
          zeroSumVerified: true,
          reserveConservedVerified: null,
          passed: true,
        },
      ],
    });
    expect(report.supportedSchemasCount).toBe(VERIFIABLE_SCHEMA_COUNT);
    expect(VERIFIABLE_SCHEMA_COUNT).toBe(25);
    expect(report.summary.allPassed).toBe(true);
  });
});
