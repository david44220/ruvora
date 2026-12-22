import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { activeRules, DEVELOPMENT_RULES } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import {
  createEvent,
  reviewEvent,
  fundEventPrize,
  transitionEvent,
  joinEvent,
} from "@/server/events";
import { submitActivity, reviewActivity } from "@/server/activities";
import { createEventSettlementPreview, finalizeEventSettlement } from "@/server/event-settlement";
import { approvalPayloadHash } from "@/server/security/approvals";
import { exportUserGdprData } from "@/server/gdpr";
import { getCreatorLinkClickStats } from "@/server/profiles";
import {
  exportEventSettlementProof,
  exportWorkspaceAuditCsv,
  generateEventKitZip,
} from "@/server/pass19";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const runTag = `p19_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
const op = () => `p19:${runTag}:${randomUUID()}`;
const REVIEW_REASON = "Independent Pass 19 integration review with retained evidence.";

describe("Pass 19 integration (PostgreSQL): Event Settlement Proofs, 1-Click Event Kit .ZIP, Signed GDPR V2, Bio Link Windows & Fail-Closed Workspace Audit CSV", () => {
  let sponsor!: User;
  let admin1!: User;
  let admin2!: User;
  let creator!: User;
  let viewerMember!: User;
  let billingMember!: User;
  let outsider!: User;
  let settledEventSlug!: string;
  let activeEventSlug!: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require an isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    await atomic(async (tx) => {
      const existingActive = await tx.economicRule.findFirst({ where: { active: true } });
      if (!existingActive) {
        await tx.economicRule.create({
          data: { version: `p19-${runTag}`, config: jsonValue(DEVELOPMENT_RULES) },
        });
      }
    });

    const pw = await hashPassword("Pass19-Test-Secret!2026");
    const mk = (slug: string, roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[]) =>
      db.user.create({
        data: {
          email: `${slug}_${runTag}@test.ruvora`,
          passwordHash: pw,
          displayName: `User ${slug}`,
          handle: `${slug}_${runTag}`,
          roles,
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: new Date(),
          emailVerifiedAt: new Date(),
          country: "FR",
          isDemo: true,
          customLinks: [
            { id: "lnk_a", title: "Portfolio", url: "https://example.com/p", pinned: true },
            { id: "lnk_b", title: "Shop", url: "https://example.com/s", pinned: false },
          ],
        },
      });

    [sponsor, admin1, admin2, creator, viewerMember, billingMember, outsider] = await Promise.all([
      mk("sponsor", ["USER", "ADVERTISER"]),
      mk("admin1", ["USER", "ADMIN"]),
      mk("admin2", ["USER", "ADMIN"]),
      mk("creator", ["USER", "CREATOR"]),
      mk("viewer", ["USER"]),
      mk("billing", ["USER"]),
      mk("outsider", ["USER"]),
    ]);

    // Seed sponsor available funds in isolated test DB via canonical postLedger
    await atomic(async (tx) => {
      await account(tx, `clearing:${runTag}`, "CASH_CLEARING");
      await account(tx, `advertiser:${sponsor.id}`, "ADVERTISER_AVAILABLE", {
        userId: sponsor.id,
      });
      await postLedger(tx, {
        key: op(),
        kind: "DEVELOPMENT_DEPOSIT",
        referenceId: sponsor.id,
        description: "Pass 19 integration sponsor funds",
        isDemo: true,
        entries: [
          { accountId: `clearing:${runTag}`, amountMinor: -50_000n },
          { accountId: `advertiser:${sponsor.id}`, amountMinor: 50_000n },
        ],
      });
    });

    // 1. Create, fund, activate, validate real activity, complete, and settle a sponsored event
    const startPast = new Date(Date.now() - 7200_000).toISOString();
    const endFuture = new Date(Date.now() + 7200_000).toISOString();

    const { event: settledEvt } = await createEvent(sponsor, {
      slug: `p19-settled-${runTag.replaceAll("_", "-")}`,
      localizedContent: {
        en: {
          title: "Pass 19 Settled Rush",
          description: "Cryptographic settlement verification test event.",
          rules: "Free entry. Exact BigInt prize reserve conservation verified.",
        },
        fr: {
          title: "Rush Réglé Pass 19",
          description: "Événement de test pour la preuve cryptographique de règlement.",
          rules: "Participation gratuite. Conservation exacte de la cagnotte en BigInt.",
        },
      },
      configuration: {
        version: `v-${runTag}`,
        pointRules: { QUALIFIED_VIEW: 15, CLICK: 10 },
        maxPointsPerUserPerDay: 100,
        participantCap: 50,
        allowedCountries: ["FR"],
        milestones: [{ points: 10, title: { en: "Starter", fr: "Départ" } }],
        rewardTiers: [
          { fromRank: 1, toRank: 1, shareBps: 6000 },
          { fromRank: 2, toRank: 2, shareBps: 4000 },
        ],
        ruBonusBudgetMicros: "0",
        unusedFunds: "RETURN_SPONSOR",
      },
      startAt: startPast,
      endAt: endFuture,
      prizeBudgetMinor: "10000",
      sponsor: "Pass 19 Sponsor",
      visibility: "PUBLIC",
      idempotencyKey: op(),
    });
    settledEventSlug = settledEvt.slug;

    // Attach an active funded campaign to the event so validated activity awards canonical EventPoints
    const linkedCampaign = await db.campaign.create({
      data: {
        advertiserId: sponsor.id,
        name: `Pass 19 Linked Campaign ${runTag}`,
        description: "Approved event media fixture.",
        objective: "QUALIFIED_VIEW",
        destinationUrl: "https://example.com/p19-event-media",
        budgetMinor: 1000n,
        dailyBudgetMinor: 1000n,
        unitCostMinor: 25n,
        state: "ACTIVE",
        startAt: settledEvt.startAt,
        endAt: settledEvt.endAt,
        frequencyCap: 5,
        eventId: settledEvt.id,
        reviewReason: REVIEW_REASON,
        isDemo: true,
      },
    });
    await atomic(async (tx) => {
      await account(tx, `campaign:${linkedCampaign.id}`, "CAMPAIGN_ESCROW", {
        campaignId: linkedCampaign.id,
      });
      await postLedger(tx, {
        key: op(),
        kind: "DEVELOPMENT_EVENT_TEST_CAMPAIGN_RESERVE",
        referenceId: linkedCampaign.id,
        description: "Pass 19 linked campaign escrow",
        isDemo: true,
        entries: [
          { accountId: `advertiser:${sponsor.id}`, amountMinor: -1000n },
          { accountId: `campaign:${linkedCampaign.id}`, amountMinor: 1000n },
        ],
      });
    });
    await db.auditLog.create({
      data: {
        actorId: admin1.id,
        targetId: linkedCampaign.id,
        action: "CAMPAIGN_REVIEWED",
        details: { decision: "APPROVE", reason: REVIEW_REASON },
      },
    });

    await transitionEvent(sponsor, settledEvt.id, {
      action: "SUBMIT",
      reason: REVIEW_REASON,
      idempotencyKey: op(),
    });
    await reviewEvent(admin1, settledEvt.id, {
      decision: "APPROVE",
      reason: REVIEW_REASON,
    });
    await fundEventPrize(sponsor, settledEvt.id, {
      amountMinor: "10000",
      idempotencyKey: op(),
    });
    await transitionEvent(sponsor, settledEvt.id, {
      action: "ACTIVATE",
      reason: REVIEW_REASON,
      idempotencyKey: op(),
    });
    await joinEvent(creator, settledEvt.id);
    const submitted = await submitActivity(creator, {
      campaignId: linkedCampaign.id,
      eventId: settledEvt.id,
      type: "QUALIFIED_VIEW",
      idempotencyKey: op(),
      evidence: "Independent Pass 19 verified qualified view evidence.",
    });
    await reviewActivity(admin1, submitted.activity.id, {
      decision: "VALIDATE",
      reason: REVIEW_REASON,
      evidenceVerified: true,
    });

    // Advance system clock past event.endAt to COMPLETE and settle cleanly via canonical Four-Eyes flow
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(settledEvt.endAt.getTime() + 1000);
    try {
      await transitionEvent(sponsor, settledEvt.id, {
        action: "COMPLETE",
        reason: REVIEW_REASON,
        idempotencyKey: op(),
      });
      const preview = await createEventSettlementPreview(admin1, settledEvt.id);
      const expected = {
        operation: "EVENT_SETTLEMENT" as const,
        targetId: settledEvt.id,
        payload: {
          previewId: preview.settlement.id,
          fingerprint: preview.settlement.fingerprint,
        },
        ruleVersion: preview.settlement.ruleVersion,
      };
      const approval = await db.financialApproval.create({
        data: {
          id: randomUUID(),
          requesterId: admin1.id,
          ...expected,
          payloadHash: approvalPayloadHash(expected),
          reason: REVIEW_REASON,
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      const approved = await db.financialApproval.update({
        where: { id: approval.id },
        data: {
          state: "APPROVED",
          approverId: admin2.id,
          reviewedAt: new Date(),
          reviewReason: REVIEW_REASON,
        },
      });
      await finalizeEventSettlement(admin1, settledEvt.id, {
        previewId: preview.settlement.id,
        idempotencyKey: op(),
        approvalId: approved.id,
      });
    } finally {
      vi.useRealTimers();
    }

    // 2. Create a second ACTIVE (unsettled) event for Kit .ZIP + 404 unsettled proof check
    const { event: activeEvt } = await createEvent(sponsor, {
      slug: `p19-active-${runTag.replaceAll("_", "-")}`,
      localizedContent: {
        en: {
          title: "Pass 19 Live Event",
          description: "Active event for 1-Click Event Kit .ZIP verification.",
          rules: "Standard transparent Ruvora event rules apply.",
        },
        fr: {
          title: "Événement Actif Pass 19",
          description: "Événement actif pour le Kit Événement .ZIP en 1 clic.",
          rules: "Le règlement transparent officiel des événements Ruvora s'applique.",
        },
      },
      configuration: {
        version: `v2-${runTag}`,
        pointRules: { CLICK: 10 },
        maxPointsPerUserPerDay: 50,
        participantCap: 100,
        allowedCountries: ["FR"],
        milestones: [],
        rewardTiers: [],
        ruBonusBudgetMicros: "0",
        unusedFunds: "RETURN_SPONSOR",
      },
      startAt: startPast,
      endAt: endFuture,
      prizeBudgetMinor: "0",
      sponsor: "Pass 19 Sponsor",
      visibility: "PUBLIC",
      idempotencyKey: op(),
    });
    activeEventSlug = activeEvt.slug;
    await transitionEvent(sponsor, activeEvt.id, {
      action: "SUBMIT",
      reason: REVIEW_REASON,
      idempotencyKey: op(),
    });
    await reviewEvent(admin1, activeEvt.id, {
      decision: "APPROVE",
      reason: REVIEW_REASON,
    });
    await transitionEvent(sponsor, activeEvt.id, {
      action: "ACTIVATE",
      reason: REVIEW_REASON,
      idempotencyKey: op(),
    });

    // 3. Seed Workspace Members (VIEWER + BILLING) and a formula-injection AuditLog entry on sponsor's workspace
    await db.workspaceMember.createMany({
      data: [
        { ownerId: sponsor.id, memberId: viewerMember.id, role: "VIEWER" },
        { ownerId: sponsor.id, memberId: billingMember.id, role: "BILLING" },
      ],
    });
    await db.auditLog.create({
      data: {
        actorId: sponsor.id,
        action: "CAMPAIGN_CREATED",
        targetId: `camp_${runTag}`,
        details: { workspaceOwnerId: sponsor.id, campaignName: "=CMD|' /C calc'!A0" },
      },
    });

    // 4. Seed ProfileLinkClick rows across 3 time windows (2d, 15d, 60d ago)
    const nowMs = Date.now();
    await db.profileLinkClick.createMany({
      data: [
        {
          userId: creator.id,
          linkId: "lnk_a",
          createdAt: new Date(nowMs - 2 * 86_400_000),
        },
        {
          userId: creator.id,
          linkId: "lnk_a",
          createdAt: new Date(nowMs - 15 * 86_400_000),
        },
        {
          userId: creator.id,
          linkId: "lnk_b",
          createdAt: new Date(nowMs - 60 * 86_400_000),
        },
      ],
    });
  });

  afterAll(async () => {
    vi.useRealTimers();
    await db.$disconnect();
  });

  it("exports verifiable zero-PII Event Settlement Proof proving exact BigInt conservation (6000 awarded + 4000 refund = 10000 funded)", async () => {
    const proof = await exportEventSettlementProof(settledEventSlug, null);
    expect(proof.envelope.payload.schema).toBe("ruvora.event_settlement_proof.v1");
    expect(proof.envelope.payload.environment).toBe("DEVELOPMENT_SIMULATED");
    expect(proof.envelope.payload.fundedMinor).toBe("10000");
    expect(proof.envelope.payload.awardedMinor).toBe("6000");
    expect(proof.envelope.payload.refundMinor).toBe("4000");
    expect(proof.envelope.payload.reserveConservedExact).toBe(true);
    expect(proof.envelope.payload.allocations).toHaveLength(1);
    expect(proof.envelope.payload.allocations[0]?.handle).toBe(creator.handle);

    // Zero private email PII & zero internal userId leakage
    const serialized = JSON.stringify(proof.envelope);
    expect(serialized).not.toContain(creator.email);
    expect(serialized).not.toContain(creator.id);
    expect(serialized).not.toContain(sponsor.email);

    // Independently verified via client-side inspector + SHA-256
    const inspected = inspectVerifiableJsonArtifact(serialized);
    expect(inspected.kind).toBe("EVENT_SETTLEMENT_PROOF_V1");
    expect(inspected.reserveConservedVerified).toBe(true);
    const recomputed = createHash("sha256").update(inspected.canonicalTextToHash!).digest("hex");
    expect(recomputed).toBe(proof.canonicalPayloadSha256);
    expect(recomputed).toBe(inspected.embeddedSha256);

    // Unsettled active event MUST reject with 404 EVENT_NOT_SETTLED
    await expect(exportEventSettlementProof(activeEventSlug, null)).rejects.toMatchObject({
      code: "EVENT_NOT_SETTLED",
      status: 404,
    });
  });

  it("generates a valid 1-Click Sponsored Event Kit (.ZIP) with 5 files, SHA-256 manifest, and strictly 0 EUR / 0 RU minted", async () => {
    const txCountBefore = await db.ledgerTransaction.count();
    const kit = await generateEventKitZip(activeEventSlug, null, "fr");
    const txCountAfter = await db.ledgerTransaction.count();
    expect(txCountAfter).toBe(txCountBefore);

    // Valid PKZip signature (0x50 0x4B 0x03 0x04)
    expect(kit.zipBytes[0]).toBe(0x50);
    expect(kit.zipBytes[1]).toBe(0x4b);
    expect(kit.manifestSha256).toMatch(/^[a-f0-9]{64}$/);

    // Stored ZIP contains all 5 expected filenames and ruvora.event_kit_manifest.v1
    const rawText = Buffer.from(kit.zipBytes).toString("utf8");
    expect(rawText).toContain("01-rules-and-tiers.txt");
    expect(rawText).toContain("02-event.ics");
    expect(rawText).toContain("03-promo-scripts.txt");
    expect(rawText).toContain("04-qr-event.svg");
    expect(rawText).toContain("05-manifest.json");
    expect(rawText).toContain("ruvora.event_kit_manifest.v1");
    expect(rawText).toContain("NONE_0_EUR_0_RU");
  });

  it("produces backwards-compatible Signed GDPR Art. 20 V2 export verifiable via canonical SHA-256", async () => {
    const exported = (await exportUserGdprData(creator)) as Record<string, unknown> & {
      schemaVersion: string;
      integrity: {
        schema: string;
        algorithm: string;
        canonicalPayloadSha256: string;
        recordCounts: Record<string, number>;
      };
    };
    expect(exported.schemaVersion).toBe("ruvora-gdpr-v1");
    expect(exported.integrity.schema).toBe("ruvora.gdpr_export.v2");
    expect(exported.integrity.algorithm).toBe("SHA-256");
    expect(exported.integrity.canonicalPayloadSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.keys(exported.integrity.recordCounts)).toHaveLength(27);

    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain("passwordHash");
    const inspected = inspectVerifiableJsonArtifact(serialized);
    expect(inspected.kind).toBe("GDPR_EXPORT_V2");
    const recomputed = createHash("sha256").update(inspected.canonicalTextToHash!).digest("hex");
    expect(recomputed).toBe(exported.integrity.canonicalPayloadSha256);
    expect(canonicalizeJson(exported.integrity)).toContain("ruvora.gdpr_export.v2");
  });

  it("partitions Creator Bio Link Click Analytics V2 accurately across 7d, 30d, and all-time windows", async () => {
    const stats = await getCreatorLinkClickStats(creator);
    expect(stats.totalClicks).toBe(3);
    expect(stats.windows["7d"].totalClicks).toBe(1);
    expect(stats.windows["7d"].byLinkId.lnk_a).toBe(1);
    expect(stats.windows["7d"].byLinkId.lnk_b ?? 0).toBe(0);

    expect(stats.windows["30d"].totalClicks).toBe(2);
    expect(stats.windows["30d"].byLinkId.lnk_a).toBe(2);
    expect(stats.windows["30d"].byLinkId.lnk_b ?? 0).toBe(0);

    expect(stats.windows.all.totalClicks).toBe(3);
    expect(stats.windows.all.byLinkId.lnk_a).toBe(2);
    expect(stats.windows.all.byLinkId.lnk_b).toBe(1);
  });

  it("enforces fail-closed OWNER_ONLY RBAC on Workspace Audit CSV Export and neutralizes OWASP CSV formulas", async () => {
    // Workspace OWNER succeeds
    const ownerExport = await exportWorkspaceAuditCsv(sponsor, sponsor.id, {});
    expect(ownerExport.count).toBeGreaterThanOrEqual(1);
    expect(ownerExport.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(ownerExport.csv).toContain("CAMPAIGN_CREATED");
    expect(ownerExport.csv).toContain(`'@${sponsor.handle}`);

    // Platform ADMIN succeeds
    const adminExport = await exportWorkspaceAuditCsv(admin1, sponsor.id, {});
    expect(adminExport.count).toBeGreaterThanOrEqual(1);

    // VIEWER, BILLING, and outsider MUST be blocked with 403 fail-closed
    await expect(exportWorkspaceAuditCsv(viewerMember, sponsor.id, {})).rejects.toMatchObject({
      status: 403,
    });
    await expect(exportWorkspaceAuditCsv(billingMember, sponsor.id, {})).rejects.toMatchObject({
      status: 403,
    });
    await expect(exportWorkspaceAuditCsv(outsider, sponsor.id, {})).rejects.toMatchObject({
      status: 403,
    });
  });
});
