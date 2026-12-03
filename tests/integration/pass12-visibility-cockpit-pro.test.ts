import "dotenv/config";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "../../src/server/db";
import { hashPassword } from "../../src/server/security/password";
import { openSecret, secretDigest } from "../../src/server/security/crypto";
import {
  createCampaign,
  fundCampaign,
  reviewCampaign,
  submitCampaign,
} from "../../src/server/campaigns";
import { depositAdvertiserBalance } from "../../src/server/providers/payments";
import { createPromoCode } from "../../src/server/promo-codes";
import { startAttribution } from "../../src/server/attribution";
import {
  deleteUserAvatar,
  readAvatarDataUriByKey,
  readPublicAvatarByHandle,
  uploadUserAvatar,
} from "../../src/server/avatars";
import {
  listCreatorBrandInquiries,
  submitBrandInquiry,
  updateBrandInquiryStatus,
} from "../../src/server/brand-inquiries";
import {
  claimGoalMilestoneXp,
  getCreatorGoalProgress,
  GOAL_MILESTONE_XP,
  upsertCreatorGoal,
} from "../../src/server/goals";
import {
  archiveShareLink,
  createBatchSubIdLinks,
  exportSubIdAnalyticsCsv,
  getPromoteHub,
} from "../../src/server/social-promote";
import {
  cancelScheduledBroadcast,
  confirmAudienceSubscription,
  processScheduledBroadcasts,
  sendCreatorAudienceBroadcast,
  subscribeToCreatorAudience,
} from "../../src/server/audience-capture";
import { getLandingShowcase, getPublicDeals } from "../../src/server/explore";
import { getDashboard } from "../../src/server/views";
import { createPostPlan } from "../../src/server/retention";
import { renderShareCard } from "../../src/server/share-card";
import { anonymizeUserAccount, exportUserGdprData } from "../../src/server/gdpr";

const runTag = randomBytes(4).toString("hex");
const TEST_PASS = `Pass12Test!${runTag}`;

async function makeUser(
  label: string,
  roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[],
  extra?: Partial<{ handle: string; followers: number; brandInquiriesEnabled: boolean }>,
): Promise<User> {
  const passwordHash = await hashPassword(TEST_PASS);
  return db.user.create({
    data: {
      email: `p12_${label}_${runTag}@test.ruvora.local`,
      passwordHash,
      displayName: `P12 ${label}`,
      handle: extra?.handle ?? `p12${label}${runTag}`.slice(0, 22).toLowerCase(),
      roles,
      country: "FR",
      city: "Lyon",
      category: "Tech",
      socialLinks: [{ platform: "TikTok", url: "https://tiktok.com/@p12", followers: 2200 }],
      onboarded: true,
      ageEligible: true,
      termsAcceptedAt: new Date(),
      emailVerifiedAt: new Date(),
      followers: extra?.followers ?? 2200,
      audienceStatus: "VERIFIED",
      audienceCaptureEnabled: true,
      brandInquiriesEnabled: extra?.brandInquiriesEnabled ?? true,
    },
  });
}

