import "dotenv/config";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "../../src/server/db";
import { hashPassword } from "../../src/server/security/password";
import { tokenDigest } from "../../src/server/auth";
import {
  createCampaign,
  fundCampaign,
  reviewCampaign,
  submitCampaign,
} from "../../src/server/campaigns";
import { depositAdvertiserBalance } from "../../src/server/providers/payments";
import { estimatePublicReachBudget, getPublicCreatorsDirectory } from "../../src/server/explore";
import {
  createCampaignShareReport,
  getPublicCampaignShareReport,
  listCampaignShareReports,
  revokeCampaignShareReport,
} from "../../src/server/campaign-reports";
import {
  exportBrandInquiriesCsv,
  listCreatorBrandInquiries,
  schedulePostPlanFromInquiry,
  submitBrandInquiry,
  updateBrandInquiryStatus,
} from "../../src/server/brand-inquiries";
import {
  addCreatorToShortlist,
  createCreatorShortlist,
  duplicateAdvertiserTemplate,
  exportCreatorShortlistCsv,
  saveAdvertiserTemplate,
  updateCreatorShortlist,
} from "../../src/server/shortlists";
import { listPersonalSecurityActivity, revokeOtherSessions } from "../../src/server/security/mfa";
import { anonymizeUserAccount, exportUserGdprData } from "../../src/server/gdpr";

const runTag = randomBytes(4).toString("hex");
const TEST_PASS = `Pass14Test!${runTag}`;

async function makeUser(
  label: string,
  roles: ("USER" | "CREATOR" | "ADVERTISER" | "ADMIN")[],
  extra?: Partial<{
    handle: string;
    followers: number;
    directoryOptIn: boolean;
    audienceStatus: string;
    brandInquiriesEnabled: boolean;
    serviceOffers: unknown;
  }>,
): Promise<User> {
  const passwordHash = await hashPassword(TEST_PASS);
  return db.user.create({
    data: {
      email: `p14_${label}_${runTag}@test.ruvora.local`,
      passwordHash,
      displayName: `P14 ${label}`,
      handle: extra?.handle ?? `p14${label}${runTag}`.slice(0, 22).toLowerCase(),
      roles,
      country: "FR",
      city: "Paris",
      category: "Design",
      socialLinks: [{ platform: "Instagram", url: "https://instagram.com/p14", followers: 4800 }],
      onboarded: true,
      ageEligible: true,
      termsAcceptedAt: new Date(),
      emailVerifiedAt: new Date(),
      followers: extra?.followers ?? 4800,
      audienceStatus: extra?.audienceStatus ?? "VERIFIED",
      directoryOptIn: extra?.directoryOptIn ?? true,
      brandInquiriesEnabled: extra?.brandInquiriesEnabled ?? true,
      ...(extra?.serviceOffers !== undefined
        ? { serviceOffers: extra.serviceOffers as never }
        : {}),
    },
  });
}

