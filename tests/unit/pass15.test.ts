import { describe, expect, it } from "vitest";
import { pass15En, pass15Fr } from "@/i18n/pass15";
import {
  compareCreatorsHighlights,
  computeActivityStatusSummary,
  computeOnboardingChecklist,
  computeReferralFunnelMetrics,
  computeWeeklyCohortRow,
  filterByTimeRange,
  formatQueueAgeMinutes,
  matchesSavedOpportunityFilter,
  simulatePedagogicalPoolDemo,
  validateHandleCandidate,
} from "@/lib/pass15";
import { buildEconomyFaqJsonLd, buildPacksCollectionJsonLd } from "@/lib/seo";

describe("Pass 15 pure helpers, i18n parity & SEO JSON-LD", () => {
  it("keeps 100% EN/FR key parity for pass15 dictionaries", () => {
    const enKeys = Object.keys(pass15En).sort();
    const frKeys = Object.keys(pass15Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const k of enKeys) {
      expect(pass15En[k as keyof typeof pass15En].trim().length).toBeGreaterThan(0);
      expect(pass15Fr[k as keyof typeof pass15Fr].trim().length).toBeGreaterThan(0);
    }
  });

  it("validates public handle candidates and blocks reserved routes", () => {
    expect(validateHandleCandidate("@Mira_Design").valid).toBe(true);
    expect(validateHandleCandidate("@Mira_Design").normalized).toBe("mira_design");
    expect(validateHandleCandidate("ab")).toMatchObject({ valid: false, reason: "TOO_SHORT" });
    expect(validateHandleCandidate("economy")).toMatchObject({ valid: false, reason: "RESERVED" });
    expect(validateHandleCandidate("packs")).toMatchObject({ valid: false, reason: "RESERVED" });
    expect(validateHandleCandidate("bad handle!")).toMatchObject({
      valid: false,
      reason: "INVALID_CHARS",
    });
  });

  it("conserves exact cents with 0 rounding dust in pedagogical pool simulator", () => {
    const demo = simulatePedagogicalPoolDemo({
      grossPoolMinor: 100_000n, // 1000.00 EUR
      reserveBps: 2000, // 20%
      participantWeights: [
        { id: "a", ruWeight: 5_000_000n },
        { id: "b", ruWeight: 3_333_333n },
        { id: "c", ruWeight: 1_666_667n },
      ],
    });
    expect(demo.reserveMinor).toBe("20000");
    expect(demo.distributableMinor).toBe("80000");
    expect(demo.sumAllocatedMinor).toBe("80000");
    const totalAlloc = demo.allocations.reduce((s, r) => s + BigInt(r.shareMinor), 0n);
    expect(totalAlloc).toBe(80_000n);
  });

  it("computes exact BigInt weekly cohort metrics and validation rate", () => {
    const row = computeWeeklyCohortRow({
      weekStart: "2026-12-01",
      submitted: 10,
      validated: 7,
      rejected: 2,
      spendMinor: 3500n,
    });
    expect(row.validationRatePct).toBe(70);
    expect(row.spendMinor).toBe("3500");
    expect(row.effectiveUnitCostMinor).toBe("500");

    const zeroRow = computeWeeklyCohortRow({
      weekStart: "2026-12-01",
      submitted: 0,
      validated: 0,
      rejected: 0,
      spendMinor: 0n,
    });
    expect(zeroRow.validationRatePct).toBe(0);
    expect(zeroRow.effectiveUnitCostMinor).toBe("0");
  });

  it("matches saved opportunity filters deterministically", () => {
    const filter = {
      query: "design",
      objective: "CLICK",
      deliveryMode: "OPEN",
      category: "Lifestyle",
    };
    expect(
      matchesSavedOpportunityFilter(filter, {
        name: "Autumn Design Drop",
        description: "Editorial campaign",
        objective: "CLICK",
        deliveryMode: "OPEN",
        category: "Lifestyle & design",
      }),
    ).toBe(true);
    expect(
      matchesSavedOpportunityFilter(filter, {
        name: "Autumn Design Drop",
        description: "Editorial campaign",
        objective: "CONVERSION",
        deliveryMode: "OPEN",
        category: "Lifestyle & design",
      }),
    ).toBe(false);
  });

  it("computes referral funnel rates, activity summaries, time filtering & queue age", () => {
    const funnel = computeReferralFunnelMetrics({
      clicks: 200,
      signups: 40,
      validatedActivities: 10,
    });
    expect(funnel.clickToSignupPct).toBe(20);
    expect(funnel.signupToValidatedPct).toBe(25);
    expect(funnel.overallConversionPct).toBe(5);

    const summary = computeActivityStatusSummary([
      { state: "VALIDATED" },
      { state: "VALIDATED" },
      { state: "PENDING_VALIDATION" },
      { state: "REJECTED" },
      { state: "REVERSED" },
    ]);
    expect(summary).toEqual({ total: 5, validated: 2, pending: 1, rejected: 1, reversed: 1 });

    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const items = [
      { id: "recent", createdAt: new Date(now - 2 * 86_400_000).toISOString() },
      { id: "old", createdAt: new Date(now - 45 * 86_400_000).toISOString() },
    ];
    expect(filterByTimeRange(items, "7d", (i) => i.createdAt, now).map((i) => i.id)).toEqual([
      "recent",
    ]);
    expect(filterByTimeRange(items, "all", (i) => i.createdAt, now)).toHaveLength(2);
    expect(formatQueueAgeMinutes(new Date(now - 900_000).toISOString(), now)).toBe(15);
    expect(formatQueueAgeMinutes(null, now)).toBeNull();
  });

  it("builds role-aware onboarding checklist and multi-creator compare highlights", () => {
    const cl = computeOnboardingChecklist({
      roles: ["USER", "CREATOR"],
      hasAvatar: true,
      hasBio: true,
      hasLinksOrSocials: true,
      audienceVerified: false,
      mfaEnabled: false,
      hasShareLinks: true,
      hasCampaigns: false,
    });
    expect(cl.total).toBe(5);
    expect(cl.completed).toBe(3);
    expect(cl.percent).toBe(60);

    const hl = compareCreatorsHighlights([
      { handle: "a", followers: 1200, offersCount: 2, audienceStatus: "VERIFIED" },
      { handle: "b", followers: 8500, offersCount: 1, audienceStatus: "DECLARED" },
      { handle: "c", followers: 3000, offersCount: 4, audienceStatus: "VERIFIED" },
    ]);
    expect(hl).toEqual({
      topFollowersHandle: "b",
      topOffersHandle: "c",
      verifiedCount: 2,
    });
  });

  it("builds valid FAQPage and CollectionPage Schema.org JSON-LD objects", () => {
    const faqLd = buildEconomyFaqJsonLd({
      origin: "https://ruvora.example",
      faqs: [{ question: "Q1?", answer: "A1." }],
    });
    expect(faqLd["@type"]).toBe("FAQPage");
    expect(faqLd.mainEntity).toHaveLength(1);

    const packsLd = buildPacksCollectionJsonLd({
      origin: "https://ruvora.example",
      items: [{ handle: "mira", slug: "summer-pack", title: "Summer Pack", creatorName: "Mira" }],
    });
    expect(packsLd["@type"]).toBe("CollectionPage");
    expect(packsLd.mainEntity.itemListElement[0]?.url).toBe(
      "https://ruvora.example/c/mira/summer-pack",
    );
  });
});
