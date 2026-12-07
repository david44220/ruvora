import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { activeRules } from "@/server/rules";
import { createCampaign, fundCampaign, reviewCampaign, submitCampaign } from "@/server/campaigns";
import { depositAdvertiserBalance } from "@/server/providers/payments";
import { upsertCreatorCollection } from "@/server/collections";
import { submitBrandInquiry, updateBrandInquiryStatus } from "@/server/brand-inquiries";
import { generateInquiryProposalPdf } from "@/server/pdf";
import { getAdminOpsHealth } from "@/server/ops-health";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  checkPublicHandleAvailability,
  createSavedOpportunityFilter,
  deleteSavedOpportunityFilter,
  exportActivityCsv,
  exportAdminAuditCsv,
  exportEventLeaderboardCsv,
  exportReferralsCsv,
  getAdvertiserCohortsAnalytics,
  getPublicPacksDirectory,
  getPublicTrustMetrics,
  listSavedOpportunityFilters,
} from "@/server/pass15";

const runTag = `p15_${Date.now().toString(36)}`;

describe("Pass 15 integration: Economy Trust Center, Packs Directory, Saved Filters, Proposal PDF, Cohorts, CSV Exports, Queue Observability & GDPR", () => {
  let creator!: User;
  let otherCreator!: User;
  let advertiser!: User;
  let admin!: User;
  let approvedCampaignId = "";
  let eventSlug = "";

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require an isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    const pw = await hashPassword("Pass15-Test-Secret!2026");

    creator = await db.user.create({
      data: {
        email: `creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Sora Studio",
        handle: `sora_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
        city: "Lyon",
        category: "Design & Tech",
        followers: 4200,
        socialLinks: [
          { platform: "Instagram", url: "https://instagram.com/sora_studio", followers: 4200 },
        ],
        directoryOptIn: true,
        brandInquiriesEnabled: true,
        audienceStatus: "VERIFIED",
        audienceVerifiedAt: new Date(),
        audienceVerifiedPlatform: "Instagram",
        serviceOffers: [
          {
            id: "fmt_1",
            title: "1 Reel + 2 Stories",
            platform: "Instagram",
            turnaroundDays: 4,
            indicativePriceLabel: "550 €",
            description: "Creative review",
          },
        ],
      },
    });

    otherCreator = await db.user.create({
      data: {
        email: `other_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Other Creator",
        handle: `other_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
    });

    advertiser = await db.user.create({
      data: {
        email: `adv_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Atelier Lumiere",
        handle: `atelier_${runTag}`,
        roles: ["USER", "ADVERTISER"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
      },
    });

    admin = await db.user.create({
      data: {
        email: `admin_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Pass15 Admin",
        handle: `admin_${runTag}`,
        roles: ["USER", "ADMIN"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        mfaEnabledAt: new Date(),
      },
    });

    await depositAdvertiserBalance(advertiser, {
      amountMinor: "50000",
      idempotencyKey: `p15-dep-${runTag}`,
    });

    const c = await createCampaign(advertiser, {
      name: `P15 Editorial Pack Campaign ${runTag}`,
      description: "Campaign validating Pass 15 packs, cohorts, and saved opportunity filters.",
      objective: "CLICK",
      deliveryMode: "OPEN",
      creatorCategories: ["Design & Tech"],
      destinationUrl: "https://example.com/p15",
      budgetMinor: "20000",
      dailyBudgetMinor: "10000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      allowedCountries: ["FR"],
      allowedPlatforms: ["Instagram"],
    });
    approvedCampaignId = c.campaign.id;

    await fundCampaign(advertiser, approvedCampaignId, {
      amountMinor: "20000",
      source: "DEVELOPMENT",
      idempotencyKey: `p15-fund-${runTag}`,
    });
    await submitCampaign(advertiser, approvedCampaignId);
    await reviewCampaign(admin, approvedCampaignId, {
      decision: "APPROVE",
      reason: "Approved for Pass 15 integration testing.",
    });

    eventSlug = `p15-event-${runTag}`;
    const ev = await db.event.create({
      data: {
        slug: eventSlug,
        title: `P15 Community Event ${runTag}`,
        description: "Test event for leaderboard CSV export.",
        artwork: "/assets/events/ruvora-event.webp",
        sponsor: advertiser.displayName,
        ownerId: advertiser.id,
        sponsorId: advertiser.id,
        startAt: new Date(Date.now() - 86_400_000),
        endAt: new Date(Date.now() + 7 * 86_400_000),
        rules: { en: "Rules", fr: "Regles" },
        state: "ACTIVE",
        visibility: "PUBLIC",
      },
    });
    await db.eventMembership.create({
      data: { eventId: ev.id, userId: creator.id },
    });
  }, 45_000);

  afterAll(async () => {
    await db.$disconnect();
  });

  it("exposes live zero-PII Trust Center metrics and verified zero-sum ledger balance", async () => {
    const metrics = await getPublicTrustMetrics();
    expect(metrics.ledgerBalanced).toBe(true);
    expect(metrics.publicCreatorsCount).toBeGreaterThanOrEqual(1);
    expect(metrics.reviewedCampaignsCount).toBeGreaterThanOrEqual(1);
  });

  it("publishes creator packs in the public SEO Packs Directory and checks handle availability", async () => {
    const packSlug = `kit-${runTag.replace(/_/g, "-")}`;
    await upsertCreatorCollection(creator, {
      slug: packSlug,
      title: `Design Picks ${runTag}`,
      description: "Curated design deals",
      published: true,
      items: [{ campaignId: approvedCampaignId, creatorNote: "Top design offer" }],
    });

    const dir = await getPublicPacksDirectory({ q: runTag, verified: "1" });
    expect(dir.packs.some((p) => p.slug === packSlug)).toBe(true);
    expect(dir.packs.find((p) => p.slug === packSlug)?.offersCount).toBe(1);

    const taken = await checkPublicHandleAvailability(creator.handle!, `ip-${runTag}`);
    expect(taken.available).toBe(false);
    expect(taken.reason).toBe("TAKEN");

    const selfCheck = await checkPublicHandleAvailability(
      creator.handle!,
      `ip-${runTag}`,
      creator.id,
    );
    expect(selfCheck.available).toBe(true);

    const fresh = await checkPublicHandleAvailability(`free_handle_${runTag}`, `ip-${runTag}`);
    expect(fresh.valid).toBe(true);
    expect(fresh.available).toBe(true);

    const reserved = await checkPublicHandleAvailability("economy", `ip-${runTag}`);
    expect(reserved.valid).toBe(false);
    expect(reserved.reason).toBe("RESERVED");
  });

  it("supports Saved Opportunity Filters CRUD, max-5 limit, automatic match notification on campaign approval, and 0 EUR / 0 RU mutation", async () => {
    const ruBefore = await db.rewardUnit.count({ where: { userId: creator.id } });
    const created = await createSavedOpportunityFilter(creator, {
      name: "Tech Clicks Watchlist",
      query: "WatchlistTrigger",
      objective: "CLICK",
      deliveryMode: "OPEN",
      category: "",
      notifyInApp: true,
    });
    expect(created.filter.name).toBe("Tech Clicks Watchlist");

    const listed = await listSavedOpportunityFilters(creator);
    expect(listed.filters.some((f) => f.id === created.filter.id)).toBe(true);

    // Trigger campaign approval matching the saved filter -> verify in-app notification created
    const c2 = await createCampaign(advertiser, {
      name: `WatchlistTrigger Campaign ${runTag}`,
      description: "Triggers saved opportunity filter notification",
      objective: "CLICK",
      deliveryMode: "OPEN",
      destinationUrl: "https://example.com/trigger",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    });
    await fundCampaign(advertiser, c2.campaign.id, {
      amountMinor: "10000",
      source: "DEVELOPMENT",
      idempotencyKey: `p15-fund2-${runTag}`,
    });
    await submitCampaign(advertiser, c2.campaign.id);
    await reviewCampaign(admin, c2.campaign.id, {
      decision: "APPROVE",
      reason: "Approved to trigger Pass 15 saved filter match alert.",
    });

    const notif = await db.notification.findFirst({
      where: { userId: creator.id, kind: "CAMPAIGN_MATCH" },
      orderBy: { createdAt: "desc" },
    });
    expect(notif).not.toBeNull();

    // Enforce max-5 limit
    const extraIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      const f = await createSavedOpportunityFilter(creator, { name: `Extra ${i}` });
      extraIds.push(f.filter.id);
    }
    await expect(
      createSavedOpportunityFilter(creator, { name: "Overflow 6th" }),
    ).rejects.toMatchObject({ code: "FILTER_LIMIT_REACHED" });

    for (const id of extraIds) {
      await deleteSavedOpportunityFilter(creator, id);
    }

    const ruAfter = await db.rewardUnit.count({ where: { userId: creator.id } });
    expect(ruAfter).toBe(ruBefore);
  });

  it("generates indicative binary %PDF-1.4 Proposal PDF from Creator CRM V3 and enforces creator ownership", async () => {
    const inquiry = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Maison Sol",
        contactEmail: "team@maisonsol.example",
        network: "Instagram",
        budgetRange: "500_2000",
        message: "Interested in your Reel + Stories package for Q1.",
      },
      `ip-inq-${runTag}`,
    );
    await updateBrandInquiryStatus(creator, inquiry.id, {
      status: "NEGOTIATING",
      agreedEstimateLabel: "650 € — 1 Reel + 2 Stories",
    });

    const pdf = await generateInquiryProposalPdf(creator, inquiry.id, "fr");
    expect(pdf.filename).toContain("ruvora-proposal-");
    expect(pdf.buffer.subarray(0, 8).toString("utf8")).toBe("%PDF-1.4");
    expect(pdf.buffer.toString("utf8")).toContain("Maison Sol");
    expect(pdf.buffer.toString("utf8")).toContain("0 EUR / 0 RU");

    await expect(generateInquiryProposalPdf(otherCreator, inquiry.id, "fr")).rejects.toMatchObject({
      code: "INQUIRY_NOT_FOUND",
      status: 404,
    });
  });

  it("computes Advertiser Weekly Cohorts & Top Creators and serves formula-safe CSV exports & Admin Queue Observability", async () => {
    const cohorts = await getAdvertiserCohortsAnalytics(advertiser);
    expect(cohorts.workspaceOwnerId).toBe(advertiser.id);
    expect(Array.isArray(cohorts.weeklyCohorts)).toBe(true);
    expect(Array.isArray(cohorts.topCreators)).toBe(true);

    const lbCsv = await exportEventLeaderboardCsv(advertiser, eventSlug);
    expect(lbCsv.csv).toContain("rank,handle,display_name,event_points");
    expect(lbCsv.csv).toContain(creator.handle!);

    await expect(exportEventLeaderboardCsv(otherCreator, eventSlug)).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    const refCsv = await exportReferralsCsv(creator, "30d");
    expect(refCsv.csv).toContain("referral_id,invitee_handle,invitee_name");

    const actCsv = await exportActivityCsv(creator, "30d", "VALIDATED");
    expect(actCsv.csv).toContain("activity_id,campaign,type,state");

    const auditCsv = await exportAdminAuditCsv(admin, { action: "CAMPAIGN_REVIEWED" });
    expect(auditCsv.csv).toContain("audit_id,created_at,action,actor_handle");
    expect(auditCsv.csv).toContain("CAMPAIGN_REVIEWED");

    await expect(exportAdminAuditCsv(creator, {})).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    const ops = await getAdminOpsHealth(admin);
    expect(ops.mailOutbox).toHaveProperty("oldestPendingAt");
    expect(ops.webhooks).toHaveProperty("oldestPendingAt");
  });

  it("covers SavedOpportunityFilter in GDPR Art. 20 export and Art. 17 anonymization", async () => {
    const gdpr = (await exportUserGdprData(creator)) as {
      savedOpportunityFilters?: Array<{ name: string }>;
    };
    expect(gdpr.savedOpportunityFilters?.some((f) => f.name === "Tech Clicks Watchlist")).toBe(
      true,
    );

    await anonymizeUserAccount(creator, undefined, {
      password: "Pass15-Test-Secret!2026",
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });

    const remaining = await db.savedOpportunityFilter.count({ where: { userId: creator.id } });
    expect(remaining).toBe(0);
  });
});
