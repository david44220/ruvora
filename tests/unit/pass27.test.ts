import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import {
  createCampaignTeamNoteSchema,
  createUserAlertRuleSchema,
  doesAlertRuleTrigger,
  maskSensitiveText,
  normalizeAmbientMode,
  resolveAmbientArtwork,
  simulateCampaignBudgetSplit,
  WEEKLY_BRIEF_SCHEMA,
} from "@/lib/pass27";

describe("Pass 27 — Ambient Stage, Safe Screen Share, Alert Rules, Team Notes, Weekly Brief & Budget Split Simulator", () => {
  it("resolves only canonical Ruvora WebP artworks across authenticated routes", () => {
    expect(resolveAmbientArtwork("/app").src).toBe("/assets/orbs/ruvora-orb-960.webp");
    expect(resolveAmbientArtwork("/app/wallet").variant).toBe("orb");
    expect(resolveAmbientArtwork("/app/advertiser").src).toBe(
      "/assets/hero/ruvora-flagship-1280.webp",
    );
    expect(resolveAmbientArtwork("/app/promote").variant).toBe("flagship");
    expect(resolveAmbientArtwork("/app/events").src).toBe("/assets/events/ruvora-event-1280.webp");
    expect(resolveAmbientArtwork("/app/event-studio").variant).toBe("event");
    expect(normalizeAmbientMode("gallery")).toBe("gallery");
    expect(normalizeAmbientMode("balanced")).toBe("balanced");
    expect(normalizeAmbientMode("minimal")).toBe("minimal");
    expect(normalizeAmbientMode("invalid")).toBe("gallery");
  });

  it("masks emails, CIDRs, notes & generic strings cleanly in Safe Screen Share mode", () => {
    expect(maskSensitiveText("mira@ruvora.test", false, "email")).toBe("mira@ruvora.test");
    expect(maskSensitiveText("mira@ruvora.test", true, "email")).toBe("m•••••@•••••");
    expect(maskSensitiveText("203.0.113.0/24", true, "cidr")).toBe("•••.•••.•••.•••/••");
    expect(maskSensitiveText("Secret private brief note", true, "note")).toBe("••••••••••••••••");
    expect(maskSensitiveText("", true, "note")).toBe("");
  });

  it("validates alert rules & campaign team notes strictly via Zod", () => {
    expect(
      createUserAlertRuleSchema.safeParse({
        name: "Low budget warning",
        metric: "CAMPAIGN_BUDGET_LOW",
        thresholdValue: 20,
        channel: "IN_APP",
      }).success,
    ).toBe(true);
    expect(
      createUserAlertRuleSchema.safeParse({
        name: "x",
        metric: "CAMPAIGN_BUDGET_LOW",
        thresholdValue: 0,
      }).success,
    ).toBe(false);
    expect(
      createUserAlertRuleSchema.safeParse({
        name: "Injected",
        metric: "UNKNOWN_METRIC",
        thresholdValue: 10,
      }).success,
    ).toBe(false);

    expect(
      createCampaignTeamNoteSchema.safeParse({
        content: "Legal review cleared for Q1 brief.",
        pinned: true,
      }).success,
    ).toBe(true);
    expect(createCampaignTeamNoteSchema.safeParse({ content: "a" }).success).toBe(false);
    expect(createCampaignTeamNoteSchema.safeParse({ content: "x".repeat(501) }).success).toBe(
      false,
    );
  });

  it("evaluates custom threshold alert rules with 24h anti-spam cooldown", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    expect(
      doesAlertRuleTrigger({
        metric: "CAMPAIGN_BUDGET_LOW",
        thresholdValue: 20,
        currentValue: 18,
        lastTriggeredAt: null,
        now,
      }),
    ).toBe(true);
    expect(
      doesAlertRuleTrigger({
        metric: "CAMPAIGN_BUDGET_LOW",
        thresholdValue: 20,
        currentValue: 45,
        lastTriggeredAt: null,
        now,
      }),
    ).toBe(false);
    // Cooldown < 24h suppresses re-trigger
    expect(
      doesAlertRuleTrigger({
        metric: "CLICKS_7D_THRESHOLD",
        thresholdValue: 100,
        currentValue: 150,
        lastTriggeredAt: new Date("2026-12-30T00:00:00Z"),
        now,
      }),
    ).toBe(false);
    // Cooldown >= 24h allows trigger
    expect(
      doesAlertRuleTrigger({
        metric: "CLICKS_7D_THRESHOLD",
        thresholdValue: 100,
        currentValue: 150,
        lastTriggeredAt: new Date("2026-12-29T11:59:59Z"),
        now,
      }),
    ).toBe(true);
    // Event ending soon requires positive hours <= threshold
    expect(
      doesAlertRuleTrigger({
        metric: "EVENT_ENDING_SOON",
        thresholdValue: 48,
        currentValue: 12,
        lastTriggeredAt: null,
        now,
      }),
    ).toBe(true);
    expect(
      doesAlertRuleTrigger({
        metric: "EVENT_ENDING_SOON",
        thresholdValue: 48,
        currentValue: 0,
        lastTriggeredAt: null,
        now,
      }),
    ).toBe(false);
  });

  it("computes exact BigInt campaign escrow conservation & split without floats", () => {
    const res = simulateCampaignBudgetSplit({
      budgetEurMinor: 150_000n, // 1500.00 EUR
      unitPayoutMinor: 1_200n, // 12.00 EUR per validated action
      expectedValidations: 100,
      marginGovernorBps: 2000, // 20.00%
      participatingCreators: 10,
    });
    expect(res.conservationVerified).toBe(true);
    expect(res.zeroGuaranteedWithoutValidation).toBe(true);
    expect(res.maxFundedValidations).toBe(125);
    expect(res.simulatedValidations).toBe(100);
    expect(res.grossSpentMinor).toBe("120000");
    expect(res.platformMarginMinor).toBe("24000");
    expect(res.creatorPoolMinor).toBe("96000");
    expect(res.perCreatorIndicativeMinor).toBe("9600");
    expect(res.unspentRefundMinor).toBe("30000");
    expect(res.utilizationPct).toBe(80);

    // Overshoot expected validations caps cleanly at maxFundedValidations
    const capped = simulateCampaignBudgetSplit({
      budgetEurMinor: 10_000n,
      unitPayoutMinor: 3_000n,
      expectedValidations: 50,
      marginGovernorBps: 1500,
      participatingCreators: 3,
    });
    expect(capped.simulatedValidations).toBe(3);
    expect(capped.grossSpentMinor).toBe("9000");
    expect(capped.unspentRefundMinor).toBe("1000");
    expect(capped.conservationVerified).toBe(true);
  });

  it("recognizes 19th verifiable cryptographic schema ruvora.weekly_brief.v1 offline", () => {
    const payload = {
      schema: WEEKLY_BRIEF_SCHEMA,
      generatedAt: "2026-12-30T12:00:00.000Z",
      environment: "DEVELOPMENT",
      periodStart: "2026-12-23T12:00:00.000Z",
      periodEnd: "2026-12-30T12:00:00.000Z",
      accountRef: "usr_abc123",
      roles: ["USER", "CREATOR"],
      systems: {
        moneyEurDeltaMinor: "0",
        moneyEurBalanceMinor: "0",
        rewardUnitsDeltaMicros: "1100000",
        rewardUnitsTotalMicros: "1100000",
        xpDelta: 80,
        xpTotal: 80,
        eventPointsDelta: 0,
      },
      topHighlights: [],
      securityPosture: {
        score: 75,
        mfaEnabled: true,
        passkeysCount: 1,
        anomalies7d: 0,
        travelLockActive: false,
      },
      nextActions: ["ENABLE_PASSKEY"],
      disclaimer: "Four systems permanently separated.",
    };
    const canonical = canonicalizeJson(payload);
    const sha = createHash("sha256").update(canonical).digest("hex");
    const doc = JSON.stringify({
      schema: WEEKLY_BRIEF_SCHEMA,
      canonicalPayloadSha256: sha,
      payload,
    });
    const inspected = inspectVerifiableJsonArtifact(doc);
    expect(inspected.kind).toBe("WEEKLY_BRIEF_V1");
    expect(inspected.embeddedSha256).toBe(sha);
    expect(inspected.canonicalTextToHash).toBe(canonical);
    expect(inspected.summaryLabel).toContain("2026-12-23");
  });
});
