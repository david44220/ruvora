import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "../../src/server/db";
import { hashPassword } from "../../src/server/security/password";
import {
  createCampaign,
  fundCampaign,
  reviewCampaign,
  submitCampaign,
  topUpCampaign,
} from "../../src/server/campaigns";
import { depositAdvertiserBalance } from "../../src/server/providers/payments";
import { reviewActivity, submitActivity } from "../../src/server/activities";
import { applyUgcBrief, listUgcMessages, postUgcMessage } from "../../src/server/directory-ugc";
import { createPromoCode, updatePromoCodeRules } from "../../src/server/promo-codes";
import { generateCampaignExecutiveReportPdf } from "../../src/server/pdf";
import { listWorkspaceAuditLogs } from "../../src/server/workspaces";
import { addWorkspaceMember } from "../../src/server/integrations";
import { renderShareCard } from "../../src/server/share-card";
import { anonymizeUserAccount, exportUserGdprData } from "../../src/server/gdpr";

const runTag = randomBytes(4).toString("hex");
const TEST_PASS = `Pass10Test!${runTag}`;

async function makeUser(
  label: string,
  roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[],
  extra?: Partial<{ handle: string; followers: number; notificationPrefs: object }>,
): Promise<User> {
  const passwordHash = await hashPassword(TEST_PASS);
  return db.user.create({
    data: {
      email: `p10_${label}_${runTag}@test.ruvora.local`,
      passwordHash,
      displayName: `P10 ${label}`,
      handle: extra?.handle ?? `p10${label}${runTag}`.slice(0, 22).toLowerCase(),
      roles,
      country: "FR",
      onboarded: true,
      ageEligible: true,
      termsAcceptedAt: new Date(),
      emailVerifiedAt: new Date(),
      followers: extra?.followers ?? 500,
      audienceStatus: "VERIFIED",
      ...(extra?.notificationPrefs ? { notificationPrefs: extra.notificationPrefs } : {}),
    },
  });
}

