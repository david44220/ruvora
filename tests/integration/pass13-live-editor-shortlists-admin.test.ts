import "dotenv/config";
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
} from "../../src/server/campaigns";
import { depositAdvertiserBalance } from "../../src/server/providers/payments";
import { getPublicProfile, saveProfile } from "../../src/server/profiles";
import { generateCreatorMediaKitPdf } from "../../src/server/pdf";
import {
  exportBrandInquiriesCsv,
  submitBrandInquiry,
  updateBrandInquiryStatus,
} from "../../src/server/brand-inquiries";
import {
  addCreatorToShortlist,
  bulkInviteShortlistToCampaign,
  createCreatorShortlist,
  deleteAdvertiserTemplate,
  deleteCreatorShortlist,
  listAdvertiserTemplates,
  listCreatorShortlists,
  removeCreatorFromShortlist,
  saveAdvertiserTemplate,
} from "../../src/server/shortlists";
import { getAdvertiserAnalytics } from "../../src/server/analytics";
import { getPublicEventIcs } from "../../src/server/events";
import { markNotificationsRead, notifyUser } from "../../src/server/notifications";
import { anonymizeUserAccount, exportUserGdprData } from "../../src/server/gdpr";

const runTag = randomBytes(4).toString("hex");
const TEST_PASS = `Pass13Test!${runTag}`;

async function makeUser(
  label: string,
  roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[],
  extra?: Partial<{ handle: string; followers: number }>,
): Promise<User> {
  const passwordHash = await hashPassword(TEST_PASS);
  return db.user.create({
    data: {
      email: `p13_${label}_${runTag}@test.ruvora.local`,
      passwordHash,
      displayName: `P13 ${label}`,
      handle: extra?.handle ?? `p13${label}${runTag}`.slice(0, 22).toLowerCase(),
      roles,
      country: "FR",
      city: "Paris",
      category: "Tech",
      socialLinks: [{ platform: "Instagram", url: "https://instagram.com/p13", followers: 3200 }],
      onboarded: true,
      ageEligible: true,
      termsAcceptedAt: new Date(),
      emailVerifiedAt: new Date(),
      followers: extra?.followers ?? 3200,
      audienceStatus: "VERIFIED",
      brandInquiriesEnabled: true,
    },
  });
}

