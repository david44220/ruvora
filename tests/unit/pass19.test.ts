import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pass19En, pass19Fr } from "@/i18n/pass19";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import {
  ADMIN_MODERATION_REASON_PRESETS,
  buildBioLinkClicksCsv,
  buildCreatorPromoCodesCsv,
  buildExploreCompareCsv,
  buildPromoCodeTrackedSnippet,
  buildWorkspaceAuditCsv,
  classifyPromoCodeStatus,
  computeCampaignAbCapacity,
  evaluateEventTierSum,
  evaluateOfferEligibilityAndEstimate,
  filterCreatorPromoCodes,
  filterDisputes,
  filterWorkspaceAuditItems,
  matchesProfileSearch,
  parseCompareIdsParam,
  rankCustomLinksByClicks,
  resolveDisputeTimelineStep,
  shouldShowPublicProfileFilter,
} from "@/lib/pass19";

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

describe("Pass 19 unit tests — Moderation, Event Stepper, Cryptographic Proofs, Estimators & Analytics V2", () => {
  it("keeps 100% EN/FR i18n key parity for Pass 19 and ensures all audit reason presets are >= 10 chars", () => {
    expect(Object.keys(pass19En).sort()).toEqual(Object.keys(pass19Fr).sort());
    for (const key of Object.keys(pass19En) as (keyof typeof pass19En)[]) {
      expect(pass19En[key].trim().length).toBeGreaterThan(0);
      expect(pass19Fr[key].trim().length).toBeGreaterThan(0);
    }

    for (const group of Object.values(ADMIN_MODERATION_REASON_PRESETS)) {
      for (const preset of group) {
        expect(preset.en.trim().length).toBeGreaterThanOrEqual(10);
        expect(preset.fr.trim().length).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("validates Event Studio 10,000 bps reward tiers accurately", () => {
    const ok = evaluateEventTierSum("5000, 3000, 2000");
    expect(ok.numbers).toEqual([5000, 3000, 2000]);
    expect(ok.sumBps).toBe(10_000);
    expect(ok.isExact10000).toBe(true);

    const bad = evaluateEventTierSum("5000, 3000");
    expect(bad.sumBps).toBe(8000);
    expect(bad.isExact10000).toBe(false);

    const empty = evaluateEventTierSum("");
    expect(empty.isExact10000).toBe(false);
  });

  it("auto-shows Public Profile filter only when total items >= 4 and matches case-insensitively", () => {
    expect(
      shouldShowPublicProfileFilter({
        links: 1,
        showcase: 1,
        opportunities: 1,
        collections: 0,
        events: 0,
      }),
    ).toBe(false);
    expect(
      shouldShowPublicProfileFilter({
        links: 2,
        showcase: 1,
        opportunities: 0,
        collections: 1,
        events: 0,
      }),
    ).toBe(true);
    expect(matchesProfileSearch(["Atelier Lumière", "CODE20"], "lumière")).toBe(true);
    expect(matchesProfileSearch(["Atelier Lumière", null], "nonexistent")).toBe(false);
    expect(matchesProfileSearch(["Atelier"], "   ")).toBe(true);
  });

  it("inspects and cryptographically verifies Event Settlement Proof V1, Event Kit Manifest V1, and GDPR Export V2", () => {
    // 1. Valid Event Settlement Proof with exact BigInt conservation
    const validProofPayload = {
      schema: "ruvora.event_settlement_proof.v1",
      environment: "DEVELOPMENT_SIMULATED",
      eventSlug: "creator-rush",
      eventTitle: "Creator Rush",
      configVersion: "v1",
      settlementId: "set_1",
      settlementFingerprint: "fp_1",
      finalizedAt: "2026-12-20T12:00:00.000Z",
      currency: "EUR",
      fundedMinor: "10000",
      awardedMinor: "8000",
      refundMinor: "2000",
      reserveConservedExact: true,
      allocationsCount: 2,
      allocations: [
        { rank: 1, handle: "mira", amountMinor: "5000" },
        { rank: 2, handle: "leon", amountMinor: "3000" },
      ],
      disclaimer: "Non-monetary points.",
    };
    const proofHash = sha256(canonicalizeJson(validProofPayload));
    const inspectedProof = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: validProofPayload, canonicalPayloadSha256: proofHash }),
    );
    expect(inspectedProof.kind).toBe("EVENT_SETTLEMENT_PROOF_V1");
    expect(inspectedProof.embeddedSha256).toBe(proofHash);
    expect(inspectedProof.reserveConservedVerified).toBe(true);
    expect(inspectedProof.environmentLabel).toBe("DEVELOPMENT_SIMULATED");

    // Tampered reserve conservation (allocations sum !== awardedMinor) MUST fail reserveConservedVerified
    const brokenProofPayload = {
      ...validProofPayload,
      refundMinor: "1500",
    };
    const brokenInspected = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload: brokenProofPayload, canonicalPayloadSha256: proofHash }),
    );
    expect(brokenInspected.kind).toBe("EVENT_SETTLEMENT_PROOF_V1");
    expect(brokenInspected.reserveConservedVerified).toBe(false);

    // 2. Event Kit Manifest V1
    const kitManifest = {
      schema: "ruvora.event_kit_manifest.v1",
      environment: "DEVELOPMENT_SIMULATED",
      eventTitle: "Creator Rush",
      files: [],
    };
    const kitHash = sha256(canonicalizeJson(kitManifest));
    const inspectedKit = inspectVerifiableJsonArtifact(
      JSON.stringify({ manifest: kitManifest, manifestSha256: kitHash }),
    );
    expect(inspectedKit.kind).toBe("EVENT_KIT_MANIFEST_V1");
    expect(inspectedKit.embeddedSha256).toBe(kitHash);
    expect(inspectedKit.summaryLabel).toBe("Creator Rush");

    // 3. GDPR Art. 20 V2 signed export (backwards-compatible schemaVersion ruvora-gdpr-v1 + integrity.schema ruvora.gdpr_export.v2)
    const gdprBody = {
      exportedAt: "2026-12-22T12:00:00.000Z",
      schemaVersion: "ruvora-gdpr-v1",
      profile: { id: "u1", handle: "leon" },
      activities: [],
    };
    const gdprHash = sha256(canonicalizeJson(gdprBody));
    const inspectedGdpr = inspectVerifiableJsonArtifact(
      JSON.stringify({
        ...gdprBody,
        integrity: {
          schema: "ruvora.gdpr_export.v2",
          algorithm: "SHA-256",
          canonicalPayloadSha256: gdprHash,
          recordCounts: { profile: 1, activities: 0 },
        },
      }),
    );
    expect(inspectedGdpr.kind).toBe("GDPR_EXPORT_V2");
    expect(inspectedGdpr.embeddedSha256).toBe(gdprHash);
    expect(sha256(inspectedGdpr.canonicalTextToHash!)).toBe(gdprHash);
  });

  it("evaluates Public Offer eligibility & pedagogical RU/XP without any euro conversion", () => {
    const offer = {
      minimumCreatorFollowers: 1000,
      maximumCreatorFollowers: 50_000,
      requireVerifiedAudience: true,
      allowedCountries: ["FR", "BE"],
      allowedPlatforms: ["YouTube", "TikTok"],
      creatorRuMicros: "400000",
      xp: 15,
    };

    const ok = evaluateOfferEligibilityAndEstimate({
      followers: 5000,
      country: "fr",
      platform: "YouTube",
      audienceVerified: true,
      simulatedActivities: 10,
      offer,
    });
    expect(ok.eligible).toBe(true);
    expect(ok.reasons).toEqual([]);
    expect(ok.simulatedCreatorRuMicros).toBe("4000000");
    expect(ok.simulatedXp).toBe(150);
    expect(ok.nonContractual).toBe(true);
    expect(ok.fixedEuroRate).toBeNull();

    const fail = evaluateOfferEligibilityAndEstimate({
      followers: 500,
      country: "US",
      platform: "Blog",
      audienceVerified: false,
      simulatedActivities: 3,
      offer,
    });
    expect(fail.eligible).toBe(false);
    expect(fail.reasons).toEqual([
      "FOLLOWERS_TOO_LOW",
      "COUNTRY_NOT_ALLOWED",
      "PLATFORM_NOT_ALLOWED",
      "VERIFIED_AUDIENCE_REQUIRED",
    ]);
  });

  it("computes exact BigInt Campaign A/B Capacity, runway days, and < 20 low-sample warnings", () => {
    const res = computeCampaignAbCapacity({
      budgetMinorRaw: "10000",
      dailyBudgetMinorRaw: "2500",
      unitCostMinorRaw: "100",
      hasVariantA: true,
      hasVariantB: true,
      weightARaw: 70,
      weightBRaw: 30,
    });
    expect(res.valid).toBe(true);
    expect(res.totalMaxActivities).toBe(100);
    expect(res.dailyMaxActivities).toBe(25);
    expect(res.estimatedRunwayDays).toBe(4);
    expect(res.abActive).toBe(true);
    expect(res.splitAPct).toBe(70);
    expect(res.splitBPct).toBe(30);
    expect(res.variantAMaxActivities).toBe(70);
    expect(res.variantBMaxActivities).toBe(30);
    expect(res.lowSampleWarning).toBe(false);

    const lowSample = computeCampaignAbCapacity({
      budgetMinorRaw: "3000",
      dailyBudgetMinorRaw: "1000",
      unitCostMinorRaw: "100",
      hasVariantA: true,
      hasVariantB: true,
      weightARaw: 50,
      weightBRaw: 50,
    });
    expect(lowSample.variantAMaxActivities).toBe(15);
    expect(lowSample.variantBMaxActivities).toBe(15);
    expect(lowSample.lowSampleWarning).toBe(true);
  });

  it("ranks Bio Link Clicks V2 with shares and exports OWASP formula-safe CSV", () => {
    const ranked = rankCustomLinksByClicks(
      [
        { id: "l1", title: "=SUM(1,2)", url: "https://example.com/a", pinned: false },
        { id: "l2", title: "Portfolio", url: "https://example.com/b", pinned: true },
      ],
      { l1: 1, l2: 3 },
    );
    expect(ranked[0]?.linkId).toBe("l2");
    expect(ranked[0]?.sharePct).toBe(75);
    expect(ranked[1]?.sharePct).toBe(25);

    const csv = buildBioLinkClicksCsv(ranked, "7d");
    expect(csv).toContain("period,link_id,title,url,pinned,clicks,share_pct");
    expect(csv).toContain("'=SUM(1,2)");
  });

  it("parses Explore ?compare= params safely and builds OWASP-safe comparison CSV", () => {
    expect(parseCompareIdsParam("camp_1,camp_2,camp_1,bad!id,camp_3,camp_4", 3)).toEqual([
      "camp_1",
      "camp_2",
      "camp_3",
    ]);
    const csv = buildExploreCompareCsv([
      {
        id: "camp_1",
        name: "+MaliciousOffer",
        advertiserName: "Studio",
        objective: "CLICK",
        budgetRemainingPct: 80,
        minimumCreatorFollowers: 100,
        allowedCountries: ["FR"],
        allowedPlatforms: ["YouTube"],
        hasSmartRouting: true,
        hasBrief: true,
      },
    ]);
    expect(csv).toContain("'+MaliciousOffer");
  });

  it("filters & classifies Creator Promo Codes V2 and builds tracked snippets + OWASP CSV", () => {
    const now = new Date("2026-12-22T12:00:00.000Z");
    const promos = [
      {
        id: "p1",
        code: "MIRA10",
        usesCount: 3,
        maxUses: 10,
        expiresAt: "2027-01-01T00:00:00.000Z",
        discountLabel: "10% off",
        campaign: { id: "c1", name: "Aurora Lamp" },
      },
      {
        id: "p2",
        code: "EXPIRED20",
        usesCount: 0,
        maxUses: null,
        expiresAt: "2026-01-01T00:00:00.000Z",
        discountLabel: null,
        campaign: { id: "c2", name: "Old Offer" },
      },
      {
        id: "p3",
        code: "CAPPED5",
        usesCount: 5,
        maxUses: 5,
        expiresAt: null,
        discountLabel: "=1+1",
        campaign: { id: "c3", name: "Cap Offer" },
      },
    ];
    expect(classifyPromoCodeStatus(promos[0]!, now)).toBe("ACTIVE");
    expect(classifyPromoCodeStatus(promos[1]!, now)).toBe("EXPIRED");
    expect(classifyPromoCodeStatus(promos[2]!, now)).toBe("CAPPED");
    expect(filterCreatorPromoCodes(promos, { status: "ACTIVE", query: "mira" }, now)).toHaveLength(
      1,
    );
    expect(filterCreatorPromoCodes(promos, { status: "INACTIVE", query: "" }, now)).toHaveLength(2);
    expect(
      buildPromoCodeTrackedSnippet("MIRA10", "https://ruvora.app/@mira?promo=MIRA10", "fr"),
    ).toContain("Code promo : MIRA10");
    const csv = buildCreatorPromoCodesCsv(promos, now);
    expect(csv).toContain("'=1+1");
  });

  it("filters Disputes V2, resolves 3-step Four-Eyes timeline, and filters/exports Workspace Audit CSV", () => {
    const disputes = [
      { id: "d1", campaignName: "Aurora", reason: "Proof attached", state: "OPEN" },
      { id: "d2", campaignName: "Solstice", reason: "Confirmed invalid", state: "UPHELD" },
      { id: "d3", campaignName: "Lumiere", reason: "Reopened", state: "OVERTURNED" },
    ];
    expect(filterDisputes(disputes, { state: "OPEN", query: "aurora" })).toHaveLength(1);
    expect(resolveDisputeTimelineStep("OPEN")).toBe(2);
    expect(resolveDisputeTimelineStep("OVERTURNED")).toBe(3);
    expect(resolveDisputeTimelineStep("UPHELD")).toBe(3);

    const auditItems: {
      id: string;
      action: string;
      targetId: string;
      createdAt: string;
      actor: { displayName: string; handle: string | null } | null;
      meta: Record<string, string | number | boolean>;
    }[] = [
      {
        id: "a1",
        action: "CAMPAIGN_CREATED",
        targetId: "c1",
        createdAt: "2026-12-22T10:00:00.000Z",
        actor: { displayName: "Studio Owner", handle: "studio" },
        meta: { campaignName: "=FormulaCampaign" },
      },
      {
        id: "a2",
        action: "WORKSPACE_MEMBER_ADDED",
        targetId: "m1",
        createdAt: "2026-12-22T11:00:00.000Z",
        actor: { displayName: "Alex Manager", handle: "alex" },
        meta: { role: "VIEWER" },
      },
    ];
    const filteredAudit = filterWorkspaceAuditItems(auditItems, {
      memberQuery: "studio",
      actionQuery: "created",
    });
    expect(filteredAudit).toHaveLength(1);
    const csv = buildWorkspaceAuditCsv(filteredAudit);
    expect(csv).toContain("'@studio");
    expect(csv).toContain("campaignName==FormulaCampaign");
  });
});