describe("Pass 10 PostgreSQL integration — Top-Up, Budget Alerts, Executive PDF, UGC Threads, Promo Rules, Workspace Audit & Share Card ETag", () => {
  let admin: User;
  let advertiserA: User;
  let managerA: User;
  let advertiserB: User;
  let creator: User;
  let participant1: User;
  let participant2: User;
  let activeCampaignId = "";
  let ugcCampaignId = "";
  let ugcDeliverableId = "";

  beforeAll(async () => {
    const existingRule = await db.economicRule.findFirst({ where: { active: true } });
    if (!existingRule) {
      await db.economicRule.create({
        data: {
          version: `p10-rule-${runTag}`,
          active: true,
          config: {
            version: `p10-rule-${runTag}`,
            campaignReviewRequired: true,
            creatorFollowerThreshold: 10,
            poolBps: 5000,
            categoryBps: { USER: 3000, CREATOR: 3500, ADVERTISER: 2000, REFERRAL: 1500 },
            reward: {
              rates: {
                CLICK: {
                  userMicros: "500000",
                  creatorMicros: "500000",
                  advertiserMicros: "250000",
                  xp: 10,
                  eventPoints: 5,
                },
                QUALIFIED_VIEW: {
                  userMicros: "750000",
                  creatorMicros: "750000",
                  advertiserMicros: "250000",
                  xp: 15,
                  eventPoints: 8,
                },
                CONVERSION: {
                  userMicros: "2000000",
                  creatorMicros: "2000000",
                  advertiserMicros: "500000",
                  xp: 30,
                  eventPoints: 20,
                },
                CREATOR_PROMOTION: {
                  userMicros: "500000",
                  creatorMicros: "1000000",
                  advertiserMicros: "250000",
                  xp: 15,
                  eventPoints: 10,
                },
                SPONSORED_MISSION: {
                  userMicros: "1000000",
                  creatorMicros: "1000000",
                  advertiserMicros: "300000",
                  xp: 20,
                  eventPoints: 15,
                },
                IMPRESSION: {
                  userMicros: "100000",
                  creatorMicros: "100000",
                  advertiserMicros: "100000",
                  xp: 2,
                  eventPoints: 1,
                },
              },
            },
            referral: {
              bps: 1000,
              perActivityCapMicros: "1000000",
              monthlyCapMicros: "20000000",
              maxQualifiedReferees: 50,
              windowDays: 365,
            },
          },
        },
      });
    }

    admin = await makeUser("adm", ["ADMIN"]);
    advertiserA = await makeUser("adva", ["ADVERTISER"]);
    managerA = await makeUser("mgra", ["USER"]);
    advertiserB = await makeUser("advb", ["ADVERTISER"]);
    creator = await makeUser("cre", ["USER", "CREATOR"], { followers: 1200 });
    participant1 = await makeUser("par1", ["USER"]);
    participant2 = await makeUser("par2", ["USER"]);

    // Add managerA as CAMPAIGN_MANAGER in advertiserA's agency workspace
    await addWorkspaceMember(advertiserA, { email: managerA.email, role: "CAMPAIGN_MANAGER" });

    // Fund advertiserA available balance (development simulation)
    await depositAdvertiserBalance(advertiserA, {
      amountMinor: "50000",
      idempotencyKey: `p10-dep-${runTag}`,
    });

    const startAt = new Date(Date.now() - 60_000).toISOString();
    const endAt = new Date(Date.now() + 14 * 86_400_000).toISOString();

    // Create a campaign with budget 2000 minor (20 EUR), unitCost 1000 minor (10 EUR) -> 2 actions = 100%
    const created = await createCampaign(advertiserA, {
      name: `P10 Alert Camp ${runTag}`,
      description: "Testing budget alerts, top-up, promo rules & PDF report.",
      objective: "CLICK",
      destinationUrl: "https://example.com/p10",
      budgetMinor: "2000",
      dailyBudgetMinor: "2000",
      unitCostMinor: "1000",
      startAt,
      endAt,
      frequencyCap: 5,
    });
    activeCampaignId = created.campaign.id;

    // Draft top-up must fail with CAMPAIGN_TOP_UP_INVALID_STATE
    await expect(
      topUpCampaign(advertiserA, activeCampaignId, {
        amountMinor: "500",
        source: "AVAILABLE",
        idempotencyKey: `p10-draft-tu-${runTag}`,
      }),
    ).rejects.toMatchObject({ code: "CAMPAIGN_TOP_UP_INVALID_STATE" });

    await fundCampaign(advertiserA, activeCampaignId, {
      amountMinor: "2000",
      source: "AVAILABLE",
      idempotencyKey: `p10-fund-${runTag}`,
    });
    await submitCampaign(advertiserA, activeCampaignId);
    await reviewCampaign(admin, activeCampaignId, {
      decision: "APPROVE",
      reason: "Approved Pass 10 integration campaign.",
    });

    // Create a UGC_BRIEF campaign for UGC thread tests
    const ugcCreated = await createCampaign(advertiserA, {
      name: `P10 UGC Brief ${runTag}`,
      description: "Testing structured UGC discussion thread.",
      objective: "CLICK",
      deliveryMode: "UGC_BRIEF",
      destinationUrl: "https://example.com/p10-ugc",
      budgetMinor: "1000",
      dailyBudgetMinor: "1000",
      unitCostMinor: "500",
      startAt,
      endAt,
    });
    ugcCampaignId = ugcCreated.campaign.id;
    await fundCampaign(advertiserA, ugcCampaignId, {
      amountMinor: "1000",
      source: "AVAILABLE",
      idempotencyKey: `p10-ugcfund-${runTag}`,
    });
    await submitCampaign(advertiserA, ugcCampaignId);
    await reviewCampaign(admin, ugcCampaignId, {
      decision: "APPROVE",
      reason: "Approved Pass 10 UGC campaign.",
    });
    const applied = await applyUgcBrief(creator, ugcCampaignId, {
      pitch: "I would love to produce an authentic 30s vertical story for your launch.",
    });
    ugcDeliverableId = applied.id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("enforces PromoCode maxUses & expiresAt rules on activity submission and workspace RBAC on rule updates", async () => {
    const createdPromo = await createPromoCode(creator, {
      campaignId: activeCampaignId,
      discountLabel: "-15%",
      maxUses: 1,
    });
    expect(createdPromo.promoCode.maxUses).toBe(1);

    // Participant 1 redeems the code and admin validates -> usesCount becomes 1
    const act1 = await submitActivity(participant1, {
      campaignId: activeCampaignId,
      type: "CLICK",
      idempotencyKey: `p10-act1-${runTag}`,
      promoCode: createdPromo.promoCode.code,
    });
    await reviewActivity(admin, act1.activity.id, {
      decision: "VALIDATE",
      reason: "Validated first click with promo code.",
      evidenceVerified: true,
    });

    const refreshedPromo = await db.promoCode.findUniqueOrThrow({
      where: { id: createdPromo.promoCode.id },
    });
    expect(refreshedPromo.usesCount).toBe(1);

    // Participant 2 attempts to use the maxed-out code -> PROMO_CODE_LIMIT_REACHED (409)
    await expect(
      submitActivity(participant2, {
        campaignId: activeCampaignId,
        type: "CLICK",
        idempotencyKey: `p10-act2-cap-${runTag}`,
        promoCode: createdPromo.promoCode.code,
      }),
    ).rejects.toMatchObject({ code: "PROMO_CODE_LIMIT_REACHED", status: 409 });

    // Unrelated advertiserB cannot edit this promo code's rules
    await expect(
      updatePromoCodeRules(advertiserB, createdPromo.promoCode.id, { maxUses: 10 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Campaign's advertiserA raises cap to 5 and sets expiresAt in the past -> PROMO_CODE_EXPIRED
    await updatePromoCodeRules(advertiserA, createdPromo.promoCode.id, {
      maxUses: 5,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    await expect(
      submitActivity(participant2, {
        campaignId: activeCampaignId,
        type: "CLICK",
        idempotencyKey: `p10-act2-exp-${runTag}`,
        promoCode: createdPromo.promoCode.code,
      }),
    ).rejects.toMatchObject({ code: "PROMO_CODE_EXPIRED", status: 409 });
  });

  it("emits 50% / 80% / 95% budget threshold alerts to owner & workspace managers and supports idempotent 1-click escrow top-up with 0 RU", async () => {
    // After act1 (1000 minor spent out of 2000 minor), 50% threshold MUST have been triggered!
    const campAfter1 = await db.campaign.findUniqueOrThrow({ where: { id: activeCampaignId } });
    expect(campAfter1.budgetThresholdsNotified).toEqual([50]);

    const ownerAlert50 = await db.notification.findFirst({
      where: { userId: advertiserA.id, kind: "BUDGET_THRESHOLD" },
    });
    const managerAlert50 = await db.notification.findFirst({
      where: { userId: managerA.id, kind: "BUDGET_THRESHOLD" },
    });
    expect(ownerAlert50).toBeTruthy();
    expect(managerAlert50).toBeTruthy();

    // Validate second activity (2000/2000 = 100% consumed) -> triggers 80% and 95% once!
    const act2 = await submitActivity(participant2, {
      campaignId: activeCampaignId,
      type: "CLICK",
      idempotencyKey: `p10-act2-ok-${runTag}`,
    });
    await reviewActivity(admin, act2.activity.id, {
      decision: "VALIDATE",
      reason: "Validated second click reaching 100% budget.",
      evidenceVerified: true,
    });
    const campAfter2 = await db.campaign.findUniqueOrThrow({ where: { id: activeCampaignId } });
    expect(campAfter2.budgetThresholdsNotified).toEqual([50, 80, 95]);

    // Check RU count before top-up
    const ruBefore = await db.rewardUnit.count({ where: { userId: advertiserA.id } });

    // 1-Click Escrow Top-Up (+3000 minor -> budget 5000 minor, remaining 3000 minor -> 40% consumed -> re-arms 50/80/95!)
    const topUpKey = `p10-tu-${runTag}`;
    const topped = await topUpCampaign(advertiserA, activeCampaignId, {
      amountMinor: "3000",
      source: "AVAILABLE",
      idempotencyKey: topUpKey,
    });
    expect(topped.idempotentReplay).toBe(false);
    expect(topped.campaign.budgetMinor).toBe(5000n);
    expect(topped.remainingMinor).toBe(3000n);
    expect(topped.campaign.budgetThresholdsNotified).toEqual([]);
    expect(topped.transaction.kind).toBe("CAMPAIGN_TOP_UP");

    // Zero RU minted by top-up!
    const ruAfter = await db.rewardUnit.count({ where: { userId: advertiserA.id } });
    expect(ruAfter).toBe(ruBefore);

    // Exact idempotent replay succeeds cleanly without double-charging
    const replay = await topUpCampaign(advertiserA, activeCampaignId, {
      amountMinor: "3000",
      source: "AVAILABLE",
      idempotencyKey: topUpKey,
    });
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.transaction.id).toBe(topped.transaction.id);

    // Conflicting amount with same key throws IDEMPOTENCY_CONFLICT (409)
    await expect(
      topUpCampaign(advertiserA, activeCampaignId, {
        amountMinor: "4000",
        source: "AVAILABLE",
        idempotencyKey: topUpKey,
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
  });

  it("generates a workspace-scoped Executive Campaign Report PDF 1.4 and rejects unauthorized advertisers", async () => {
    const ownerPdf = await generateCampaignExecutiveReportPdf(advertiserA, activeCampaignId, "fr");
    expect(ownerPdf.filename).toContain("ruvora-report-");
    expect(ownerPdf.buffer.subarray(0, 8).toString("utf8")).toBe("%PDF-1.4");
    const pdfText = ownerPdf.buffer.toString("utf8");
    expect(pdfText).toContain("20.00 EUR");

    // Delegated workspace manager can also download the Executive Report PDF
    const managerPdf = await generateCampaignExecutiveReportPdf(
      managerA,
      activeCampaignId,
      "en",
      advertiserA.id,
    );
    expect(managerPdf.buffer.subarray(0, 8).toString("utf8")).toBe("%PDF-1.4");

    // Unrelated advertiserB is denied
    await expect(
      generateCampaignExecutiveReportPdf(advertiserB, activeCampaignId, "en"),
    ).rejects.toMatchObject({ code: "CAMPAIGN_NOT_FOUND", status: 404 });
  });

  it("supports structured UGC discussion threads with RBAC, notifications, 0 EUR/RU, and GDPR Art. 17/20", async () => {
    const ruCreatorBefore = await db.rewardUnit.count({ where: { userId: creator.id } });
    const ledgerBefore = await db.ledgerTransaction.count();

    const m1 = await postUgcMessage(creator, ugcDeliverableId, {
      body: "Bonjour ! Pouvez-vous confirmer si le hashtag #studio est requis en premier ?",
    });
    expect(m1.message.authorRole).toBe("CREATOR");

    // Delegated workspace manager can read & reply on behalf of advertiserA
    const m2 = await postUgcMessage(
      managerA,
      ugcDeliverableId,
      { body: "Oui, merci d'inclure #studio et #collaboration dès la première ligne." },
      advertiserA.id,
    );
    expect(m2.message.authorRole).toBe("ADVERTISER");

    const thread = await listUgcMessages(creator, ugcDeliverableId);
    expect(thread.messages.length).toBe(2);
    expect(thread.messages[0]!.authorRole).toBe("CREATOR");
    expect(thread.messages[1]!.authorRole).toBe("ADVERTISER");

    // Unrelated advertiserB or participant1 gets 403 UGC_MESSAGE_FORBIDDEN
    await expect(listUgcMessages(advertiserB, ugcDeliverableId)).rejects.toMatchObject({
      code: "UGC_MESSAGE_FORBIDDEN",
      status: 403,
    });
    await expect(
      postUgcMessage(participant1, ugcDeliverableId, { body: "Intruder message" }),
    ).rejects.toMatchObject({ code: "UGC_MESSAGE_FORBIDDEN", status: 403 });

    // Both parties received UGC_MESSAGE notifications
    const creatorNotif = await db.notification.findFirst({
      where: { userId: creator.id, kind: "UGC_MESSAGE" },
    });
    const advNotif = await db.notification.findFirst({
      where: { userId: advertiserA.id, kind: "UGC_MESSAGE" },
    });
    expect(creatorNotif).toBeTruthy();
    expect(advNotif).toBeTruthy();

    // Strictly 0 EUR / 0 RU created by messaging
    expect(await db.rewardUnit.count({ where: { userId: creator.id } })).toBe(ruCreatorBefore);
    expect(await db.ledgerTransaction.count()).toBe(ledgerBefore);

    // GDPR Article 20 export includes ugcMessages, and Article 17 anonymization erases them
    const gdprExport = (await exportUserGdprData(creator)) as { ugcMessages: { id: string }[] };
    expect(gdprExport.ugcMessages.some((m) => m.id === m1.message.id)).toBe(true);

    await anonymizeUserAccount(creator, undefined, {
      password: TEST_PASS,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    const remainingByCreator = await db.ugcMessage.count({ where: { authorId: creator.id } });
    expect(remainingByCreator).toBe(0);
  });

  it("isolates Agency Workspace Audit Log entries per workspace and supports category filtering", async () => {
    const allA = await listWorkspaceAuditLogs(advertiserA, advertiserA.id, { category: "all" });
    const actionsA = allA.items.map((i) => i.action);
    expect(actionsA).toContain("CAMPAIGN_TOPPED_UP");
    expect(actionsA).toContain("UGC_MESSAGE_POSTED");
    expect(actionsA).toContain("PROMO_CODE_RULES_UPDATED");
    expect(actionsA).toContain("WORKSPACE_MEMBER_ADDED");

    const billingA = await listWorkspaceAuditLogs(managerA, advertiserA.id, {
      category: "billing",
    });
    expect(
      billingA.items.every((i) => ["CAMPAIGN_FUNDED", "CAMPAIGN_TOPPED_UP"].includes(i.action)),
    ).toBe(true);
    expect(billingA.items.some((i) => i.action === "CAMPAIGN_TOPPED_UP")).toBe(true);

    // Strict isolation: advertiserB sees none of advertiserA's workspace events
    const allB = await listWorkspaceAuditLogs(advertiserB, advertiserB.id, { category: "all" });
    expect(allB.items.some((i) => i.targetId === activeCampaignId)).toBe(false);
    expect(allB.items.some((i) => i.targetId === ugcDeliverableId)).toBe(false);
  });

  it("returns deterministic ETag on /share-card/* and short-circuits with 304 Not Modified on If-None-Match", async () => {
    const res1 = await renderShareCard("profile", advertiserA.handle!, "fr");
    expect(res1.status).toBe(200);
    const etag = res1.headers.get("etag");
    expect(etag).toMatch(/^W\/"sc-[0-9a-f]{24}"$/);

    const res304 = await renderShareCard("profile", advertiserA.handle!, "fr", {
      ifNoneMatch: etag,
    });
    expect(res304.status).toBe(304);
    expect(res304.headers.get("etag")).toBe(etag);
    expect((await res304.arrayBuffer()).byteLength).toBe(0);
  });
});
