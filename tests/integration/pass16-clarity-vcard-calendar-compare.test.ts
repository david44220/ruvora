import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { sealSecret } from "@/server/security/crypto";
import { activeRules } from "@/server/rules";
import {
  exportUnifiedEditorialCalendarIcs,
  generatePublicProfileVcard,
  getUnifiedEditorialCalendar,
} from "@/server/pass16";

const runTag = `p16_${Date.now().toString(36)}`;

describe("Pass 16 integration: Zero-PII vCard (.vcf) & Unified Editorial Calendar (.ics) with 0 EUR / 0 RU invariant", () => {
  let creator!: User;
  let otherCreator!: User;
  let suspendedCreator!: User;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require an isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    const pw = await hashPassword("Pass16-Test-Secret!2026");

    creator = await db.user.create({
      data: {
        email: `private_creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Camille Atelier",
        handle: `cam_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
        city: "Paris",
        category: "Design",
        bio: "Editorial creator sharing craft & sustainable gear.",
        followers: 2400,
        socialLinks: [
          { platform: "Instagram", url: "https://instagram.com/camille_atelier", followers: 2400 },
        ],
      },
    });

    otherCreator = await db.user.create({
      data: {
        email: `other_creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Other Creator",
        handle: `oth_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
    });

    suspendedCreator = await db.user.create({
      data: {
        email: `susp_creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Suspended User",
        handle: `sus_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        suspended: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
      },
    });

    const targetDate = new Date("2026-12-18T14:00:00.000Z");

    await db.creatorPostPlan.create({
      data: {
        userId: creator.id,
        title: `Reel Story ${runTag}`,
        socialChannel: "instagram",
        scheduledFor: targetDate,
        status: "PLANNED",
      },
    });

    await db.creatorPostPlan.create({
      data: {
        userId: otherCreator.id,
        title: `Private Other Plan ${runTag}`,
        socialChannel: "tiktok",
        scheduledFor: targetDate,
        status: "PLANNED",
      },
    });

    await db.brandInquiry.createMany({
      data: [
        {
          creatorId: creator.id,
          brandName: `Maison Solis ${runTag}`,
          contactEmailCiphertext: sealSecret("brand@solis.test", "brand-inquiry-email"),
          network: "Instagram",
          budgetRange: "500_2000",
          message: "Looking for 1 reel + 2 stories in December.",
          status: "NEGOTIATING",
          agreedEstimateLabel: "900 EUR",
          followUpAt: new Date("2026-12-19T10:00:00.000Z"),
        },
        {
          creatorId: creator.id,
          brandName: `Archived Brand ${runTag}`,
          contactEmailCiphertext: sealSecret("old@brand.test", "brand-inquiry-email"),
          network: "TikTok",
          budgetRange: "UNDER_500",
          message: "Archived inquiry should not appear on calendar.",
          status: "ARCHIVED",
          followUpAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          creatorId: otherCreator.id,
          brandName: `Other Private Brand ${runTag}`,
          contactEmailCiphertext: sealSecret("secret@other.test", "brand-inquiry-email"),
          network: "YouTube",
          budgetRange: "2000_5000",
          message: "Must never leak to creator.",
          status: "NEW",
          followUpAt: new Date("2026-12-19T11:00:00.000Z"),
        },
      ],
    });

    await db.event.create({
      data: {
        slug: `rush-${runTag}`,
        title: `Winter Rush ${runTag}`,
        description: "Community editorial challenge",
        state: "ACTIVE",
        visibility: "PUBLIC",
        startAt: new Date(Date.now() - 2 * 86_400_000),
        endAt: new Date(Date.now() + 7 * 86_400_000),
        rules: "Standard rules",
      },
    });
  });

  afterAll(async () => {
    await db.creatorPostPlan.deleteMany({
      where: { userId: { in: [creator.id, otherCreator.id] } },
    });
    await db.brandInquiry.deleteMany({
      where: { creatorId: { in: [creator.id, otherCreator.id] } },
    });
    await db.user.deleteMany({
      where: { id: { in: [creator.id, otherCreator.id, suspendedCreator.id] } },
    });
  });

  it("generates zero-PII RFC 6350 vCard (.vcf) and blocks invalid or suspended profiles", async () => {
    const res = await generatePublicProfileVcard(creator.handle!, "127.0.0.1");
    expect(res.filename).toBe(`ruvora-${creator.handle}.vcf`);
    expect(res.vcard).toContain("BEGIN:VCARD\r\n");
    expect(res.vcard).toContain("FN:Camille Atelier\r\n");
    expect(res.vcard).toContain(`NICKNAME:@${creator.handle}\r\n`);
    expect(res.vcard).toContain(`/@${creator.handle}`);
    expect(res.vcard).toContain(`/media-kit/${creator.handle}`);
    // Strictly zero private email PII!
    expect(res.vcard).not.toContain(creator.email);
    expect(res.vcard).not.toContain("EMAIL:");

    await expect(generatePublicProfileVcard(suspendedCreator.handle!, "127.0.0.1")).rejects.toThrow(
      /does not exist/i,
    );
    await expect(generatePublicProfileVcard("nonexistent_xyz_999", "127.0.0.1")).rejects.toThrow(
      /does not exist/i,
    );
  });

  it("merges Post Plans, active CRM follow-ups, and public Event deadlines with strict tenant isolation and 0 EUR / 0 RU delta", async () => {
    const ledgerBefore = await db.ledgerTransaction.count();
    const ruBefore = await db.rewardUnit.count();

    const feed = await getUnifiedEditorialCalendar(creator);
    const titles = feed.items.map((i) => i.title);
    expect(titles).toContain(`Reel Story ${runTag}`);
    expect(titles).toContain(`Maison Solis ${runTag}`);
    expect(titles).toContain(`Winter Rush ${runTag}`);

    // Archived CRM and other creator's records must NEVER leak!
    expect(titles).not.toContain(`Archived Brand ${runTag}`);
    expect(titles).not.toContain(`Private Other Plan ${runTag}`);
    expect(titles).not.toContain(`Other Private Brand ${runTag}`);

    const exported = await exportUnifiedEditorialCalendarIcs(creator);
    expect(exported.filename).toBe(`ruvora-calendar-${creator.handle}.ics`);
    expect(exported.ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(exported.ics).toContain(`SUMMARY:[Post] Reel Story ${runTag}\r\n`);
    expect(exported.ics).toContain(`SUMMARY:[CRM] Maison Solis ${runTag}\r\n`);
    expect(exported.ics).toContain(`SUMMARY:[Event] Winter Rush ${runTag}\r\n`);
    expect(exported.ics).toContain("END:VCALENDAR\r\n");

    const ledgerAfter = await db.ledgerTransaction.count();
    const ruAfter = await db.rewardUnit.count();
    expect(ledgerAfter).toBe(ledgerBefore);
    expect(ruAfter).toBe(ruBefore);
  });
});
