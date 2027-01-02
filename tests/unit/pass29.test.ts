import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  applyStorePromoDiscount,
  buildRevenuePnlStackedSvg,
  COMMERCE_VELOCITY_MAX_DAILY_MINOR,
  COMMERCE_VELOCITY_MAX_HOURLY_TX,
  computeCreatorProRoiBreakEven,
  computeDealEscrowSplit,
  CREATOR_PLANS,
  CREATOR_SPOTLIGHT_PACKAGES,
  createStorePromoCodeSchema,
  evaluateCommerceVelocity,
  getBillingCyclePeriodBounds,
  getCreatorPlanFeeMinor,
  getWorkspacePlanFeeMinor,
  KYB_VERIFICATION_FEE_MINOR,
  PASS29_PUBLIC_STAGE_ARTWORKS,
  WORKSPACE_ANNUAL_FEES_MINOR,
} from "../../src/lib/pass29";
import { buildRevenuePnlSummary, REVENUE_ORIGIN_KINDS } from "../../src/lib/pass28";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "../../src/lib/pass18";
import { pass29En, pass29Fr } from "../../src/i18n/pass29";

describe("Pass 29 pure domain math, security invariants, schemas & SVG chart", () => {
  it("1. Annual SaaS pricing & Creator Pro break-even ROI use exact BigInt with 0 RU/XP", () => {
    expect(getWorkspacePlanFeeMinor("PRO", "MONTHLY")).toBe(4900n);
    expect(getWorkspacePlanFeeMinor("PRO", "ANNUAL")).toBe(49000n);
    expect(getWorkspacePlanFeeMinor("AGENCY", "ANNUAL")).toBe(149000n);
    expect(WORKSPACE_ANNUAL_FEES_MINOR.FREE).toBe(0n);

    expect(getCreatorPlanFeeMinor("CREATOR_PRO", "MONTHLY")).toBe(1900n);
    expect(getCreatorPlanFeeMinor("CREATOR_PRO", "ANNUAL")).toBe(19000n);
    expect(CREATOR_PLANS.FREE.commerceFeeBps).toBe(500n);
    expect(CREATOR_PLANS.CREATOR_PRO.commerceFeeBps).toBe(300n);

    // Below break-even (€500/mo): Standard 5% = €25 vs Pro 3% (€15) + €19 = €34 -> Standard cheaper
    const low = computeCreatorProRoiBreakEven(50000n, "MONTHLY");
    expect(low.standardFeeMinor).toBe(2500n);
    expect(low.totalProCostMinor).toBe(3400n);
    expect(low.profitable).toBe(false);
    expect(low.breakEvenMonthlyGrossMinor).toBe(95000n);
    expect(low.zeroRuOrXpGranted).toBe(true);

    // Above break-even (€2,000/mo): Standard 5% = €100 vs Pro 3% (€60) + €19 = €79 -> saves €21/mo
    const high = computeCreatorProRoiBreakEven(200000n, "MONTHLY");
    expect(high.standardFeeMinor).toBe(10000n);
    expect(high.totalProCostMinor).toBe(7900n);
    expect(high.netMonthlyDeltaMinor).toBe(2100n);
    expect(high.profitable).toBe(true);

    // Annual cycle period bounds
    const annualBounds = getBillingCyclePeriodBounds("ANNUAL", new Date("2027-06-15T12:00:00Z"));
    expect(annualBounds.periodKey).toBe("2027-AN");
    expect(annualBounds.start.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(annualBounds.end.toISOString()).toBe("2028-01-01T00:00:00.000Z");
  });

  it("2. Deal Room Partnership Escrow exact BigInt 92% / 8% conservation & Spotlight/KYB fees", () => {
    for (const gross of [5000n, 12345n, 99999n, 5000000n]) {
      const split = computeDealEscrowSplit(gross);
      expect(split.feeBps).toBe(800n);
      expect(split.platformFeeMinor + split.creatorNetMinor).toBe(gross);
      expect(split.creatorNetMinor).toBeGreaterThan(0n);
    }
    expect(CREATOR_SPOTLIGHT_PACKAGES[7].feeMinor).toBe(1500n);
    expect(CREATOR_SPOTLIGHT_PACKAGES[14].feeMinor).toBe(2500n);
    expect(CREATOR_SPOTLIGHT_PACKAGES[30].feeMinor).toBe(4500n);
    expect(KYB_VERIFICATION_FEE_MINOR).toBe(9900n);
  });

  it("3. Storefront promo codes enforce exact BigInt discounts & €2.00 floor", () => {
    // 25% off €20.00 => €5.00 off => €15.00 final
    const pct = applyStorePromoDiscount(2000n, { discountType: "PERCENT", discountValue: 25 });
    expect(pct.discountMinor).toBe(500n);
    expect(pct.finalGrossMinor).toBe(1500n);

    // Fixed €50.00 off a €10.00 product clamps at €2.00 minimum floor (€8.00 max discount)
    const clamped = applyStorePromoDiscount(1000n, {
      discountType: "FIXED_MINOR",
      discountValue: 5000,
    });
    expect(clamped.discountMinor).toBe(800n);
    expect(clamped.finalGrossMinor).toBe(200n);

    // Validation rejects >80% or <5% percent discounts
    expect(
      createStorePromoCodeSchema.safeParse({
        code: "vip20",
        discountType: "PERCENT",
        discountValue: 20,
      }).success,
    ).toBe(true);
    expect(
      createStorePromoCodeSchema.safeParse({
        code: "FREE99",
        discountType: "PERCENT",
        discountValue: 99,
      }).success,
    ).toBe(false);
  });

  it("4. Commerce Velocity Guard blocks >€2,000/24h or >15 tx/1h deterministically", () => {
    expect(
      evaluateCommerceVelocity({
        last24hMinor: 100000n,
        last1hCount: 3,
        incomingMinor: 50000n,
      }).allowed,
    ).toBe(true);

    const volBlocked = evaluateCommerceVelocity({
      last24hMinor: COMMERCE_VELOCITY_MAX_DAILY_MINOR - 100n,
      last1hCount: 2,
      incomingMinor: 500n,
    });
    expect(volBlocked.allowed).toBe(false);
    expect(volBlocked.reasonCode).toBe("DAILY_VOLUME_LIMIT");

    const cntBlocked = evaluateCommerceVelocity({
      last24hMinor: 5000n,
      last1hCount: COMMERCE_VELOCITY_MAX_HOURLY_TX,
      incomingMinor: 200n,
    });
    expect(cntBlocked.allowed).toBe(false);
    expect(cntBlocked.reasonCode).toBe("HOURLY_COUNT_LIMIT");
  });

  it("5. 23rd verifiable schema ruvora.deal_escrow_settlement.v1 checks exact zero-sum & tamper detection", () => {
    const payload = {
      schema: "ruvora.deal_escrow_settlement.v1",
      environment: "DEVELOPMENT_SIMULATED",
      escrowId: "esc_test_1",
      agreementId: "agr_test_1",
      creatorHandle: "mira",
      status: "RELEASED",
      grossMinor: "100000",
      platformFeeBps: 800,
      platformFeeMinor: "8000",
      creatorNetMinor: "92000",
      zeroRuMinted: true,
      zeroXpMinted: true,
      entriesSummary: [
        { index: 0, accountKind: "CAMPAIGN_ESCROW", signedAmountMinor: "-100000" },
        { index: 1, accountKind: "PLATFORM_REVENUE", signedAmountMinor: "8000" },
        { index: 2, accountKind: "USER_PAYABLE", signedAmountMinor: "92000" },
      ],
    };
    const sha = createHash("sha256").update(canonicalizeJson(payload)).digest("hex");
    const envelope = JSON.stringify({
      schema: "ruvora.deal_escrow_settlement.v1",
      payload,
      canonicalPayloadSha256: sha,
    });
    const inspected = inspectVerifiableJsonArtifact(envelope);
    expect(inspected.kind).toBe("DEAL_ESCROW_SETTLEMENT_V1");
    expect(inspected.zeroSumVerified).toBe(true);
    expect(inspected.embeddedSha256).toBe(sha);

    // Tampered non-zero-sum entry fails verification
    const bad = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: "ruvora.deal_escrow_settlement.v1",
        payload: { ...payload, creatorNetMinor: "93000" },
        canonicalPayloadSha256: sha,
      }),
    );
    expect(bad.zeroSumVerified).toBe(false);
  });

  it("6. XSS-safe Revenue P&L SVG builder escapes hostile payloads and supports all 10 origins", () => {
    expect(REVENUE_ORIGIN_KINDS).toContain("CREATOR_PRO_SUBSCRIPTION_FEE");
    expect(REVENUE_ORIGIN_KINDS).toContain("DEAL_ESCROW_FEE");
    expect(REVENUE_ORIGIN_KINDS).toContain("CREATOR_SPOTLIGHT_FEE");
    expect(REVENUE_ORIGIN_KINDS).toContain("KYB_VERIFICATION_FEE");

    const pnl = buildRevenuePnlSummary({
      revenueEntries: [
        { kind: "CREATOR_PRO_SUBSCRIPTION_FEE", amountMinor: 1900n },
        { kind: "DEAL_ESCROW_FEE", amountMinor: 8000n },
        { kind: "KYB_VERIFICATION_FEE", amountMinor: 9900n },
      ],
      distributionPoolMinor: 50000n,
    });
    expect(pnl.totalPlatformRevenueMinor).toBe("19800");

    const svg = buildRevenuePnlStackedSvg({
      title: `<script>alert(1)</script> Revenue P&L`,
      subtitle: `" onload="alert(2)`,
      totalEurFormatted: "198.00 EUR",
      origins: pnl.origins.map((o) => ({
        label: o.kind,
        amountMinor: o.amountMinor,
        shareBps: o.shareBps,
      })),
    });
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain(`" onload=`);
    expect(svg).toContain("&lt;script&gt;");
  });

  it("7. Extended Public Ambient Stage references exclusively the 3 canonical WebP artworks & EN/FR parity", () => {
    const allowed = new Set([
      "/assets/hero/ruvora-flagship-1280.webp",
      "/assets/orbs/ruvora-orb-960.webp",
      "/assets/events/ruvora-event-1280.webp",
    ]);
    for (const art of Object.values(PASS29_PUBLIC_STAGE_ARTWORKS)) {
      expect(allowed.has(art)).toBe(true);
    }
    expect(Object.keys(pass29En).sort()).toEqual(Object.keys(pass29Fr).sort());
  });
});