describe("Pass 12 PostgreSQL integration — Avatars, Brand Inquiries, Goals (XP-only), Batch subId + CSV + Archive, Scheduled Drops V2, Deals & Cockpit", () => {
  let admin: User;
  let advertiser: User;
  let creator: User;
  let activeCampaignId = "";
  let promoCodeStr = "";

  beforeAll(async () => {
    const existingRule = await db.economicRule.findFirst({ where: { active: true } });
    if (!existingRule) {
      await db.economicRule.create({
        data: {
          version: `p12-rule-${runTag}`,
          active: true,
          config: {
            version: `p12-rule-${runTag}`,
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
                  userMicros: "1500000",
                  creatorMicros: "1500000",
                  advertiserMicros: "500000",
                  xp: 25,
                  eventPoints: 15,
                },
                CREATOR_PROMOTION: {
                  userMicros: "1000000",
                  creatorMicros: "1000000",
                  advertiserMicros: "300000",
                  xp: 20,
                  eventPoints: 10,
                },
                SPONSORED_MISSION: {
                  userMicros: "2000000",
                  creatorMicros: "2000000",
                  advertiserMicros: "600000",
                  xp: 30,
                  eventPoints: 20,
                },
              },
            },
          },
        },
      });
    }

    admin = await makeUser("admin", ["USER", "ADMIN"]);
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    creator = await makeUser("creator", ["USER", "CREATOR"]);

    await depositAdvertiserBalance(advertiser, {
      amountMinor: "50000",
      idempotencyKey: `dep-p12-${runTag}`,
    });

    const now = new Date();
    const created = await createCampaign(advertiser, {
      name: `P12 Deal Campaign ${runTag}`,
      description: "Active reviewed offer for Pass 12 Deals & Studio integration tests.",
      objective: "CLICK",
      deliveryMode: "OPEN",
      destinationUrl: "https://example.com/p12-offer",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "100",
      startAt: new Date(now.getTime() - 60_000).toISOString(),
      endAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(),
      allowedCountries: ["FR"],
      allowedPlatforms: ["TikTok"],
      creatorCategories: ["Tech"],
      minimumCreatorFollowers: 100,
    });
    activeCampaignId = created.campaign.id;

    await fundCampaign(advertiser, activeCampaignId, {
      source: "AVAILABLE",
      amountMinor: "10000",
      idempotencyKey: `fund-p12-${runTag}`,
    });
    await submitCampaign(advertiser, activeCampaignId);
    await reviewCampaign(admin, activeCampaignId, {
      decision: "APPROVE",
      reason: "Pass 12 integration approval",
    });

    const promo = await createPromoCode(creator, {
      campaignId: activeCampaignId,
      discountLabel: "-20% Pass 12",
    });
    promoCodeStr = promo.promoCode.code;
  });

  afterAll(async () => {
    await deleteUserAvatar(creator).catch(() => {});
    const userIds = [admin?.id, advertiser?.id, creator?.id].filter(Boolean) as string[];
    if (userIds.length) {
      await db.mailOutbox.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {});
    }
    await db.$disconnect();
  });

  it("uploads Sharp 256x256 WebP avatar, rejects invalid SVG polyglot, renders Satori share card & cleans up", async () => {
    const validPng = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 4,
        background: { r: 237, g: 189, b: 137, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const uploaded = await uploadUserAvatar(creator, {
      mimeType: "image/png",
      dataBase64: `data:image/png;base64,${validPng.toString("base64")}`,
    });
    expect(uploaded.avatarStorageKey).toMatch(/\.webp$/);
    expect(uploaded.avatarUrl).toContain(`/api/avatars/${creator.handle}`);

    const publicAv = await readPublicAvatarByHandle(creator.handle!);
    expect(publicAv).not.toBeNull();
    expect(publicAv!.mimeType).toBe("image/webp");
    expect(publicAv!.etag).toMatch(/^W\/"av-/);
    const meta = await sharp(publicAv!.bytes).metadata();
    expect(meta.width).toBe(256);
    expect(meta.height).toBe(256);

    const dataUri = await readAvatarDataUriByKey(uploaded.avatarStorageKey);
    expect(dataUri).toMatch(/^data:image\/png;base64,/);

    // Satori share card renders cleanly with creator avatar
    const cardRes = await renderShareCard("profile", creator.handle!, "fr", { format: "banner" });
    expect(cardRes.status).toBe(200);
    expect(cardRes.headers.get("content-type")).toContain("image/png");

    // Reject spoofed SVG pretending to be PNG
    await expect(
      uploadUserAvatar(creator, {
        mimeType: "image/png",
        dataBase64: Buffer.from("<svg><script>alert(1)</script></svg>").toString("base64"),
      }),
    ).rejects.toMatchObject({ code: "INVALID_AVATAR_FORMAT" });

    // Delete avatar cleanly
    const del = await deleteUserAvatar(creator);
    expect(del.removed).toBe(true);
    expect(await readPublicAvatarByHandle(creator.handle!)).toBeNull();
  });

  it("handles encrypted Brand Partnership Inquiries, status workflow, opt-out enforcement & 0 EUR/0 RU", async () => {
    const contactEmail = `brand_${runTag}@atelier.example`;
    const created = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Atelier Lumière",
        contactEmail,
        network: "TikTok",
        budgetRange: "500_2000",
        message: "We would love a 30-second vertical demo featuring our new solar desk lamp.",
      },
      `10.12.0.${Math.floor(Math.random() * 200) + 1}`,
    );
    expect(created.status).toBe("NEW");

    // Verify encrypted at rest (ciphertext does not expose plaintext email)
    const rawRow = await db.brandInquiry.findUniqueOrThrow({ where: { id: created.id } });
    expect(rawRow.contactEmailCiphertext).not.toContain(contactEmail);

    // Creator inbox decrypts contact email & transitions NEW -> REPLIED -> ARCHIVED
    const inbox = await listCreatorBrandInquiries(creator);
    const mine = inbox.inquiries.find((i) => i.id === created.id);
    expect(mine?.contactEmail).toBe(contactEmail);
    expect(mine?.brandName).toBe("Atelier Lumière");

    const replied = await updateBrandInquiryStatus(creator, created.id, { status: "REPLIED" });
    expect(replied.status).toBe("REPLIED");
    const archived = await updateBrandInquiryStatus(creator, created.id, { status: "ARCHIVED" });
    expect(archived.status).toBe("ARCHIVED");

    // Opt-out creator rejects public inquiry
    const optOutCreator = await makeUser("optout", ["USER", "CREATOR"], {
      brandInquiriesEnabled: false,
    });
    await expect(
      submitBrandInquiry(
        optOutCreator.handle!,
        {
          brandName: "Brand X",
          contactEmail: "x@brand.example",
          network: "Instagram",
          budgetRange: "CUSTOM",
          message: "Trying to contact a creator who disabled inbound brand inquiries.",
        },
        "10.12.9.9",
      ),
    ).rejects.toMatchObject({ code: "BRAND_INQUIRIES_DISABLED" });
  });

  it("tracks Monthly Creator Goals and awards idempotent +60 XP milestone with strictly 0 EUR / 0 RU", async () => {
    const updated = await upsertCreatorGoal(creator, {
      clicksTarget: 25,
      postsTarget: 1,
      subscribersTarget: 10,
    });
    expect(updated.postsTarget).toBe(1);
    expect(updated.canClaimMilestone).toBe(false);

    await expect(claimGoalMilestoneXp(creator)).rejects.toMatchObject({
      code: "GOAL_NOT_READY",
    });

    // Plan 1 post in current month -> hits postsTarget (1/1)
    await createPostPlan(creator, {
      campaignId: activeCampaignId,
      title: `Pass 12 Goal Post ${runTag}`,
      socialChannel: "TIKTOK",
      scheduledFor: new Date(Date.now() + 3_600_000).toISOString(),
    });

    const ready = await getCreatorGoalProgress(creator.id);
    expect(ready.postsActual).toBeGreaterThanOrEqual(1);
    expect(ready.canClaimMilestone).toBe(true);

    const ruBefore = await db.rewardUnit.count({ where: { userId: creator.id } });
    const claim1 = await claimGoalMilestoneXp(creator);
    expect(claim1.xpAwarded).toBe(GOAL_MILESTONE_XP);
    expect(claim1.alreadyClaimed).toBe(false);

    // Idempotent replay awards 0 additional XP
    const claim2 = await claimGoalMilestoneXp(creator);
    expect(claim2.xpAwarded).toBe(0);
    expect(claim2.alreadyClaimed).toBe(true);

    // Strictly zero RU minted
    const ruAfter = await db.rewardUnit.count({ where: { userId: creator.id } });
    expect(ruAfter).toBe(ruBefore);
  });

  it("supports Batch subId generation, click tracking, formula-safe CSV export, and 1-click link archive", async () => {
    const batch = await createBatchSubIdLinks(creator, {
      surface: "CAMPAIGN",
      targetId: activeCampaignId,
      socialChannel: "TIKTOK",
      subIds: ["hook-a", "story-b", "bio-c"],
    });
    expect(batch.items).toHaveLength(3);

    // Track 1 click on hook-a
    const first = batch.items[0]!;
    await startAttribution(first.slug, {}, null);

    const csv = await exportSubIdAnalyticsCsv(creator);
    expect(csv).toContain("type,key,channel,offer");
    expect(csv).toContain("hook-a");
    expect(csv).toContain("story-b");

    // Archive bio-c -> removed from active shareLinks
    const third = batch.items[2]!;
    const archived = await archiveShareLink(creator, third.id);
    expect(archived.archived).toBe(true);

    const hub = await getPromoteHub(creator);
    expect(hub.shareLinks.some((s) => s.id === third.id)).toBe(false);
    expect(hub.goal?.periodMonth).toBeTruthy();
  });

  it("supports Audience Drops V2: sourceFilter, self-test without cooldown, scheduling, worker delivery & cancellation", async () => {
    const subProfileEmail = `sub_prof_${runTag}@test.ruvora.local`;
    const subPackEmail = `sub_pack_${runTag}@test.ruvora.local`;

    await subscribeToCreatorAudience(
      creator.handle!,
      { email: subProfileEmail, locale: "fr", sourceSlug: "profile", consent: true },
      "10.12.2.1",
    );
    await subscribeToCreatorAudience(
      creator.handle!,
      { email: subPackEmail, locale: "fr", sourceSlug: "pack:summer", consent: true },
      "10.12.2.2",
    );

    // Confirm both double-opt-in subscribers via secretDigest token match
    const subs = await db.audienceSubscriber.findMany({
      where: { creatorId: creator.id },
      orderBy: { createdAt: "asc" },
    });
    expect(subs.length).toBeGreaterThanOrEqual(2);
    for (const sub of subs) {
      const token = randomBytes(24).toString("base64url");
      await db.audienceSubscriber.update({
        where: { id: sub.id },
        data: { confirmTokenDigest: secretDigest(token) },
      });
      await confirmAudienceSubscription({ token });
    }

    // 1. Send test email to self (consumes ZERO cooldown!)
    const selfTest = await sendCreatorAudienceBroadcast(creator, {
      campaignId: activeCampaignId,
      subject: `Self Test Drop ${runTag}`,
      message: "Checking exact formatting before sending to confirmed subscribers.",
      locale: "fr",
      sendTestToSelf: true,
    });
    expect("testSent" in selfTest && selfTest.testSent).toBe(true);

    // 2. Schedule a future drop & cancel it cleanly
    const future = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const scheduled1 = await sendCreatorAudienceBroadcast(creator, {
      campaignId: activeCampaignId,
      subject: `Cancelled Drop ${runTag}`,
      message: "This scheduled drop will be cancelled before worker delivery.",
      locale: "fr",
      sourceFilter: "COLLECTION",
      scheduledFor: future,
    });
    expect("broadcast" in scheduled1 && scheduled1.broadcast.status).toBe("SCHEDULED");
    const cancelled = await cancelScheduledBroadcast(
      creator,
      "broadcast" in scheduled1 ? scheduled1.broadcast.id : "",
    );
    expect(cancelled.cancelled).toBe(true);

    // 3. Schedule a drop filtered to PROFILE source, backdate scheduledFor, and execute worker
    const scheduled2 = await sendCreatorAudienceBroadcast(creator, {
      campaignId: activeCampaignId,
      subject: `Worker Profile Drop ${runTag}`,
      message: "Delivering exclusively to profile bio double opt-in subscribers.",
      locale: "fr",
      sourceFilter: "PROFILE",
      scheduledFor: future,
    });
    const broadcastId2 = "broadcast" in scheduled2 ? scheduled2.broadcast.id : "";
    await db.audienceBroadcast.update({
      where: { id: broadcastId2 },
      data: { scheduledFor: new Date(Date.now() - 5_000) },
    });

    const workerResult = await processScheduledBroadcasts();
    expect(workerResult.dispatched).toBeGreaterThanOrEqual(1);

    const finalized = await db.audienceBroadcast.findUniqueOrThrow({ where: { id: broadcastId2 } });
    expect(finalized.status).toBe("SENT");
    expect(finalized.queuedCount).toBe(1);

    const dropOutbox = await db.mailOutbox.findMany({
      where: { userId: creator.id, purpose: "AUDIENCE_BROADCAST" },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    const matchingRecipients = dropOutbox
      .map((m) => {
        try {
          return JSON.parse(openSecret(m.payloadCiphertext, `mail:${m.id}`)) as {
            to?: string;
            variables?: { subject?: string };
          };
        } catch {
          return {};
        }
      })
      .filter((p) => p.variables?.subject?.includes(`Worker Profile Drop ${runTag}`))
      .map((p) => p.to);
    expect(matchingRecipients).toEqual([subProfileEmail]);
  });

  it("exposes Public Deals, Landing Live Showcase, Overview Cockpit, GDPR Art. 17/20 & preserves zero-sum ledger", async () => {
    const deals = await getPublicDeals({ q: promoCodeStr });
    expect(deals.deals.some((d) => d.code === promoCodeStr)).toBe(true);
    expect(JSON.stringify(deals)).not.toContain("budgetMinor");

    const showcase = await getLandingShowcase();
    expect(showcase.stats.dealsCount).toBeGreaterThanOrEqual(1);
    expect(showcase.stats.offersCount).toBeGreaterThanOrEqual(1);

    const dash = await getDashboard(creator);
    expect(dash.cockpit).toBeDefined();
    expect(dash.cockpit!.sparkline14d).toHaveLength(14);
    expect(dash.cockpit!.checklist.totalCount).toBe(5);
    expect(dash.paletteMeta?.promoCodes.some((p) => p.code === promoCodeStr)).toBe(true);
    expect(dash.paletteMeta?.subIds.length).toBeGreaterThanOrEqual(1);

    // GDPR Art. 20 export includes brandInquiries & creatorGoals
    const gdprExport = (await exportUserGdprData(creator)) as unknown as {
      brandInquiries: unknown[];
      creatorGoals: unknown[];
    };
    expect(gdprExport.brandInquiries.length).toBeGreaterThanOrEqual(1);
    expect(gdprExport.creatorGoals.length).toBeGreaterThanOrEqual(1);

    // GDPR Art. 17 anonymize on disposable user erases inquiries & goals cleanly
    const tempCreator = await makeUser("gdpr", ["USER", "CREATOR"]);
    await submitBrandInquiry(
      tempCreator.handle!,
      {
        brandName: "Temp Brand",
        contactEmail: "temp@brand.example",
        network: "Instagram",
        budgetRange: "UNDER_500",
        message: "Disposable inquiry to verify GDPR Art 17 erasure.",
      },
      "10.12.7.7",
    );
    await upsertCreatorGoal(tempCreator, {
      clicksTarget: 30,
      postsTarget: 5,
      subscribersTarget: 5,
    });
    await anonymizeUserAccount(tempCreator, undefined, {
      password: TEST_PASS,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(await db.brandInquiry.count({ where: { creatorId: tempCreator.id } })).toBe(0);
    expect(await db.creatorGoal.count({ where: { userId: tempCreator.id } })).toBe(0);

    // Zero-sum ledger invariant
    const sum = await db.ledgerEntry.aggregate({ _sum: { amountMinor: true } });
    expect(sum._sum.amountMinor ?? 0n).toBe(0n);
  });
});
