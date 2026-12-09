import { describe, expect, it } from "vitest";
import { pass16En, pass16Fr } from "@/i18n/pass16";
import {
  buildCreatorCompareCsv,
  buildCreatorVcard,
  buildEditorialCalendarMonth,
  buildLegalDisclosure,
  buildUnifiedCalendarIcs,
  classifyLedgerKind,
  computeProfileLinkHealth,
  computeWhatIfScenarios,
  ensureCaptionWithDisclosure,
  filterSortPaginateLedger,
  groupNotificationsByDate,
  hasLegalDisclosure,
  parseCompareHandlesParam,
  serializeCompareHandlesParam,
} from "@/lib/pass16";

describe("Pass 16 pure helpers & EN/FR i18n parity", () => {
  it("keeps 100% EN/FR key parity for pass16 dictionaries", () => {
    const enKeys = Object.keys(pass16En).sort();
    const frKeys = Object.keys(pass16Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(pass16En[key as keyof typeof pass16En].trim().length).toBeGreaterThan(0);
      expect(pass16Fr[key as keyof typeof pass16Fr].trim().length).toBeGreaterThan(0);
    }
  });

  it("builds region-appropriate legal disclosures and inserts cleanly without duplication", () => {
    const frSpec = buildLegalDisclosure({ country: "FR", locale: "fr", channel: "tiktok" });
    expect(frSpec.region).toBe("FR");
    expect(frSpec.phrase).toContain("Collaboration commerciale");

    const ukSpec = buildLegalDisclosure({ country: "GB", locale: "en", channel: "instagram" });
    expect(ukSpec.region).toBe("UK");
    expect(ukSpec.phrase).toContain("#ad");

    const usSpec = buildLegalDisclosure({ country: "US", locale: "en" });
    expect(usSpec.region).toBe("US");
    expect(usSpec.phrase).toContain("#ad");

    const euSpec = buildLegalDisclosure({ country: "DE", locale: "en" });
    expect(euSpec.region).toBe("EU");

    expect(hasLegalDisclosure("Check out this new studio setup!")).toBe(false);
    expect(hasLegalDisclosure("Publicité · Check out this setup!")).toBe(true);
    expect(hasLegalDisclosure("New drop #ad link in bio")).toBe(true);

    const inserted = ensureCaptionWithDisclosure("Amazing gear!", frSpec.phrase);
    expect(inserted.startsWith(frSpec.phrase)).toBe(true);
    expect(hasLegalDisclosure(inserted)).toBe(true);
    // Idempotent when already compliant
    expect(ensureCaptionWithDisclosure(inserted, frSpec.phrase)).toBe(inserted);
  });

  it("computes Ruvora Link Health Score (0-100) and flags expired or non-HTTPS links", () => {
    const nowMs = Date.parse("2026-12-09T12:00:00.000Z");

    const perfect = computeProfileLinkHealth({
      avatarUrl: "/api/avatars/mira",
      bio: "Independent creator crafting editorial design & tech stories in Paris.",
      socialLinksCount: 2,
      customLinks: [
        { title: "Portfolio", url: "https://mira.example.com", endsAt: "2027-01-01T00:00:00.000Z" },
      ],
      spotlightBanner: { title: "Winter Drop", expiresAt: "2027-01-01T00:00:00.000Z" },
      serviceOffersCount: 2,
      audienceStatus: "VERIFIED",
      nowMs,
    });
    expect(perfect.score).toBe(100);
    expect(perfect.tier).toBe("EXCELLENT");
    expect(perfect.expiredLinksCount).toBe(0);
    expect(perfect.insecureLinksCount).toBe(0);
    expect(perfect.spotlightExpired).toBe(false);

    const degraded = computeProfileLinkHealth({
      avatarUrl: null,
      bio: "Too short",
      socialLinksCount: 0,
      customLinks: [
        { title: "Old", url: "http://insecure.example.com", endsAt: "2026-01-01T00:00:00.000Z" },
      ],
      spotlightBanner: { title: "Expired Promo", expiresAt: "2026-06-01T00:00:00.000Z" },
      serviceOffersCount: 0,
      audienceStatus: "UNVERIFIED",
      nowMs,
    });
    expect(degraded.score).toBeLessThan(20);
    expect(degraded.tier).toBe("NEEDS_ATTENTION");
    expect(degraded.expiredLinksCount).toBe(1);
    expect(degraded.insecureLinksCount).toBe(1);
    expect(degraded.spotlightExpired).toBe(true);
  });

  it("computes exact BigInt 3-scenario What-If budgets with floor safety", () => {
    const scenarios = computeWhatIfScenarios({
      baseBudgetMinor: 10_000n, // €100
      unitCostMinor: 100n, // €1
      durationDays: 10,
    });
    expect(scenarios).toHaveLength(3);
    expect(scenarios[0]).toMatchObject({
      key: "CONSERVATIVE",
      budgetMinor: "5000",
      dailyBudgetMinor: "500",
      maxFundedActions: 50,
    });
    expect(scenarios[1]).toMatchObject({
      key: "BALANCED",
      budgetMinor: "10000",
      dailyBudgetMinor: "1000",
      maxFundedActions: 100,
    });
    expect(scenarios[2]).toMatchObject({
      key: "ACCELERATED",
      budgetMinor: "20000",
      dailyBudgetMinor: "2000",
      maxFundedActions: 200,
    });
  });

  it("builds 42-cell Monday-first monthly calendar grid and valid RFC 5545 unified .ics", () => {
    const items = [
      {
        id: "post_1",
        kind: "POST_PLAN" as const,
        title: "TikTok Launch, Part 1; Live",
        dateIso: "2026-12-10T14:00:00.000Z",
        subtitle: "tiktok · Campaign",
      },
      {
        id: "crm_1",
        kind: "CRM_FOLLOWUP" as const,
        title: "Atelier Lumiere",
        dateIso: "2026-12-10T16:00:00.000Z",
        subtitle: "Instagram · 500 EUR",
      },
      {
        id: "ev_1",
        kind: "EVENT_DEADLINE" as const,
        title: "Creator Rush",
        dateIso: "2026-12-20T18:00:00.000Z",
        subtitle: "ACTIVE",
      },
    ];
    const grid = buildEditorialCalendarMonth({ year: 2026, monthIndex: 11, items });
    expect(grid.cells).toHaveLength(42);
    expect(grid.countsByKind).toEqual({
      POST_PLAN: 1,
      CRM_FOLLOWUP: 1,
      EVENT_DEADLINE: 1,
    });
    const dec10 = grid.cells.find((c) => c.dateKey === "2026-12-10");
    expect(dec10?.items).toHaveLength(2);

    const ics = buildUnifiedCalendarIcs(items, "Ruvora · Mira");
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("SUMMARY:[Post] TikTok Launch\\, Part 1\\; Live\r\n");
    expect(ics).toContain("SUMMARY:[CRM] Atelier Lumiere\r\n");
    expect(ics).toContain("SUMMARY:[Event] Creator Rush\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");
  });

  it("generates zero-PII RFC 6350 vCard (.vcf) with proper escaping", () => {
    const vcf = buildCreatorVcard({
      displayName: "Mira, Studio; Paris",
      handle: "mira",
      category: "Design & Tech",
      bio: "Line 1\nLine 2",
      city: "Paris",
      country: "FR",
      profileUrl: "https://ruvora.app/@mira",
      mediaKitUrl: "https://ruvora.app/media-kit/mira",
      socialUrls: ["https://instagram.com/mira"],
    });
    expect(vcf).toContain("BEGIN:VCARD\r\n");
    expect(vcf).toContain("FN:Mira\\, Studio\\; Paris\r\n");
    expect(vcf).toContain("NICKNAME:@mira\r\n");
    expect(vcf).toContain("URL:https://ruvora.app/@mira\r\n");
    expect(vcf).toContain("URL;TYPE=MEDIAKIT:https://ruvora.app/media-kit/mira\r\n");
    expect(vcf).not.toContain("EMAIL:");
    expect(vcf).not.toContain("TEL:");
    expect(vcf).toContain("END:VCARD\r\n");
  });

  it("groups notifications chronologically into Today / This week / Earlier", () => {
    const nowMs = Date.parse("2026-12-09T15:00:00.000Z");
    const groups = groupNotificationsByDate(
      [
        { id: "1", createdAt: "2026-12-09T10:00:00.000Z" },
        { id: "2", createdAt: "2026-12-06T12:00:00.000Z" },
        { id: "3", createdAt: "2026-11-15T08:00:00.000Z" },
      ],
      nowMs,
    );
    expect(groups.map((g) => g.bucket)).toEqual(["TODAY", "THIS_WEEK", "EARLIER"]);
    expect(groups[0]!.items.map((x) => x.id)).toEqual(["1"]);
    expect(groups[1]!.items.map((x) => x.id)).toEqual(["2"]);
    expect(groups[2]!.items.map((x) => x.id)).toEqual(["3"]);
  });

  it("parses/serializes ?compare= handles and builds formula-safe zero-PII CSV", () => {
    expect(parseCompareHandlesParam("@Mira, nora, MIRA, invalid!, alex, extra")).toEqual([
      "mira",
      "nora",
      "alex",
    ]);
    expect(serializeCompareHandlesParam(["@Mira", "nora"])).toBe("mira,nora");

    const csv = buildCreatorCompareCsv([
      {
        handle: "mira",
        displayName: "=CMD|'/C calc'!A0",
        category: "Design",
        country: "FR",
        followers: 1840,
        audienceStatus: "VERIFIED",
        platforms: ["Instagram", "TikTok"],
        brandInquiriesEnabled: true,
        serviceOffers: [{ title: "Reel", indicativePriceLabel: "350 EUR" }],
      },
    ]);
    expect(csv).toContain("handle,display_name,category");
    expect(csv).toContain("\"'=CMD|'/C calc'!A0\"");
    expect(csv).toContain('"\'@mira"');
  });

  it("filters, classifies, sorts, and paginates ledger entries with exact BigInt ordering", () => {
    expect(classifyLedgerKind("REVENUE_DISTRIBUTION")).toBe("DISTRIBUTION");
    expect(classifyLedgerKind("EVENT_PRIZE_SETTLEMENT")).toBe("PRIZE");
    expect(classifyLedgerKind("DEVELOPMENT_DEPOSIT")).toBe("DEPOSIT");
    expect(classifyLedgerKind("CREATOR_PAYOUT_REQUEST")).toBe("PAYOUT");
    expect(classifyLedgerKind("CUSTOM_ADJUSTMENT")).toBe("OTHER");

    const entries = [
      {
        id: "e1",
        amountMinor: "500",
        createdAt: "2026-12-01T10:00:00.000Z",
        transaction: { id: "t1", kind: "REVENUE_DISTRIBUTION", description: "Cycle A" },
      },
      {
        id: "e2",
        amountMinor: "2500",
        createdAt: "2026-12-03T10:00:00.000Z",
        transaction: { id: "t2", kind: "EVENT_PRIZE_SETTLEMENT", description: "Creator Rush" },
      },
      {
        id: "e3",
        amountMinor: "1200",
        createdAt: "2026-12-02T10:00:00.000Z",
        transaction: { id: "t3", kind: "REVENUE_DISTRIBUTION", description: "Cycle B" },
      },
    ];

    const byAmount = filterSortPaginateLedger(entries, {
      sort: "amount_desc",
      page: 1,
      pageSize: 2,
    });
    expect(byAmount.totalItems).toBe(3);
    expect(byAmount.totalPages).toBe(2);
    expect(byAmount.items.map((e) => e.id)).toEqual(["e2", "e3"]);

    const distOnly = filterSortPaginateLedger(entries, {
      kind: "DISTRIBUTION",
      sort: "date_asc",
    });
    expect(distOnly.items.map((e) => e.id)).toEqual(["e1", "e3"]);
  });
});
