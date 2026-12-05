import { describe, expect, it } from "vitest";
import { pass13En, pass13Fr } from "../../src/i18n/pass13";
import { errorMessage } from "../../src/i18n/errors";
import {
  buildInquiryReplyTemplates,
  computeBudgetPacing,
  isSpotlightActive,
  normalizeServiceOffers,
  normalizeSpotlightBanner,
  notificationCategory,
  notificationTargetHref,
  simulateEventPrizeSplit,
} from "../../src/lib/pass13";
import { buildEventIcs } from "../../src/lib/ics";

describe("Pass 13 i18n parity & localized error codes", () => {
  it("maintains strict EN/FR key parity for pass13 dictionary", () => {
    const enKeys = Object.keys(pass13En).sort();
    const frKeys = Object.keys(pass13Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys as (keyof typeof pass13En)[]) {
      expect(pass13En[key].trim().length).toBeGreaterThan(0);
      expect(pass13Fr[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("localizes all Pass 13 error codes in EN and FR", () => {
    const codes = [
      "SHORTLIST_NOT_FOUND",
      "SHORTLIST_LIMIT_REACHED",
      "TEMPLATE_NOT_FOUND",
      "TEMPLATE_LIMIT_REACHED",
    ];
    for (const code of codes) {
      const en = errorMessage(code, "en");
      const fr = errorMessage(code, "fr");
      expect(en).not.toContain("could not complete this request");
      expect(fr).not.toContain("Impossible de terminer cette demande");
    }
  });
});

describe("Pass 13 Spotlight Banner & Indicative Creator Rate Card helpers", () => {
  it("validates Spotlight expiry accurately and drops invalid/unsafe URLs", () => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const past = new Date(Date.now() - 3_600_000).toISOString();

    const active = normalizeSpotlightBanner({
      title: "Live Drop -20% all week",
      ctaLabel: "View drop",
      ctaUrl: "https://ruvora.app/deals",
      expiresAt: future,
    });
    expect(active).not.toBeNull();
    expect(isSpotlightActive(active)).toBe(true);

    const expired = normalizeSpotlightBanner({
      title: "Old promo",
      expiresAt: past,
    });
    expect(expired).not.toBeNull();
    expect(isSpotlightActive(expired)).toBe(false);

    // Rejects unsafe javascript: URL
    expect(
      normalizeSpotlightBanner({
        title: "Bad link",
        ctaUrl: "javascript:alert(1)",
      }),
    ).toBeNull();
  });

  it("clamps indicative creator service offers to max 6 valid entries", () => {
    const input = Array.from({ length: 9 }, (_, i) => ({
      title: `Format ${i + 1}`,
      platform: "Instagram",
      turnaroundDays: 5,
      indicativePriceLabel: `${300 + i * 50} €`,
      description: "1 Reel + 2 Stories",
    }));
    const offers = normalizeServiceOffers(input);
    expect(offers).toHaveLength(6);
    expect(offers[0]?.title).toBe("Format 1");
    expect(offers[5]?.title).toBe("Format 6");
  });

  it("builds 3 localized brand inquiry reply templates with Media Kit URL", () => {
    const fr = buildInquiryReplyTemplates({
      locale: "fr",
      brandName: "Atelier Lumière",
      creatorName: "Mira",
      handle: "mira",
      mediaKitUrl: "https://ruvora.app/api/media-kit/mira",
    });
    expect(fr).toHaveLength(3);
    expect(fr.map((x) => x.key)).toEqual(["ACCEPT_MEDIA_KIT", "ASK_BRIEF", "POLITE_DECLINE"]);
    expect(fr[0]?.body).toContain("Atelier Lumière");
    expect(fr[0]?.body).toContain("https://ruvora.app/api/media-kit/mira");

    const en = buildInquiryReplyTemplates({
      locale: "en",
      brandName: "Nordic Audio",
      creatorName: "Mira",
      handle: "mira",
      mediaKitUrl: "https://ruvora.app/api/media-kit/mira",
    });
    expect(en).toHaveLength(3);
    expect(en[1]?.body).toContain("Nordic Audio");
  });
});

describe("Pass 13 Budget Pacing & Event Prize Split exact BigInt math", () => {
  it("classifies FAST_BURN, UNDER_PACING, ON_TRACK, DEPLETED, and COMPLETED deterministically", () => {
    const now = new Date("2026-06-11T12:00:00.000Z");
    const startAt = new Date("2026-06-01T12:00:00.000Z"); // 10 days elapsed
    const endAt = new Date("2026-06-21T12:00:00.000Z"); // 20 days total, 10 days left

    // Budget 20,000 minor (200 €) -> ideal = 1,000 minor/day
    const fast = computeBudgetPacing({
      campaignId: "c1",
      campaignName: "Fast Campaign",
      state: "ACTIVE",
      budgetMinor: 20_000n,
      spentMinor: 15_000n, // 1,500/day >= 135% ideal
      startAt,
      endAt,
      now,
    });
    expect(fast.status).toBe("FAST_BURN");
    expect(fast.remainingBudgetMinor).toBe(5_000n);
    expect(fast.projectedDepletionDate).not.toBeNull();

    const under = computeBudgetPacing({
      campaignId: "c2",
      campaignName: "Slow Campaign",
      state: "ACTIVE",
      budgetMinor: 20_000n,
      spentMinor: 3_000n, // 300/day <= 55% ideal
      startAt,
      endAt,
      now,
    });
    expect(under.status).toBe("UNDER_PACING");

    const onTrack = computeBudgetPacing({
      campaignId: "c3",
      campaignName: "Steady Campaign",
      state: "ACTIVE",
      budgetMinor: 20_000n,
      spentMinor: 10_000n, // 1,000/day == ideal
      startAt,
      endAt,
      now,
    });
    expect(onTrack.status).toBe("ON_TRACK");
    expect(onTrack.utilizationPct).toBe(50);

    const depleted = computeBudgetPacing({
      campaignId: "c4",
      campaignName: "Empty Campaign",
      state: "ACTIVE",
      budgetMinor: 20_000n,
      spentMinor: 20_000n,
      startAt,
      endAt,
      now,
    });
    expect(depleted.status).toBe("DEPLETED");
    expect(depleted.remainingBudgetMinor).toBe(0n);

    const completed = computeBudgetPacing({
      campaignId: "c5",
      campaignName: "Ended Campaign",
      state: "COMPLETED",
      budgetMinor: 20_000n,
      spentMinor: 8_000n,
      startAt,
      endAt,
      now,
    });
    expect(completed.status).toBe("COMPLETED");
  });

  it("conserves exact cents in Event Prize Split simulation (tiers + unallocated === prizeBudgetMinor)", () => {
    const sim = simulateEventPrizeSplit({
      prizeBudgetMinor: 100_001n, // €1,000.01 odd cent to test largest-remainder conservation
      participantCap: 100,
      rewardTiers: [
        { fromRank: 1, toRank: 1, shareBps: 5000 },
        { fromRank: 2, toRank: 3, shareBps: 3000 },
        { fromRank: 4, toRank: 6, shareBps: 1500 },
      ],
    });
    expect(sim.allocatedBps).toBe(9500);
    expect(sim.unallocatedBps).toBe(500);
    const totalAllocated =
      sim.tiers.reduce((acc, t) => acc + t.tierPoolMinor, 0n) + sim.unallocatedMinor;
    expect(totalAllocated).toBe(100_001n);
    const sumTop = sim.topSlots.reduce((acc, s) => acc + s.amountMinor, 0n);
    expect(sumTop + sim.unallocatedMinor).toBe(100_001n);
  });
});

describe("Pass 13 Event .ics export & Notification categorization / deep links", () => {
  it("generates RFC 5545 compliant CRLF VCALENDAR for public events", () => {
    const ics = buildEventIcs({
      id: "evt_rush_1",
      slug: "creator-rush",
      title: "Creator Rush, Edition #1",
      description: "Line 1\nLine 2; rules apply",
      startAt: new Date("2026-07-01T10:00:00.000Z"),
      endAt: new Date("2026-07-07T18:00:00.000Z"),
      appUrl: "https://ruvora.app",
    });
    expect(ics).toContain("\r\n");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("SUMMARY:Creator Rush\\, Edition #1");
    expect(ics).toContain("URL:https://ruvora.app/events/creator-rush");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("categorizes notifications and resolves safe deep-link targets", () => {
    expect(notificationCategory("BRAND_INQUIRY_RECEIVED")).toBe("PARTNERSHIPS");
    expect(notificationCategory("CAMPAIGN_INVITATION")).toBe("PARTNERSHIPS");
    expect(notificationCategory("PAYOUT_SETTLED")).toBe("ECONOMY");
    expect(notificationCategory("EVENT_SETTLEMENT")).toBe("ECONOMY");
    expect(notificationCategory("SYSTEM_ANNOUNCEMENT")).toBe("SYSTEM");

    expect(notificationTargetHref({ kind: "BRAND_INQUIRY_RECEIVED", href: null })).toBe(
      "/app/creator",
    );
    expect(notificationTargetHref({ kind: "PAYOUT_SETTLED", href: null })).toBe("/app/wallet");
    expect(notificationTargetHref({ kind: "ANY", href: "/app/promote?tab=stats" })).toBe(
      "/app/promote?tab=stats",
    );
    // Unsafe external href falls back to internal route
    expect(notificationTargetHref({ kind: "PAYOUT_SETTLED", href: "https://evil.example" })).toBe(
      "/app/wallet",
    );
  });
});
