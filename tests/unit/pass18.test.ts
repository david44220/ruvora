import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { filterSortPaginateLedger } from "@/lib/pass16";
import {
  buildAdvertiserUgcCsv,
  buildDistributionPreviewCsv,
  buildDuplicatedPackDraft,
  buildProfileEmbedConfig,
  canonicalizeJson,
  computeEconomicRulesDiff,
  computeUtcDistributionPeriodPreset,
  csvSafeCell,
  evaluateUgcDeliverableCompliance,
  filterAdvertiserCampaigns,
  filterAdvertiserUgcItems,
  inspectVerifiableJsonArtifact,
  movePickedCampaignOrder,
  normalizePartnershipAvailability,
  normalizeSha256Hex,
  partnershipAvailabilitySchema,
  simulateFourSystemsSeparation,
} from "@/lib/pass18";

describe("Pass 18 unit suite — Partnership Availability, Embed Configurator, Verifiable Ledger Receipts & SHA-256 Verifier, Rules Diff, Pack Duplication & Reorder, 4-System Explorer, UGC V2 & Distribution CSV/Presets", () => {
  it("validates partnership availability and blocks accidental private email PII in editorial notes", () => {
    const valid = partnershipAvailabilitySchema.parse({
      status: "LIMITED",
      nextAvailableMonth: "2027-02",
      note: "Q1 Tech & Lifestyle slots",
    });
    expect(valid).toEqual({
      status: "LIMITED",
      nextAvailableMonth: "2027-02",
      note: "Q1 Tech & Lifestyle slots",
    });

    expect(() =>
      partnershipAvailabilitySchema.parse({
        status: "OPEN",
        note: "Email me at private@gmail.com",
      }),
    ).toThrow(/email/i);

    expect(normalizePartnershipAvailability(null)).toEqual({
      status: "OPEN",
      nextAvailableMonth: null,
      note: "",
    });
  });

  it("builds sanitized /embed/[handle] widget configuration URLs and adaptive iframe snippets", () => {
    const cfg = buildProfileEmbedConfig({
      origin: "https://ruvora.app/",
      handle: "@Mira_Studio!",
      theme: "champagne",
      maxOffers: 2,
      showPacks: true,
      autoHeight: true,
    });
    expect(cfg.embedPath).toBe("/embed/mira_studio?theme=champagne&limit=2&packs=1");
    expect(cfg.embedUrl).toBe(
      "https://ruvora.app/embed/mira_studio?theme=champagne&limit=2&packs=1",
    );
    expect(cfg.heightPx).toBe(225 + 2 * 46 + 54);
    expect(cfg.iframeSnippet).toContain('loading="lazy"');
    expect(cfg.iframeSnippet).toContain('title="Ruvora @mira_studio"');
  });

  it("canonicalizes structured JSON deterministically and inspects signed zero-sum ledger receipts", () => {
    const a = canonicalizeJson({ b: 2, a: { y: "ok", x: 1 } });
    const b = canonicalizeJson({ a: { x: 1, y: "ok" }, b: 2 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":{"x":1,"y":"ok"},"b":2}');

    const payload = {
      schema: "ruvora.ledger_receipt.v1" as const,
      environment: "DEVELOPMENT_SIMULATED" as const,
      simulatedNotice: "SIMULATED",
      transactionId: "tx_test_01",
      kind: "REVENUE_DISTRIBUTION",
      description: "Cycle distribution",
      reference: null,
      currency: "EUR" as const,
      createdAt: "2026-12-11T00:00:00.000Z",
      entriesCount: 2,
      totalDebitMinor: "1500",
      totalCreditMinor: "1500",
      netSumMinor: "0" as const,
      balanced: true as const,
      actorEntry: { entryId: "ent_2", accountKind: "USER_PAYABLE", signedAmountMinor: "1500" },
      entriesSummary: [
        { index: 1, accountKind: "GLOBAL_DISTRIBUTION_POOL", signedAmountMinor: "-1500" },
        { index: 2, accountKind: "USER_PAYABLE", signedAmountMinor: "1500" },
      ],
    };
    const digest = createHash("sha256").update(canonicalizeJson(payload)).digest("hex");
    expect(normalizeSha256Hex(digest.toUpperCase())).toBe(digest);

    const ok = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload, canonicalPayloadSha256: digest }),
    );
    expect(ok.kind).toBe("LEDGER_RECEIPT_V1");
    expect(ok.embeddedSha256).toBe(digest);
    expect(ok.zeroSumVerified).toBe(true);

    const tampered = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: {
          ...payload,
          entriesSummary: [
            { index: 1, accountKind: "GLOBAL_DISTRIBUTION_POOL", signedAmountMinor: "-1500" },
            { index: 2, accountKind: "USER_PAYABLE", signedAmountMinor: "1600" },
          ],
        },
        canonicalPayloadSha256: digest,
      }),
    );
    expect(tampered.zeroSumVerified).toBe(false);
  });

  it("computes Economic Rules diffs and blocks invalid JSON or non-10000 bps category weights", () => {
    const active = {
      distribution: {
        version: "dist-v1",
        poolBps: 5000,
        categoryWeightsBps: { USER: 3000, CREATOR: 5000, ADVERTISER: 1500, REFERRAL: 500 },
      },
      margin: {
        version: "margin-v1",
        minimumRetainedBps: 3000,
        mode: "REDUCE",
      },
    };

    const validChanged = computeEconomicRulesDiff(
      active,
      JSON.stringify({
        ...active,
        distribution: {
          ...active.distribution,
          poolBps: 5500,
        },
      }),
    );
    expect(validChanged.canPublish).toBe(true);
    expect(validChanged.categoryWeightSumBps).toBe(10_000);
    expect(validChanged.diffs).toEqual([
      { path: "distribution.poolBps", kind: "changed", before: "5000", after: "5500" },
    ]);

    const brokenWeights = computeEconomicRulesDiff(
      active,
      JSON.stringify({
        ...active,
        distribution: {
          ...active.distribution,
          categoryWeightsBps: { USER: 3000, CREATOR: 4000, ADVERTISER: 1500, REFERRAL: 500 },
        },
      }),
    );
    expect(brokenWeights.canPublish).toBe(false);
    expect(brokenWeights.categoryWeightSumBps).toBe(9000);
    expect(brokenWeights.errors).toContain("CATEGORY_WEIGHTS_MUST_SUM_10000");

    const invalidSyntax = computeEconomicRulesDiff(active, "{ broken json");
    expect(invalidSyntax.validJson).toBe(false);
    expect(invalidSyntax.canPublish).toBe(false);
  });

  it("reorders pack offers and builds collision-free draft pack duplicates", () => {
    expect(movePickedCampaignOrder(["c1", "c2", "c3"], 0, "down")).toEqual(["c2", "c1", "c3"]);
    expect(movePickedCampaignOrder(["c1", "c2", "c3"], 2, "up")).toEqual(["c1", "c3", "c2"]);
    expect(movePickedCampaignOrder(["c1", "c2"], 0, "up")).toEqual(["c1", "c2"]);

    const draft = buildDuplicatedPackDraft(
      {
        slug: "tech-picks",
        title: "Mes Essentiels Tech",
        description: "Sélection bureau",
        theme: "champagne",
        items: [
          { campaignId: "c1", creatorNote: "Note 1" },
          { campaignId: "c2", creatorNote: "Note 2" },
        ],
      },
      ["tech-picks", "tech-picks-copie"],
      "fr",
    );
    expect(draft.published).toBe(false);
    expect(draft.slug).toBe("tech-picks-copie-2");
    expect(draft.title).toContain("(Copie)");
    expect(draft.pickedIds).toEqual(["c1", "c2"]);
    expect(draft.notesByCampaign).toEqual({ c1: "Note 1", c2: "Note 2" });
  });

  it("simulates 4 permanently separate value systems with zero cross-conversion", () => {
    const sim = simulateFourSystemsSeparation({
      validatedActivitiesCount: 10,
      unitCostMinor: 150n,
      creatorRuPerActivityMicros: 500_000n,
      userRuPerActivityMicros: 250_000n,
      xpPerActivity: 20,
      eventPointsPerActivity: 12,
      enrolledInActiveEvent: true,
    });
    expect(sim.moneySystem.escrowBilledMinor).toBe(1500n);
    expect(sim.moneySystem.directCreatorInstantCashMinor).toBe(0n);
    expect(sim.ruSystem.creatorRuMicros).toBe(5_000_000n);
    expect(sim.ruSystem.fixedEuroExchangeRate).toBeNull();
    expect(sim.xpSystem.xpEarned).toBe(200);
    expect(sim.eventSystem.eventPointsEarned).toBe(120);
    expect(sim.crossConversionAllowed).toBe(false);
    expect(sim.nonContractual).toBe(true);
  });

  it("neutralizes CSV formula injection in UGC V2 and Distribution Preview exports and filters campaigns/ledger", () => {
    expect(csvSafeCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(csvSafeCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");

    const ugcItems = [
      {
        id: "ugc_1",
        state: "DRAFT_SUBMITTED",
        pitch: "Collaboration commerciale — Mon retour honnête #pub",
        draftUrl: "https://instagram.com/reel/abc",
        publishedUrl: null,
        feedback: null,
        campaign: { id: "camp_1", name: "Aurora Audio" },
        creator: { id: "u_1", displayName: "Mira", handle: "mira", followers: 12000 },
      },
      {
        id: "ugc_2",
        state: "APPLIED",
        pitch: "=CMD|' /C calc'!A0",
        draftUrl: null,
        publishedUrl: null,
        feedback: null,
        campaign: { id: "camp_2", name: "Solis" },
        creator: { id: "u_2", displayName: "Leo", handle: "leo", followers: 1500 },
      },
    ];

    expect(evaluateUgcDeliverableCompliance(ugcItems[0]!)).toEqual({
      httpsReady: true,
      disclosureDetected: true,
    });
    expect(
      filterAdvertiserUgcItems(ugcItems, {
        state: "DRAFT_SUBMITTED",
        campaignId: "",
        query: "mira",
      }),
    ).toHaveLength(1);

    const ugcCsv = buildAdvertiserUgcCsv(ugcItems);
    expect(ugcCsv).toContain("'=CMD|");
    expect(ugcCsv).toContain("@mira");

    const camps = filterAdvertiserCampaigns(
      [
        { name: "Summer Launch", state: "ACTIVE", objective: "CLICK" },
        { name: "Draft Offer", state: "DRAFT", objective: "CONVERSION" },
      ],
      { state: "ACTIVE", query: "summer" },
    );
    expect(camps).toHaveLength(1);

    const now = new Date("2026-12-11T15:00:00.000Z");
    const prevMonth = computeUtcDistributionPeriodPreset("PREVIOUS_MONTH_UTC", now);
    expect(prevMonth.startIso).toBe("2026-11-01T00:00:00.000Z");
    expect(prevMonth.endIso).toBe("2026-12-01T00:00:00.000Z");

    const distCsv = buildDistributionPreviewCsv(
      [{ userId: "u_1", category: "CREATOR", amountMinor: "4200" }],
      { u_1: "mira" },
    );
    expect(distCsv).toContain("u_1,'@mira,CREATOR,4200,EUR");

    const ledgerFiltered = filterSortPaginateLedger(
      [
        {
          id: "entry_credit_1",
          amountMinor: "900",
          createdAt: "2026-12-10T00:00:00.000Z",
          transaction: { id: "tx_1", kind: "REVENUE_DISTRIBUTION" },
        },
        {
          id: "entry_debit_2",
          amountMinor: "-500",
          createdAt: "2026-12-11T00:00:00.000Z",
          transaction: { id: "tx_2", kind: "PAYOUT_REQUEST" },
        },
      ],
      { direction: "DEBIT", query: "entry_debit_2" },
    );
    expect(ledgerFiltered.items.map((i) => i.id)).toEqual(["entry_debit_2"]);
  });
});
