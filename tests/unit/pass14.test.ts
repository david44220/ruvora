import { describe, expect, it } from "vitest";
import {
  BRAND_INQUIRY_STATUSES,
  classifyEventLifecycle,
  computeEventMilestoneProgress,
  computeReachBudgetEstimate,
  computeSecurityPosture,
  filterAndSortOpportunities,
  filterEventsByLifecycle,
  moveArrayItem,
  normalizeDensity,
} from "../../src/lib/pass14";
import { buildCreatorsItemListJsonLd, serializeJsonLd } from "../../src/lib/seo";
import { pass14En, pass14Fr } from "../../src/i18n/pass14";

describe("Pass 14 pure helpers", () => {
  it("computes Security Posture Score accurately across all 5 hygiene checks", () => {
    const low = computeSecurityPosture({
      emailVerified: false,
      mfaEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 0,
      activeSessionsCount: 5,
    });
    expect(low.score).toBe(0);
    expect(low.grade).toBe("LOW");

    const good = computeSecurityPosture({
      emailVerified: true,
      mfaEnabled: true,
      passkeyCount: 0,
      recoveryCodesRemaining: 5,
      activeSessionsCount: 2,
    });
    expect(good.score).toBe(75);
    expect(good.grade).toBe("GOOD");

    const excellent = computeSecurityPosture({
      emailVerified: true,
      mfaEnabled: true,
      passkeyCount: 1,
      recoveryCodesRemaining: 8,
      activeSessionsCount: 1,
    });
    expect(excellent.score).toBe(100);
    expect(excellent.grade).toBe("EXCELLENT");
    expect(excellent.checks.every((c) => c.passed)).toBe(true);
  });

  it("computes personal Event Milestone Progress isolated strictly to Event Points", () => {
    const milestones = [
      { points: 500, title: { en: "Gold Tier", fr: "Palier Or" } },
      { points: 100, title: { en: "Starter", fr: "Départ" } },
      { points: 250, title: { en: "Momentum", fr: "Élan" } },
    ];
    const mid = computeEventMilestoneProgress(180, milestones);
    expect(mid.reachedCount).toBe(1);
    expect(mid.totalMilestones).toBe(3);
    expect(mid.nextMilestone?.points).toBe(250);
    expect(mid.pointsToNext).toBe(70);
    expect(mid.progressPct).toBe(36);
    expect(mid.allCompleted).toBe(false);

    const done = computeEventMilestoneProgress(600, milestones);
    expect(done.reachedCount).toBe(3);
    expect(done.nextMilestone).toBeNull();
    expect(done.progressPct).toBe(100);
    expect(done.allCompleted).toBe(true);

    const empty = computeEventMilestoneProgress(50, []);
    expect(empty.totalMilestones).toBe(0);
    expect(empty.progressPct).toBe(0);
  });

  it("computes indicative Reach & Budget Estimate using exact BigInt action capacity", () => {
    const est = computeReachBudgetEstimate({
      matchingCreators: 12,
      verifiedCreators: 8,
      totalFollowersReach: 250_000,
      budgetMinor: 50_000n, // 500 EUR
      unitCostMinor: 50n, // 0.50 EUR
      objective: "CLICK",
    });
    expect(est.estimatedMaxActions).toBe(1000);
    expect(est.supplyCoverage).toBe("STRONG");
    expect(est.estimatedImpressionsLow).toBeGreaterThan(0);
    expect(est.estimatedImpressionsHigh).toBeGreaterThanOrEqual(est.estimatedImpressionsLow);
    expect(est.estimatedClicksHigh).toBeGreaterThanOrEqual(est.estimatedClicksLow);

    const niche = computeReachBudgetEstimate({
      matchingCreators: 1,
      verifiedCreators: 0,
      totalFollowersReach: 0,
      budgetMinor: 10_000n,
      unitCostMinor: 200n,
      objective: "CONVERSION",
    });
    expect(niche.estimatedMaxActions).toBe(50);
    expect(niche.supplyCoverage).toBe("NICHE");
  });

  it("classifies and filters events by lifecycle (ALL / ACTIVE / UPCOMING / ENDED) and search", () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);
    const events = [
      {
        id: "e1",
        title: "Creator Rush Live",
        sponsor: "Atelier",
        state: "ACTIVE",
        startAt: new Date(now - 86_400_000).toISOString(),
        endAt: new Date(now + 86_400_000).toISOString(),
      },
      {
        id: "e2",
        title: "Autumn Launch",
        sponsor: "Nova",
        state: "SCHEDULED",
        startAt: new Date(now + 86_400_000).toISOString(),
        endAt: new Date(now + 5 * 86_400_000).toISOString(),
      },
      {
        id: "e3",
        title: "Spring Sprint",
        sponsor: null,
        state: "SETTLED",
        startAt: new Date(now - 10 * 86_400_000).toISOString(),
        endAt: new Date(now - 2 * 86_400_000).toISOString(),
      },
    ];

    expect(classifyEventLifecycle(events[0]!, now)).toBe("ACTIVE");
    expect(classifyEventLifecycle(events[1]!, now)).toBe("UPCOMING");
    expect(classifyEventLifecycle(events[2]!, now)).toBe("ENDED");

    expect(filterEventsByLifecycle(events, "ALL", "", now)).toHaveLength(3);
    expect(filterEventsByLifecycle(events, "ACTIVE", "", now).map((e) => e.id)).toEqual(["e1"]);
    expect(filterEventsByLifecycle(events, "UPCOMING", "", now).map((e) => e.id)).toEqual(["e2"]);
    expect(filterEventsByLifecycle(events, "ENDED", "", now).map((e) => e.id)).toEqual(["e3"]);
    expect(filterEventsByLifecycle(events, "ALL", "nova", now).map((e) => e.id)).toEqual(["e2"]);
  });

  it("reorders custom link / rate card rows immutably with moveArrayItem", () => {
    const orig = ["A", "B", "C"];
    expect(moveArrayItem(orig, 1, "up")).toEqual(["B", "A", "C"]);
    expect(moveArrayItem(orig, 1, "down")).toEqual(["A", "C", "B"]);
    expect(moveArrayItem(orig, 0, "up")).toEqual(["A", "B", "C"]);
    expect(moveArrayItem(orig, 2, "down")).toEqual(["A", "B", "C"]);
    expect(orig).toEqual(["A", "B", "C"]);
  });

  it("filters and sorts opportunities cleanly by Smart Match, Unit Payout (BigInt), Recent, and Saved", () => {
    const list = [
      {
        id: "c1",
        name: "Alpha Clicks",
        objective: "CLICK",
        deliveryMode: "OPEN",
        unitCostMinor: "50",
        relevanceScore: 70,
        startAt: "2026-06-01T00:00:00.000Z",
      },
      {
        id: "c2",
        name: "Beta UGC Story",
        objective: "SPONSORED_MISSION",
        deliveryMode: "UGC_BRIEF",
        unitCostMinor: "2500",
        relevanceScore: 95,
        startAt: "2026-06-10T00:00:00.000Z",
      },
      {
        id: "c3",
        name: "Gamma Conv",
        objective: "CONVERSION",
        deliveryMode: "OPEN",
        unitCostMinor: "500",
        relevanceScore: 80,
        startAt: "2026-06-12T00:00:00.000Z",
      },
    ];

    expect(
      filterAndSortOpportunities(list, {
        query: "",
        deliveryMode: "",
        savedOnly: false,
        savedIds: new Set(["c1"]),
        sortBy: "UNIT_PAYOUT",
      }).map((c) => c.id),
    ).toEqual(["c2", "c3", "c1"]);

    expect(
      filterAndSortOpportunities(list, {
        query: "",
        deliveryMode: "",
        savedOnly: false,
        savedIds: new Set(["c1"]),
        sortBy: "RECENT",
      }).map((c) => c.id),
    ).toEqual(["c3", "c2", "c1"]);

    expect(
      filterAndSortOpportunities(list, {
        query: "ugc",
        deliveryMode: "UGC_BRIEF",
        savedOnly: false,
        savedIds: new Set(),
        sortBy: "SMART_MATCH",
      }).map((c) => c.id),
    ).toEqual(["c2"]);

    expect(
      filterAndSortOpportunities(list, {
        query: "",
        deliveryMode: "",
        savedOnly: true,
        savedIds: new Set(["c1"]),
        sortBy: "SMART_MATCH",
      }).map((c) => c.id),
    ).toEqual(["c1"]);
  });

  it("normalizes density preference & builds XSS-safe Creators ItemList JSON-LD", () => {
    expect(normalizeDensity("compact")).toBe("compact");
    expect(normalizeDensity("comfort")).toBe("comfort");
    expect(normalizeDensity("weird")).toBe("comfort");
    expect(normalizeDensity(null)).toBe("comfort");
    expect(BRAND_INQUIRY_STATUSES).toHaveLength(6);

    const ld = buildCreatorsItemListJsonLd({
      origin: "https://ruvora.app",
      items: [{ handle: "mira", displayName: "Mira <script>", category: "Design" }],
    });
    expect(ld["@type"]).toBe("ItemList");
    expect(ld.numberOfItems).toBe(1);
    expect(serializeJsonLd(ld)).not.toContain("<script>");
  });

  it("keeps strict 100% EN/FR key parity for Pass 14 dictionary", () => {
    const enKeys = Object.keys(pass14En).sort();
    const frKeys = Object.keys(pass14Fr).sort();
    expect(enKeys).toEqual(frKeys);
    for (const k of enKeys) {
      expect(pass14En[k as keyof typeof pass14En].trim().length).toBeGreaterThan(0);
      expect(pass14Fr[k as keyof typeof pass14Fr].trim().length).toBeGreaterThan(0);
    }
  });
});