describe("Pass 14 integration: Creators Directory, Reach Estimator, Client Reports, CRM V3, Shortlists/Templates Pro, Security V2 & GDPR", () => {
  let creator!: User;
  let hiddenCreator!: User;
  let advertiser!: User;
  let admin!: User;
  let campaignId!: string;

  beforeAll(async () => {
    creator = await makeUser("creator", ["USER", "CREATOR"], {
      serviceOffers: [
        {
          id: "svc_p14",
          title: "1 Reel + Story Pack",
          platform: "Instagram",
          turnaroundDays: 4,
          indicativePriceLabel: "550 €",
          description: "Vertical 30s review",
        },
      ],
    });
    hiddenCreator = await makeUser("hidden", ["USER", "CREATOR"], {
      directoryOptIn: false,
      audienceStatus: "SELF_DECLARED",
      brandInquiriesEnabled: false,
    });
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    admin = await makeUser("admin", ["USER", "ADMIN"]);

    await depositAdvertiserBalance(advertiser, {
      amountMinor: "50000",
      idempotencyKey: `p14-dep-${runTag}`,
    });
    const created = await createCampaign(advertiser, {
      name: `P14 Client Report Campaign ${runTag}`,
      description: "Campaign validating Pass 14 revocable client share reports and templates.",
      objective: "CLICK",
      deliveryMode: "OPEN",
      destinationUrl: "https://example.com/p14",
      budgetMinor: "30000",
      dailyBudgetMinor: "10000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      allowedCountries: ["FR"],
      allowedPlatforms: ["Instagram"],
    });
    campaignId = created.campaign.id;
    await fundCampaign(advertiser, campaignId, {
      amountMinor: "30000",
      source: "DEVELOPMENT",
      idempotencyKey: `p14-fund-${runTag}`,
    });
    await submitCampaign(advertiser, campaignId);
    await reviewCampaign(admin, campaignId, {
      decision: "APPROVE",
      reason: "Approved for Pass 14 integration test.",
    });
  }, 45_000);

  afterAll(async () => {
    await db.$disconnect();
  });

  it("serves public Creators Directory with filters and hides non-opt-in creators", async () => {
    const res = await getPublicCreatorsDirectory({
      q: creator.handle!,
      verified: "1",
      openToBrands: "1",
      hasRateCard: "1",
      country: "FR",
      platform: "Instagram",
    });
    expect(res.creators.some((c) => c.handle === creator.handle)).toBe(true);
    expect(res.creators.some((c) => c.handle === hiddenCreator.handle)).toBe(false);
    const hit = res.creators.find((c) => c.handle === creator.handle)!;
    expect(hit.serviceOffersCount).toBe(1);
    expect(hit.brandInquiriesEnabled).toBe(true);
  });

  it("estimates live reach & budget against opt-in creator supply with 0 EUR / 0 RU mutation", async () => {
    const ledgerBefore = await db.ledgerTransaction.count();
    const ruBefore = await db.rewardUnit.count();

    const est = await estimatePublicReachBudget({
      country: "FR",
      category: "Design",
      platform: "Instagram",
      verifiedOnly: true,
      objective: "CLICK",
      budgetMinor: "40000",
      unitCostMinor: "80",
    });
    expect(est.matchingCreators).toBeGreaterThanOrEqual(1);
    expect(est.verifiedCreators).toBeGreaterThanOrEqual(1);
    expect(est.totalFollowersReach).toBeGreaterThanOrEqual(4800);
    expect(est.estimatedMaxActions).toBe(500);

    expect(await db.ledgerTransaction.count()).toBe(ledgerBefore);
    expect(await db.rewardUnit.count()).toBe(ruBefore);
  });

  it("creates, reads (zero-PII), increments views, and revokes Agency Client Campaign Share Reports", async () => {
    const created = await createCampaignShareReport(advertiser, {
      campaignId,
      label: `Q4 Client Update ${runTag}`,
      includeBudget: true,
      expiresInDays: 14,
    });
    expect(created.shareUrl).toBe(`/reports/${created.token}`);

    // Verify raw token is NOT stored in DB (only SHA-256 digest)
    const dbRow = await db.campaignShareReport.findUniqueOrThrow({
      where: { id: created.report.id },
    });
    expect(dbRow.tokenHash).not.toBe(created.token);
    expect(dbRow.tokenHash).toMatch(/^[a-f0-9]{64}$/);

    // Read public projection & verify zero PII / zero ledger account IDs
    const pub = await getPublicCampaignShareReport(created.token);
    expect(pub.label).toBe(`Q4 Client Update ${runTag}`);
    expect(pub.campaign.name).toContain(runTag);
    expect(pub.budget).not.toBeNull();
    expect(pub.budget?.budgetMinor).toBe("30000");
    const serialized = JSON.stringify(pub);
    expect(serialized).not.toContain(advertiser.email);
    expect(serialized).not.toContain(`campaign:${campaignId}`);

    // View count incremented
    const listed = await listCampaignShareReports(advertiser);
    const listedItem = listed.reports.find((r) => r.id === created.report.id)!;
    expect(listedItem.viewCount).toBe(1);
    expect(listedItem.status).toBe("ACTIVE");

    // Revoke immediately blocks access
    await revokeCampaignShareReport(advertiser, created.report.id);
    await expect(getPublicCampaignShareReport(created.token)).rejects.toThrow(
      /unavailable|revoked/i,
    );

    // Budget can be excluded on new report
    const noBudget = await createCampaignShareReport(advertiser, {
      campaignId,
      label: "No Budget Client View",
      includeBudget: false,
      expiresInDays: 0,
    });
    const pubNoBudget = await getPublicCampaignShareReport(noBudget.token);
    expect(pubNoBudget.budget).toBeNull();
  });

  it("supports Creator Partnerships CRM V3 stages, followUpAt, agreedEstimate, CSV & 1-click Post Planner scheduling (0 EUR / 0 RU)", async () => {
    const submitted = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: `=SUM(1,2) Maison ${runTag}`,
        contactEmail: `crm.${runTag}@brand.example`,
        network: "Instagram",
        budgetRange: "500_2000",
        message: "Looking for 1 Instagram Reel and 2 Stories showcasing our autumn launch.",
      },
      `198.51.100.${(parseInt(runTag.slice(0, 2), 16) % 200) + 1}`,
    );

    const followUpIso = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const updated = await updateBrandInquiryStatus(creator, submitted.id, {
      status: "NEGOTIATING",
      creatorNote: "Waiting on product sample delivery",
      agreedEstimateLabel: "850 € — 1 Reel + 2 Stories",
      followUpAt: followUpIso,
    });
    expect(updated.status).toBe("NEGOTIATING");
    expect(updated.agreedEstimateLabel).toBe("850 € — 1 Reel + 2 Stories");
    expect(updated.followUpAt).not.toBeNull();

    // 1-click schedule in Post Planner (idempotent on second call)
    const ledgerBefore = await db.ledgerTransaction.count();
    const ruBefore = await db.rewardUnit.count();
    const firstSched = await schedulePostPlanFromInquiry(creator, submitted.id);
    expect(firstSched.alreadyScheduled).toBe(false);
    expect(firstSched.postPlan.socialChannel).toBe("INSTAGRAM_STORY");

    const secondSched = await schedulePostPlanFromInquiry(creator, submitted.id);
    expect(secondSched.alreadyScheduled).toBe(true);
    expect(secondSched.linkedPostPlanId).toBe(firstSched.linkedPostPlanId);

    // Zero economic creation
    expect(await db.ledgerTransaction.count()).toBe(ledgerBefore);
    expect(await db.rewardUnit.count()).toBe(ruBefore);

    // Verify list + formula-safe CSV includes new columns
    const { inquiries } = await listCreatorBrandInquiries(creator);
    const found = inquiries.find((i) => i.id === submitted.id)!;
    expect(found.linkedPostPlanId).toBe(firstSched.linkedPostPlanId);
    const csv = await exportBrandInquiriesCsv(creator);
    expect(csv).toContain("agreed_estimate,follow_up_at");
    expect(csv).toContain("850 € — 1 Reel + 2 Stories");
    expect(csv).toContain("'=SUM(1,2)");
  });

  it("supports Shortlists Pro (inline update + formula-safe CSV) and Personal Template duplication", async () => {
    const sl = await createCreatorShortlist(advertiser, {
      name: `P14 List ${runTag}`,
      description: "Initial roster",
    });
    await addCreatorToShortlist(advertiser, sl.shortlist.id, {
      creatorId: creator.id,
      note: "=cmd|' /C calc'!A0",
    });

    const updated = await updateCreatorShortlist(advertiser, sl.shortlist.id, {
      name: `P14 Renamed ${runTag}`,
      description: "Updated Q4 roster",
    });
    expect(updated.shortlist.name).toBe(`P14 Renamed ${runTag}`);

    const exported = await exportCreatorShortlistCsv(advertiser, sl.shortlist.id);
    expect(exported.filename).toContain("ruvora-shortlist-");
    expect(exported.csv).toContain("creator_handle,display_name");
    expect(exported.csv).toContain(`@${creator.handle}`);
    expect(exported.csv).toContain("'=cmd|");

    const tpl = await saveAdvertiserTemplate(advertiser, {
      name: `P14 Base Tpl ${runTag}`,
      fromCampaignId: campaignId,
    });
    const dup = await duplicateAdvertiserTemplate(advertiser, tpl.template.id);
    expect(dup.template.id).not.toBe(tpl.template.id);
    expect(dup.template.name).toContain("(Copy)");
    expect(dup.template.objective).toBe(tpl.template.objective);
  });

  it("supports Security Center V2 (revoke other sessions & personal activity log) and GDPR Art. 17/20 for CampaignShareReport", async () => {
    const tokA = `p14_sess_a_${runTag}_${randomBytes(8).toString("hex")}`;
    const tokB = `p14_sess_b_${runTag}_${randomBytes(8).toString("hex")}`;
    await db.session.createMany({
      data: [
        {
          id: `s_a_${runTag}`,
          tokenHash: tokenDigest(tokA),
          userId: advertiser.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          id: `s_b_${runTag}`,
          tokenHash: tokenDigest(tokB),
          userId: advertiser.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ],
    });

    const revRes = await revokeOtherSessions(advertiser, tokA);
    expect(revRes.revoked).toBeGreaterThanOrEqual(1);
    const remaining = await db.session.findMany({ where: { userId: advertiser.id } });
    expect(remaining.some((s) => s.id === `s_a_${runTag}`)).toBe(true);
    expect(remaining.some((s) => s.id === `s_b_${runTag}`)).toBe(false);

    const activity = await listPersonalSecurityActivity(advertiser);
    expect(activity.events.some((e) => e.action === "SESSIONS_REVOKED_OTHERS")).toBe(true);

    // GDPR Art. 20 includes campaignShareReports, Art. 17 erases them cleanly
    const tempAdv = await makeUser("gdpradv", ["USER", "ADVERTISER"]);
    const tempCamp = await createCampaign(tempAdv, {
      name: `P14 GDPR Camp ${runTag}`,
      description: "Campaign for Pass 14 GDPR report erasure test.",
      objective: "CLICK",
      deliveryMode: "OPEN",
      destinationUrl: "https://example.com/gdpr-p14",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "100",
      startAt: new Date().toISOString(),
      endAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    });
    await createCampaignShareReport(tempAdv, {
      campaignId: tempCamp.campaign.id,
      label: "GDPR Report",
    });

    const exported = (await exportUserGdprData(tempAdv)) as {
      campaignShareReports: { label: string }[];
    };
    expect(exported.campaignShareReports.some((r) => r.label === "GDPR Report")).toBe(true);

    const sessTok = `p14_gdpr_${runTag}_${randomBytes(8).toString("hex")}`;
    await db.session.create({
      data: {
        id: `s_gdpr_${runTag}`,
        tokenHash: tokenDigest(sessTok),
        userId: tempAdv.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await anonymizeUserAccount(tempAdv, sessTok, {
      password: TEST_PASS,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(await db.campaignShareReport.count({ where: { ownerId: tempAdv.id } })).toBe(0);
  });
});
