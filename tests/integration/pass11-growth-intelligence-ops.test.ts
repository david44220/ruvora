import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "../../src/server/db";
import { hashPassword } from "../../src/server/security/password";
import { tokenDigest } from "../../src/server/auth";
import { sealSecret, secretDigest } from "../../src/server/security/crypto";
import {
  createCampaign,
  fundCampaign,
  listCampaigns,
  reviewCampaign,
  submitCampaign,
} from "../../src/server/campaigns";
import { depositAdvertiserBalance } from "../../src/server/providers/payments";
import {
  buildSubscriberUnsubscribeToken,
  confirmAudienceSubscription,
  listCreatorAudienceBroadcasts,
  sendCreatorAudienceBroadcast,
  subscribeToCreatorAudience,
  unsubscribeAudience,
} from "../../src/server/audience-capture";
import { createShareLink, startAttribution } from "../../src/server/attribution";
import { getPromoteHub, getSubIdAnalytics } from "../../src/server/social-promote";
import { renderShareCard } from "../../src/server/share-card";
import { getAdminOpsHealth, retryFailedMailOutbox } from "../../src/server/ops-health";
import { anonymizeUserAccount, exportUserGdprData } from "../../src/server/gdpr";

const runTag = randomBytes(4).toString("hex");
const TEST_PASS = `Pass11Test!${runTag}`;

async function makeUser(
  label: string,
  roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[],
  extra?: Partial<{
    handle: string;
    followers: number;
    category: string;
    city: string;
    mfaEnabledAt: Date;
  }>,
): Promise<User> {
  const passwordHash = await hashPassword(TEST_PASS);
  return db.user.create({
    data: {
      email: `p11_${label}_${runTag}@test.ruvora.local`,
      passwordHash,
      displayName: `P11 ${label}`,
      handle: extra?.handle ?? `p11${label}${runTag}`.slice(0, 22).toLowerCase(),
      roles,
      country: "FR",
      city: extra?.city ?? "Paris",
      category: extra?.category ?? "Lifestyle",
      socialLinks: [
        { platform: "Instagram", url: "https://instagram.com/p11test", followers: 1500 },
      ],
      onboarded: true,
      ageEligible: true,
      termsAcceptedAt: new Date(),
      emailVerifiedAt: new Date(),
      followers: extra?.followers ?? 1500,
      audienceStatus: "VERIFIED",
      audienceCaptureEnabled: true,
      ...(extra?.mfaEnabledAt ? { mfaEnabledAt: extra.mfaEnabledAt } : {}),
    },
  });
}

