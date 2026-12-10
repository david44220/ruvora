import "dotenv/config";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { db } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { sealSecret } from "@/server/security/crypto";
import { activeRules } from "@/server/rules";
import { beginAudienceVerification, confirmAudienceVerification } from "@/server/audience-verify";
import { getDashboard } from "@/server/views";
import {
  computeDeterministicBioChallenge,
  exportPersonalSecurityActivity,
  generateMonthlyAccountingZip,
  listAdminAudienceVerifications,
} from "@/server/pass17";

const runTag = `p17_${Date.now().toString(36)}`;

describe("Pass 17 integration: Monthly Accounting .ZIP Archive, Deterministic HMAC Bio Challenge, Personal Security Export & Overdue CRM Cockpit (0 EUR / 0 RU)", () => {
  let creator!: User;
  let advertiser!: User;
  let adminUser!: User;
  let otherUser!: User;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require an isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    const pw = await hashPassword("Pass17-Test-Secret!2026");

    creator = await db.user.create({
      data: {
        email: `creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Elise Studio",
        handle: `elise_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
        category: "Design",
        followers: 4200,
      },
    });

    advertiser = await db.user.create({
      data: {
        email: `adv_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Maison Solis Brand",
        handle: `solis_${runTag}`,
        roles: ["USER", "ADVERTISER"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
      },
    });

    adminUser = await db.user.create({
      data: {
        email: `admin_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Ops Admin",
        handle: `adm_${runTag}`,
        roles: ["USER", "ADMIN"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
    });

    otherUser = await db.user.create({
      data: {
        email: `other_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Other Member",
        handle: `oth_${runTag}`,
        roles: ["USER"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
    });

    await db.auditLog.createMany({
      data: [
        {
          actorId: creator.id,
          action: "LOGIN",
          targetId: creator.id,
          details: {},
        },
        {
          actorId: otherUser.id,
          action: "PASSWORD_CHANGED",
          targetId: otherUser.id,
          details: {},
        },
      ],
    });

    await db.brandInquiry.createMany({
      data: [
        {
          creatorId: creator.id,
          brandName: `Overdue Brand ${runTag}`,
          contactEmailCiphertext: sealSecret("contact@overdue.test", "brand-inquiry-email"),
          network: "Instagram",
          budgetRange: "500_2000",
          message: "Following up on December partnership.",
          status: "NEGOTIATING",
          followUpAt: new Date(Date.now() - 2 * 86_400_000),
        },
        {
          creatorId: creator.id,
          brandName: `Archived Overdue ${runTag}`,
          contactEmailCiphertext: sealSecret("old@archived.test", "brand-inquiry-email"),
          network: "TikTok",
          budgetRange: "UNDER_500",
          message: "Archived row must not count as overdue.",
          status: "ARCHIVED",
          followUpAt: new Date(Date.now() - 5 * 86_400_000),
        },
      ],
    });
  });

  afterAll(async () => {
    const ids = [creator.id, advertiser.id, adminUser.id, otherUser.id];
    await db.brandInquiry.deleteMany({ where: { creatorId: { in: ids } } });
  });

  it("computes deterministic HMAC Bio Challenge tokens, verifies creator bio snapshots, and enforces Admin RBAC without leaking email PII", async () => {
    const tokenIg1 = computeDeterministicBioChallenge(creator.id, "Instagram");
    const tokenIg2 = computeDeterministicBioChallenge(creator.id, "instagram");
    const tokenTt = computeDeterministicBioChallenge(creator.id, "TikTok");
    const otherIg = computeDeterministicBioChallenge(otherUser.id, "Instagram");

    expect(tokenIg1).toMatch(/^ruvora-verify-[A-F0-9]{8}$/);
    expect(tokenIg1).toBe(tokenIg2);
    expect(tokenIg1).not.toBe(tokenTt);
    expect(tokenIg1).not.toBe(otherIg);

    const started = await beginAudienceVerification(creator, {
      platform: "Instagram",
    });
    expect(started.code).toBe(tokenIg1);

    const freshCreator = await db.user.findUniqueOrThrow({ where: { id: creator.id } });
    const confirmed = await confirmAudienceVerification(freshCreator, {
      platform: "Instagram",
      proofUrl: "https://instagram.com/elise_studio",
      declaredFollowers: 4200,
    });
    expect(confirmed.user.audienceStatus).toBe("VERIFIED");

    // Non-admin must be rejected fail-closed with 403
    await expect(listAdminAudienceVerifications(creator)).rejects.toThrow(/Administrator/i);

    const audit = await listAdminAudienceVerifications(adminUser);
    const snap = audit.snapshots.find((s) => s.userId === creator.id);
    expect(snap).toBeDefined();
    expect(snap!.expectedBioToken).toBe(tokenIg1);
    expect(JSON.stringify(snap)).not.toContain(creator.email);
  });

  it("exports personal security activity logs in CSV and JSON with verified SHA-256 digest and strict user isolation", async () => {
    const csvExp = await exportPersonalSecurityActivity(creator, "csv");
    expect(csvExp.filename).toBe("ruvora-security-activity.csv");
    expect(csvExp.body).toContain("event_id,action,timestamp_utc");
    expect(csvExp.body).toContain("LOGIN");
    expect(csvExp.body).not.toContain("PASSWORD_CHANGED"); // belongs to otherUser
    const expectedCsvSha = createHash("sha256").update(csvExp.body, "utf8").digest("hex");
    expect(csvExp.sha256).toBe(expectedCsvSha);

    const jsonExp = await exportPersonalSecurityActivity(creator, "json");
    expect(jsonExp.filename).toBe("ruvora-security-activity.json");
    const parsed = JSON.parse(jsonExp.body) as {
      accountId: string;
      events: { action: string }[];
    };
    expect(parsed.accountId).toBe(creator.id);
    expect(parsed.events.some((e) => e.action === "LOGIN")).toBe(true);
    expect(parsed.events.some((e) => e.action === "PASSWORD_CHANGED")).toBe(false);
    const expectedJsonSha = createHash("sha256").update(jsonExp.body, "utf8").digest("hex");
    expect(jsonExp.sha256).toBe(expectedJsonSha);
  });

  it("generates 1-click Monthly Accounting .ZIP archives for Creator and Advertiser with PKZIP header, %PDF-1.4, CSVs, SHA-256 manifest, RBAC enforcement & 0 EUR / 0 RU delta", async () => {
    const ledgerBefore = await db.ledgerTransaction.count();
    const ruBefore = await db.rewardUnit.count();
    const period = new Date().toISOString().slice(0, 7);

    const creatorZip = await generateMonthlyAccountingZip(creator, {
      period,
      scope: "creator",
    });
    expect(creatorZip.filename).toBe(`ruvora-creator-archive-${period}.zip`);
    expect(creatorZip.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
    // PK\x03\x04 local file header magic bytes
    expect(creatorZip.zipBytes[0]).toBe(0x50);
    expect(creatorZip.zipBytes[1]).toBe(0x4b);
    expect(creatorZip.zipBytes[2]).toBe(0x03);
    expect(creatorZip.zipBytes[3]).toBe(0x04);
    const creatorRawLatin1 = Buffer.from(creatorZip.zipBytes).toString("latin1");
    expect(creatorRawLatin1).toContain(`01-statement-${period}.pdf`);
    expect(creatorRawLatin1).toContain("%PDF-1.4");
    expect(creatorRawLatin1).toContain(`02-ledger-${period}.csv`);
    expect(creatorRawLatin1).toContain(`03-activities-${period}.csv`);
    expect(creatorRawLatin1).toContain("04-manifest-sha256.txt");

    const advZip = await generateMonthlyAccountingZip(advertiser, {
      period,
      scope: "advertiser",
    });
    expect(advZip.filename).toBe(`ruvora-advertiser-archive-${period}.zip`);
    expect(advZip.zipBytes[0]).toBe(0x50);
    expect(advZip.zipBytes[1]).toBe(0x4b);
    const advRawLatin1 = Buffer.from(advZip.zipBytes).toString("latin1");
    expect(advRawLatin1).toContain(`01-invoice-${period}.pdf`);
    expect(advRawLatin1).toContain("%PDF-1.4");
    expect(advRawLatin1).toContain("04-manifest-sha256.txt");

    // Validation & workspace RBAC
    await expect(
      generateMonthlyAccountingZip(creator, { period: "2026-99", scope: "creator" }),
    ).rejects.toThrow(/YYYY-MM/i);
    await expect(
      generateMonthlyAccountingZip(otherUser, {
        period,
        scope: "advertiser",
        workspaceId: advertiser.id,
      }),
    ).rejects.toThrow();

    // Strictly 0 economic mutations
    const ledgerAfter = await db.ledgerTransaction.count();
    const ruAfter = await db.rewardUnit.count();
    expect(ledgerAfter).toBe(ledgerBefore);
    expect(ruAfter).toBe(ruBefore);
  });

  it("surfaces active overdue CRM brand follow-ups in Cockpit priorities while excluding archived rows", async () => {
    const dash = await getDashboard(creator);
    expect(dash.cockpit.priorities.overdueBrandFollowUps).toBe(1);
  });
});