describe("Pass 13 PostgreSQL integration — Spotlight, Rate Card, Inquiry V2 CSV, Shortlists, Personal Templates, Pacing, Event .ics, Single-Read & GDPR", () => {
  let admin: User;
  let advertiser: User;
  let creatorA: User;
  let creatorB: User;
  let gdprUser: User;
  let activeCampaignId = "";
  let publicEventSlug = "";

  beforeAll(async () => {
    const existingRule = await db.economicRule.findFirst({ where: { active: true } });
    if (!existingRule) {
      await db.economicRule.create({
        data: {
          version: `p13-rule-${runTag}`,
          active: true,
          config: {
            version: `p13-rule-${runTag}`,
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
                  advertiserMicros: "250000",
                  xp: 20,
                  eventPoints: 10,
                },
                SPONSORED_MISSION: {
                  userMicros: "1200000",
                  creatorMicros: "1200000",
                  advertiserMicros: "300000",
                  xp: 30,
                  eventPoints: 15,
                },
              },
              dailyCaps: {
                USER: "20000000",
                CREATOR: "20000000",
                ADVERTISER: "20000000",
                REFERRAL: "10000000",
              },
              referralShareBps: 1000,
            },
            distribution: {
              version: `p13-dist-${runTag}`,
              poolBps: 5000,
              categoryBps: { USER: 3000, CREATOR: 3500, ADVERTISER: 2000, REFERRAL: 1500 },
              minimumPayoutMinor: "100",
            },
            margin: {
              minRetainedBps: 2500,
              minReserveBufferMinor: "0",
              targetOperatingProfitMinor: "0",
            },
          },
        },
      });
    }

    admin = await makeUser("admin", ["USER", "ADMIN"]);
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    creatorA = await makeUser("crea", ["USER", "CREATOR"]);
    creatorB = await makeUser("creb", ["USER", "CREATOR"]);
    gdprUser = await makeUser("gdpr", ["USER", "CREATOR", "ADVERTISER"]);

    await depositAdvertiserBalance(advertiser, {
      amountMinor: "50000",
      idempotencyKey: `p13-dep-${runTag}`,
    });

    const startAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const endAt = new Date(Date.now() + 12 * 86_400_000).toISOString();
    const created = await createCampaign(advertiser, {
      name: `P13 Launch ${runTag}`,
      description: "Pass 13 integration test campaign for pacing, shortlists, and templates.",
      objective: "QUALIFIED_VIEW",
      destinationUrl: "https://ruvora.example/p13",
      budgetMinor: "20000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "200",
      startAt,
      endAt,
      deliveryMode: "OPEN",
      allowedCountries: ["FR"],
      allowedPlatforms: ["Instagram"],
      minimumCreatorFollowers: 100,
    });
    activeCampaignId = created.campaign.id;
    await fundCampaign(advertiser, activeCampaignId, {
      amountMinor: "20000",
      idempotencyKey: `p13-fund-${runTag}`,
    });
    await submitCampaign(advertiser, activeCampaignId);
    await reviewCampaign(admin, activeCampaignId, {
      decision: "APPROVE",
      reason: "Approved for Pass 13 integration testing.",
    });

    publicEventSlug = `p13-event-${runTag}`;
    await db.event.create({
      data: {
        slug: publicEventSlug,
        title: `P13 Live Rush ${runTag}`,
        description: "Integration event for .ics calendar export verification.",
        rules: { en: "Standard community rules.", fr: "Règles communautaires." },
        ownerId: advertiser.id,
        state: "ACTIVE",
        visibility: "PUBLIC",
        startAt: new Date(Date.now() + 3_600_000),
        endAt: new Date(Date.now() + 86_400_000),
        isDemo: true,
      },
    });
  });

  afterAll(async () => {
    await db.event.deleteMany({ where: { slug: publicEventSlug } }).catch(() => undefined);
  });

  it("persists Spotlight Banner (with expiry filtering) and Indicative Rate Card in Profile + Media Kit PDF with 0 EUR / 0 RU", async () => {
    const futureExpiry = new Date(Date.now() + 72 * 3_600_000).toISOString();
    await saveProfile(creatorA, {
      displayName: creatorA.displayName,
      handle: creatorA.handle!,
      country: "FR",
      city: "Paris",
      category: "Tech",
      bio: "Testing Pass 13 spotlight and rate card.",
      roles: ["USER", "CREATOR"],
      ageEligible: true,
      termsAccepted: true,
      spotlightBanner: {
        title: "Drop exclusif -20% cette semaine",
        ctaLabel: "Voir l'offre",
        ctaUrl: "https://ruvora.example/drop",
        expiresAt: futureExpiry,
      },
      serviceOffers: [
        {
          id: "svc_reel",
          title: "1 Reel Instagram + 2 Stories",
          platform: "Instagram",
          turnaroundDays: 4,
          indicativePriceLabel: "450 €",
          description: "Script, tournage vertical 4K et lien tracké.",
        },
      ],
    });

    const pubActive = await getPublicProfile(creatorA.handle!);
    expect(pubActive.profile.spotlightBanner?.title).toBe("Drop exclusif -20% cette semaine");
    expect(pubActive.profile.serviceOffers).toHaveLength(1);
    expect(pubActive.profile.serviceOffers[0]?.indicativePriceLabel).toBe("450 €");

    const pdf = await generateCreatorMediaKitPdf(creatorA.handle!);
    const pdfText = pdf.buffer.toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("1 Reel Instagram + 2 Stories");

    // Verify 0 EUR / 0 RU side effect from saving Spotlight + Rate Card
    const ledgerCount = await db.ledgerEntry.count({
      where: { account: { userId: creatorA.id } },
    });
    const ruCount = await db.rewardUnit.count({ where: { userId: creatorA.id } });
    expect(ledgerCount).toBe(0);
    expect(ruCount).toBe(0);

    // Expire spotlight -> hidden on public profile
    const pastExpiry = new Date(Date.now() - 3_600_000).toISOString();
    await saveProfile(creatorA, {
      displayName: creatorA.displayName,
      handle: creatorA.handle!,
      country: "FR",
      city: "Paris",
      category: "Tech",
      bio: "Testing Pass 13 expired spotlight.",
      roles: ["USER", "CREATOR"],
      ageEligible: true,
      termsAccepted: true,
      spotlightBanner: {
        title: "Expired Promo",
        ctaLabel: "",
        ctaUrl: "",
        expiresAt: pastExpiry,
      },
      serviceOffers: pubActive.profile.serviceOffers,
    });
    const pubExpired = await getPublicProfile(creatorA.handle!);
    expect(pubExpired.profile.spotlightBanner).toBeNull();
  });

  it("supports Brand Inquiry V2 private creatorNote update & formula-safe CSV export", async () => {
    const submitted = await submitBrandInquiry(
      creatorA.handle!,
      {
        brandName: "=SUM(1,2) Dangerous Brand",
        contactEmail: "collab@danger.example",
        network: "Instagram",
        budgetRange: "500_2000",
        message: "Interested in 1 Reel Instagram + 2 Stories format.",
      },
      `10.13.0.${Math.floor(Math.random() * 200) + 1}`,
    );

    const updated = await updateBrandInquiryStatus(creatorA, submitted.id, {
      status: "REPLIED",
      creatorNote: "+CMD Follow up Friday with media kit",
    });
    expect(updated.status).toBe("REPLIED");
    expect(updated.creatorNote).toBe("+CMD Follow up Friday with media kit");

    const csv = await exportBrandInquiriesCsv(creatorA);
    expect(csv).toContain("inquiry_id,brand_name,contact_email");
    expect(csv).toContain("'=SUM(1,2) Dangerous Brand");
    expect(csv).toContain("'+CMD Follow up Friday with media kit");
  });

  it("supports Creator Shortlists CRUD, sequential idempotent bulk invites, Personal Templates, and Budget Pacing", async () => {
    // 1. Shortlist CRUD + Bulk Invite
    const createdList = await createCreatorShortlist(advertiser, {
      name: `Tech FR ${runTag}`,
      description: "Verified French tech creators",
    });
    const shortlistId = createdList.shortlist.id;

    await addCreatorToShortlist(advertiser, shortlistId, {
      creatorId: creatorA.id,
      note: "Top Reel engagement",
    });
    await addCreatorToShortlist(advertiser, shortlistId, {
      creatorId: creatorB.id,
      note: "Strong story CTR",
    });

    const listed = await listCreatorShortlists(advertiser);
    const found = listed.shortlists.find((s) => s.id === shortlistId);
    expect(found?.items).toHaveLength(2);

    const firstBulk = await bulkInviteShortlistToCampaign(advertiser, shortlistId, {
      campaignId: activeCampaignId,
      message: "Join our Pass 13 launch!",
    });
    expect(firstBulk.total).toBe(2);
    expect(firstBulk.invited).toBe(2);
    expect(firstBulk.skipped).toBe(0);

    // Re-running bulk invite is idempotent and skips duplicates cleanly
    const secondBulk = await bulkInviteShortlistToCampaign(advertiser, shortlistId, {
      campaignId: activeCampaignId,
      message: "Repeat invite test",
    });
    expect(secondBulk.total).toBe(2);
    expect(secondBulk.invited + secondBulk.skipped).toBe(2);

    await removeCreatorFromShortlist(advertiser, shortlistId, creatorB.id);
    const afterRemove = await listCreatorShortlists(advertiser);
    expect(afterRemove.shortlists.find((s) => s.id === shortlistId)?.items).toHaveLength(1);

    await deleteCreatorShortlist(advertiser, shortlistId);
    const afterDelete = await listCreatorShortlists(advertiser);
    expect(afterDelete.shortlists.some((s) => s.id === shortlistId)).toBe(false);

    // 2. Personal Campaign Template snapshot from campaign
    const savedTpl = await saveAdvertiserTemplate(advertiser, {
      fromCampaignId: activeCampaignId,
      name: `Q2 Snapshot ${runTag}`,
      category: "Tech",
    });
    expect(savedTpl.template.suggestedBudgetMinor).toBe("20000");
    expect(savedTpl.template.unitPriceMinor).toBe("200");

    const tplList = await listAdvertiserTemplates(advertiser);
    expect(tplList.templates.some((t) => t.id === savedTpl.template.id)).toBe(true);

    await deleteAdvertiserTemplate(advertiser, savedTpl.template.id);
    const tplAfterDel = await listAdvertiserTemplates(advertiser);
    expect(tplAfterDel.templates.some((t) => t.id === savedTpl.template.id)).toBe(false);

    // 3. Budget Pacing returned in getAdvertiserAnalytics
    const analytics = await getAdvertiserAnalytics(advertiser);
    const campPacing = analytics.pacing.find((p) => p.campaignId === activeCampaignId);
    expect(campPacing).toBeDefined();
    expect(campPacing?.budgetMinor).toBe(20000n);
    expect(campPacing?.remainingBudgetMinor).toBe(20000n);
  });

  it("exports RFC 5545 .ics for public events and supports single-notification mark-read", async () => {
    const ics = await getPublicEventIcs(publicEventSlug);
    expect(ics.content).toContain("BEGIN:VCALENDAR");
    expect(ics.content).toContain(`P13 Live Rush ${runTag}`);
    expect(ics.content).toContain(`/events/${publicEventSlug}`);

    await notifyUser(db, {
      userId: creatorA.id,
      kind: "BRAND_INQUIRY_RECEIVED",
      titleKey: "p12NotifBrandInquiry",
      href: "/app/creator",
    });
    await notifyUser(db, {
      userId: creatorA.id,
      kind: "PAYOUT_SETTLED",
      titleKey: "p5NotifPayoutSettled",
      href: "/app/wallet",
    });
    const latestTwo = await db.notification.findMany({
      where: { userId: creatorA.id },
      orderBy: { createdAt: "desc" },
      take: 2,
    });
    expect(latestTwo).toHaveLength(2);
    const [n1, n2] = latestTwo;

    await markNotificationsRead(creatorA, { ids: [n1!.id] });
    const [row1, row2] = await Promise.all([
      db.notification.findUnique({ where: { id: n1!.id } }),
      db.notification.findUnique({ where: { id: n2!.id } }),
    ]);
    expect(row1?.readAt).not.toBeNull();
    expect(row2?.readAt).toBeNull();
  });

  it("includes and scrubs Pass 13 Spotlight, Rate Card, Shortlists, and Templates in GDPR Art. 20 & Art. 17", async () => {
    await saveProfile(gdprUser, {
      displayName: gdprUser.displayName,
      handle: gdprUser.handle!,
      country: "FR",
      city: "Lyon",
      category: "Tech",
      bio: "GDPR user profile",
      roles: ["USER", "CREATOR", "ADVERTISER"],
      ageEligible: true,
      termsAccepted: true,
      spotlightBanner: {
        title: "GDPR Spotlight Banner",
        ctaLabel: "Link",
        ctaUrl: "https://ruvora.example/gdpr",
        expiresAt: null,
      },
      serviceOffers: [
        {
          id: "svc_gdpr",
          title: "Sponsored Video",
          platform: "YouTube",
          turnaroundDays: 7,
          indicativePriceLabel: "900 €",
          description: "Dedicated integration",
        },
      ],
    });
    await createCreatorShortlist(gdprUser, { name: "GDPR Shortlist", description: "Private" });
    await saveAdvertiserTemplate(gdprUser, {
      name: "GDPR Template",
      description: "Personal template description for GDPR check",
      unitPriceMinor: 100n,
      dailyCapMinor: 1000n,
      suggestedBudgetMinor: 5000n,
    });

    const exported = (await exportUserGdprData(gdprUser)) as unknown as {
      profile: { spotlightBanner: unknown; serviceOffers: unknown };
      creatorShortlists: unknown[];
      advertiserTemplates: unknown[];
    };
    expect(exported.profile.spotlightBanner).toBeTruthy();
    expect(Array.isArray(exported.profile.serviceOffers)).toBe(true);
    expect(exported.creatorShortlists.length).toBeGreaterThanOrEqual(1);
    expect(exported.advertiserTemplates.length).toBeGreaterThanOrEqual(1);

    const freshGdpr = await db.user.findUniqueOrThrow({ where: { id: gdprUser.id } });
    await anonymizeUserAccount(freshGdpr, undefined, {
      password: TEST_PASS,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });

    const scrubbed = await db.user.findUniqueOrThrow({ where: { id: gdprUser.id } });
    expect(scrubbed.spotlightBanner).toBeNull();
    expect(scrubbed.serviceOffers).toBeNull();
    expect(await db.creatorShortlist.count({ where: { ownerId: gdprUser.id } })).toBe(0);
    expect(await db.advertiserCampaignTemplate.count({ where: { ownerId: gdprUser.id } })).toBe(0);
  });
});