describe("Pass 11 PostgreSQL integration — Audience Broadcasts, Post-Tag subId, Smart Match, Event Share Cards & Admin Ops Health", () => {
  let admin: User;
  let advertiser: User;
  let creator: User;
  let activeCampaignId = "";
  let publicEventSlug = "";
  let adminFreshToken = "";
  let adminStaleToken = "";

  beforeAll(async () => {
    const existingRule = await db.economicRule.findFirst({ where: { active: true } });
    if (!existingRule) {
      await db.economicRule.create({
        data: {
          version: `p11-rule-${runTag}`,
          active: true,
          config: {
            version: `p11-rule-${runTag}`,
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
                  userMicros: "1250000",
                  creatorMicros: "1250000",
                  advertiserMicros: "400000",
                  xp: 20,
                  eventPoints: 12,
                },
              },
            },
            attribution: {
              windowDays: 30,
              model: "FIRST_ELIGIBLE_CREATOR",
              maxSessionsPerVisitorPerDay: 50,
            },
            referral: {
              enabled: true,
              rateBps: 1000,
              maxPerActivityMicros: "500000",
              maxPerReferrerPeriodMicros: "10000000",
              maxQualifiedReferees: 50,
            },
          },
        },
      });
    }

    admin = await makeUser("admin", ["USER", "ADMIN"], { mfaEnabledAt: new Date() });
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    creator = await makeUser("creator", ["USER", "CREATOR"]);

    // Enroll MFA credential + 1 fresh session and 1 stale session for admin retry checks
    await db.mfaCredential.create({
      data: {
        userId: admin.id,
        secretCiphertext: sealSecret("JBSWY3DPEHPK3PXP", `mfa:${admin.id}`),
      },
    });
    adminFreshToken = randomBytes(24).toString("base64url");
    adminStaleToken = randomBytes(24).toString("base64url");
    await db.session.createMany({
      data: [
        {
          id: randomUUID(),
          userId: admin.id,
          tokenHash: tokenDigest(adminFreshToken),
          expiresAt: new Date(Date.now() + 3600_000),
          authenticatedAt: new Date(),
          mfaVerifiedAt: new Date(),
        },
        {
          id: randomUUID(),
          userId: admin.id,
          tokenHash: tokenDigest(adminStaleToken),
          expiresAt: new Date(Date.now() + 3600_000),
          authenticatedAt: new Date(Date.now() - 60 * 60_000),
          mfaVerifiedAt: new Date(Date.now() - 60 * 60_000),
        },
      ],
    });

    await depositAdvertiserBalance(advertiser, {
      amountMinor: "50000",
      currency: "EUR",
      idempotencyKey: `p11-dep-${runTag}`,
    });

    const startAt = new Date(Date.now() - 60_000).toISOString();
    const endAt = new Date(Date.now() + 30 * 86_400_000).toISOString();

    const { campaign: camp } = await createCampaign(advertiser, {
      name: `P11 Smart Campaign ${runTag}`,
      description: "Campaign validating Pass 11 growth & intelligence features",
      objective: "CLICK",
      destinationUrl: "https://example.com/p11-offer",
      budgetMinor: "10000",
      dailyBudgetMinor: "10000",
      unitCostMinor: "200",
      startAt,
      endAt,
      allowedCountries: ["FR"],
      allowedCities: ["Paris"],
      allowedPlatforms: ["Instagram"],
      creatorCategories: ["Lifestyle"],
      minimumCreatorFollowers: 10,
      frequencyCap: 5,
      creativeBrief: {
        headline: "Pass 11 Smart Headline",
        talkingPoints: ["Point A", "Point B"],
        hashtags: ["#ruvora"],
        disclosureNote: "#collaboration",
      },
    });
    activeCampaignId = camp.id;
    await fundCampaign(advertiser, camp.id, {
      amountMinor: "10000",
      idempotencyKey: `p11-fund-${runTag}`,
    });
    await submitCampaign(advertiser, camp.id);
    await reviewCampaign(admin, camp.id, { decision: "APPROVE", reason: "Approved for P11 test" });

    publicEventSlug = `p11-event-${runTag}`;
    await db.event.create({
      data: {
        slug: publicEventSlug,
        title: `Pass 11 Event ${runTag}`,
        description: "Sponsored event for social promotion kit",
        ownerId: advertiser.id,
        visibility: "PUBLIC",
        state: "ACTIVE",
        startAt: new Date(Date.now() - 60_000),
        endAt: new Date(Date.now() + 7 * 86_400_000),
        rules: { summary: "Pass 11 test rules" },
        localizedContent: {
          en: { title: `Pass 11 Event ${runTag}`, description: "English desc", rules: "Rules" },
          fr: { title: `Événement Pass 11 ${runTag}`, description: "Desc FR", rules: "Règles" },
        },
        isDemo: true,
      },
    });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("sends double-opt-in Audience Broadcast drops to CONFIRMED subscribers only, enforces 24h cooldown, supports HMAC 1-click unsubscribe, and mints 0 EUR / 0 RU", async () => {
    // 1. Add 2 subscribers: confirm only 1, leave 1 pending
    await subscribeToCreatorAudience(
      creator.handle!,
      {
        email: `confirmed_${runTag}@example.com`,
        locale: "fr",
        sourceSlug: "profile",
        consent: true,
      },
      `10.11.0.1`,
    );
    await subscribeToCreatorAudience(
      creator.handle!,
      {
        email: `pending_${runTag}@example.com`,
        locale: "fr",
        sourceSlug: "profile",
        consent: true,
      },
      `10.11.0.2`,
    );

    const subs = await db.audienceSubscriber.findMany({
      where: { creatorId: creator.id },
      orderBy: { createdAt: "asc" },
    });
    expect(subs.length).toBe(2);
    const confirmedSub = subs[0]!;
    // Confirm first subscriber using direct token digest match
    const knownConfirmToken = randomBytes(24).toString("base64url");
    await db.audienceSubscriber.update({
      where: { id: confirmedSub.id },
      data: { confirmTokenDigest: secretDigest(knownConfirmToken) },
    });
    await confirmAudienceSubscription({ token: knownConfirmToken });

    // 2. Dry-run preview returns exact confirmed count (1) without creating a broadcast or mail
    const preview = await sendCreatorAudienceBroadcast(creator, {
      campaignId: activeCampaignId,
      subject: "Mon bon plan Pass 11",
      message: "Découvrez cette sélection partenaire testée par mes soins.",
      locale: "fr",
      preview: true,
    });
    expect(preview.preview).toBe(true);
    if ("recipientCount" in preview) {
      expect(preview.recipientCount).toBe(1);
      expect(preview.targetUrl).toContain("/go/");
    }

    const ruBefore = await db.rewardUnit.count({ where: { userId: creator.id } });
    const ledgerBefore = await db.ledgerEntry.count({ where: { accountId: `user:${creator.id}` } });

    // 3. Real send queues strictly 1 encrypted MailOutbox (AUDIENCE_BROADCAST)
    const sent = await sendCreatorAudienceBroadcast(creator, {
      campaignId: activeCampaignId,
      subject: "Mon bon plan Pass 11",
      message: "Découvrez cette sélection partenaire testée par mes soins.",
      locale: "fr",
      preview: false,
    });
    expect(sent.preview).toBe(false);
    if ("broadcast" in sent) {
      expect(sent.broadcast.recipientCount).toBe(1);
      expect(sent.broadcast.queuedCount).toBe(1);
    }

    const outboxRows = await db.mailOutbox.findMany({
      where: { userId: creator.id, purpose: "AUDIENCE_BROADCAST" },
    });
    expect(outboxRows.length).toBe(1);

    // Strictly 0 EUR / 0 RU created on broadcast send
    expect(await db.rewardUnit.count({ where: { userId: creator.id } })).toBe(ruBefore);
    expect(await db.ledgerEntry.count({ where: { accountId: `user:${creator.id}` } })).toBe(
      ledgerBefore,
    );

    // 4. Immediate second broadcast hits 24h anti-spam cooldown
    await expect(
      sendCreatorAudienceBroadcast(creator, {
        campaignId: activeCampaignId,
        subject: "Second Drop Trop Tôt",
        message: "Ce deuxième envoi doit être bloqué par le délai 24h.",
        locale: "fr",
        preview: false,
      }),
    ).rejects.toMatchObject({ code: "AUDIENCE_BROADCAST_COOLDOWN", status: 429 });

    const history = await listCreatorAudienceBroadcasts(creator);
    expect(history.broadcasts.length).toBe(1);
    expect(history.nextAllowedAt).toBeTruthy();

    // 5. Signed HMAC 1-click unsubscribe token works cleanly
    const signedUnsub = buildSubscriberUnsubscribeToken(confirmedSub.id, creator.id);
    const unsubRes = await unsubscribeAudience({ token: signedUnsub });
    expect(unsubRes.status).toBe("UNSUBSCRIBED");
    const updatedSub = await db.audienceSubscriber.findUniqueOrThrow({
      where: { id: confirmedSub.id },
    });
    expect(updatedSub.status).toBe("UNSUBSCRIBED");

    // 6. GDPR Art. 20 export includes audienceBroadcasts
    const gdpr = (await exportUserGdprData(creator)) as { audienceBroadcasts?: unknown[] };
    expect(Array.isArray(gdpr.audienceBroadcasts)).toBe(true);
    expect(gdpr.audienceBroadcasts?.length).toBe(1);
  });

  it("creates post-tagged (subId) ShareLinks, rejects invalid subId, and tracks clicks per subId", async () => {
    await expect(
      createShareLink(creator, {
        surface: "CAMPAIGN",
        targetId: activeCampaignId,
        socialChannel: "TIKTOK",
        subId: "INVALID TAG!!",
      }),
    ).rejects.toMatchObject({ code: "INVALID_SUB_ID", status: 400 });

    const linkA = await createShareLink(creator, {
      surface: "CAMPAIGN",
      targetId: activeCampaignId,
      socialChannel: "TIKTOK",
      subId: "tiktok-ep4",
    });
    const linkB = await createShareLink(creator, {
      surface: "CAMPAIGN",
      targetId: activeCampaignId,
      socialChannel: "TIKTOK",
      subId: "story-lundi",
    });
    expect(linkA.subId).toBe("tiktok-ep4");
    expect(linkB.subId).toBe("story-lundi");
    expect(linkA.slug).not.toBe(linkB.slug);

    // Trigger 2 visits on linkA
    await startAttribution(linkA.slug, undefined, null);
    await startAttribution(linkA.slug, undefined, null);

    const analytics = await getSubIdAnalytics(creator.id);
    const rowA = analytics.find((r) => r.subId === "tiktok-ep4");
    const rowB = analytics.find((r) => r.subId === "story-lundi");
    expect(rowA).toBeTruthy();
    expect(rowA!.clicks).toBeGreaterThanOrEqual(2);
    expect(rowB).toBeTruthy();
    expect(rowB!.clicks).toBe(0);
  });

  it("exposes Smart Match reasons, promotable events in hub, and ETag 304 on event creator QR share cards", async () => {
    const listed = await listCampaigns(creator, { forCreator: true });
    const matchCamp = listed.campaigns.find((c) => c.id === activeCampaignId);
    expect(matchCamp).toBeTruthy();
    expect(matchCamp!.relevanceScore).toBeGreaterThanOrEqual(90);
    expect(matchCamp!.matchReasons).toEqual(
      expect.arrayContaining([
        "MATCH_CATEGORY",
        "MATCH_COUNTRY",
        "MATCH_CITY",
        "MATCH_PLATFORM",
        "MATCH_VERIFIED_AUDIENCE",
        "MATCH_BUDGET_HEALTHY",
      ]),
    );

    const hub = await getPromoteHub(creator);
    expect(hub.events.some((e) => e.slug === publicEventSlug)).toBe(true);
    expect(hub.subIdAnalytics.length).toBeGreaterThanOrEqual(2);

    const card1 = await renderShareCard("event", publicEventSlug, "fr", {
      format: "story",
      creatorHandle: creator.handle,
    });
    expect(card1.status).toBe(200);
    expect(card1.headers.get("content-type")).toBe("image/png");
    const etag = card1.headers.get("etag");
    expect(etag).toMatch(/^W\/"sc-[a-f0-9]{24}"$/);

    const card304 = await renderShareCard("event", publicEventSlug, "fr", {
      format: "story",
      creatorHandle: creator.handle,
      ifNoneMatch: etag,
    });
    expect(card304.status).toBe(304);
  });

  it("reports balanced zero-sum ledger health in AdminOpsHealth and enforces fresh MFA on MailOutbox retry", async () => {
    // Non-admin blocked
    await expect(getAdminOpsHealth(creator)).rejects.toMatchObject({ status: 403 });

    // Create a DEAD_LETTER outbox entry
    const failedMailId = randomUUID();
    await db.mailOutbox.create({
      data: {
        id: failedMailId,
        userId: creator.id,
        purpose: "AUDIENCE_BROADCAST",
        payloadCiphertext: sealSecret(
          JSON.stringify({ secret: "must-never-leak" }),
          `mail:${failedMailId}`,
        ),
        status: "DEAD_LETTER",
        attempts: 3,
        lastErrorCode: "EMAIL_DELIVERY_FAILED",
      },
    });

    const health = await getAdminOpsHealth(admin);
    expect(health.ledger.balanced).toBe(true);
    expect(health.ledger.netSumMinor).toBe("0");
    expect(health.ledger.unbalancedJournalCount).toBe(0);
    expect(health.migrationsApplied).toBeGreaterThanOrEqual(15);
    expect(health.mailOutbox.counts.failed).toBeGreaterThanOrEqual(1);
    const failedEntry = health.mailOutbox.recentFailed.find((m) => m.id === failedMailId);
    expect(failedEntry).toBeTruthy();
    expect(JSON.stringify(health)).not.toContain("payloadCiphertext");
    expect(JSON.stringify(health)).not.toContain("must-never-leak");

    // Stale MFA session rejected
    await expect(retryFailedMailOutbox(admin, adminStaleToken, failedMailId)).rejects.toMatchObject(
      { code: "FRESH_AUTH_REQUIRED", status: 403 },
    );

    // Fresh MFA session succeeds & writes AuditLog
    const retried = await retryFailedMailOutbox(admin, adminFreshToken, failedMailId);
    expect(retried.retried).toBe(true);
    expect(retried.mail.status).toBe("PENDING");
    const audit = await db.auditLog.findFirst({
      where: { action: "ADMIN_MAIL_OUTBOX_RETRIED", targetId: failedMailId },
    });
    expect(audit).toBeTruthy();

    // Verify GDPR Art. 17 anonymization cleans up creator broadcasts
    const throwaway = await makeUser("gdpr", ["USER", "CREATOR"]);
    await db.audienceBroadcast.create({
      data: {
        creatorId: throwaway.id,
        subject: "GDPR Test",
        message: "Should be removed on anonymization",
        targetUrl: "https://ruvora.app/go/test",
      },
    });
    await anonymizeUserAccount(throwaway, undefined, {
      password: TEST_PASS,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(await db.audienceBroadcast.count({ where: { creatorId: throwaway.id } })).toBe(0);
  });
});
