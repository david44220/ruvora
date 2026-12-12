import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { activeRules } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import { saveProfile, getPublicProfile } from "@/server/profiles";
import { exportUserGdprData } from "@/server/gdpr";
import { getPublicCreatorsDirectory } from "@/server/explore";
import { searchCreatorDirectory } from "@/server/directory-ugc";
import { exportVerifiableLedgerReceipt, generateCampaignKitZip } from "@/server/pass18";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const runTag = `p18_${Date.now().toString(36)}`;

describe("Pass 18 integration: Verifiable Zero-Sum Ledger Receipts (Zero IDOR/PII), 1-Click Campaign Kit .ZIP, Partnership Availability & GDPR Parity (0 EUR / 0 RU)", () => {
  let creator!: User;
  let advertiser!: User;
  let outsider!: User;
  let campaignId!: string;
  let creatorLedgerEntryId!: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require an isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    const pw = await hashPassword("Pass18-Test-Secret!2026");

    creator = await db.user.create({
      data: {
        email: `creator_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Clara Studio",
        handle: `clara_${runTag}`,
        roles: ["USER", "CREATOR"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
        city: "Lyon",
        category: "Tech",
        followers: 8400,
        audienceStatus: "VERIFIED",
        directoryOptIn: true,
        brandInquiriesEnabled: true,
      },
    });

    advertiser = await db.user.create({
      data: {
        email: `adv_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Maison Aurore",
        handle: `aurore_${runTag}`,
        roles: ["USER", "ADVERTISER"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
      },
    });

    outsider = await db.user.create({
      data: {
        email: `out_${runTag}@test.ruvora`,
        passwordHash: pw,
        displayName: "Outsider User",
        handle: `out_${runTag}`,
        roles: ["USER"],
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
        country: "FR",
      },
    });

    const now = new Date();
    const campaign = await db.campaign.create({
      data: {
        advertiserId: advertiser.id,
        name: `Aurore Desk Lamp ${runTag}`,
        description: "Warm obsidian desk lighting for creators.",
        objective: "CLICK",
        deliveryMode: "OPEN",
        destinationUrl: "https://example.com/aurore-lamp",
        budgetMinor: 5000n,
        dailyBudgetMinor: 1000n,
        unitCostMinor: 100n,
        state: "ACTIVE",
        startAt: new Date(now.getTime() - 3600_000),
        endAt: new Date(now.getTime() + 7 * 86_400_000),
        isDemo: true,
        creativeBrief: {
          headline: "Warm creator lighting",
          talkingPoints: ["Zero flicker", "Warm 2700K glow"],
          hashtags: ["#AuroreDesk"],
          cta: "Discover the lamp",
          disclosureNote: "Collaboration commerciale",
        },
      },
    });
    campaignId = campaign.id;

    // Post balanced funding + campaign escrow + creator payable credit via canonical postLedger
    let distTxId = "";
    await atomic(async (tx) => {
      await account(tx, "clearing:dev", "CASH_CLEARING");
      await account(tx, `advertiser:${advertiser.id}`, "ADVERTISER_AVAILABLE", {
        userId: advertiser.id,
      });
      await account(tx, `campaign:${campaign.id}`, "CAMPAIGN_ESCROW", {
        campaignId: campaign.id,
      });
      await account(tx, "platform:pool", "GLOBAL_DISTRIBUTION_POOL");
      await account(tx, `user:${creator.id}`, "USER_PAYABLE", { userId: creator.id });

      await postLedger(tx, {
        key: `idem_fund_${runTag}`,
        kind: "DEVELOPMENT_DEPOSIT",
        referenceId: `fund_${runTag}`,
        description: "Dev funding",
        isDemo: true,
        entries: [
          { accountId: "clearing:dev", amountMinor: -5000n },
          { accountId: `advertiser:${advertiser.id}`, amountMinor: 5000n },
        ],
      });

      await postLedger(tx, {
        key: `idem_escrow_${runTag}`,
        kind: "CAMPAIGN_BUDGET_RESERVE",
        referenceId: campaign.id,
        description: "Reserve campaign escrow",
        isDemo: true,
        entries: [
          { accountId: `advertiser:${advertiser.id}`, amountMinor: -5000n },
          { accountId: `campaign:${campaign.id}`, amountMinor: 5000n },
        ],
      });

      await postLedger(tx, {
        key: `idem_pool_seed_${runTag}`,
        kind: "DEVELOPMENT_DEPOSIT",
        referenceId: `pool_${runTag}`,
        description: "Seed pool",
        isDemo: true,
        entries: [
          { accountId: "clearing:dev", amountMinor: -1250n },
          { accountId: "platform:pool", amountMinor: 1250n },
        ],
      });

      const distTx = await postLedger(tx, {
        key: `idem_dist_${runTag}`,
        kind: "REVENUE_DISTRIBUTION",
        referenceId: `dist_${randomUUID().slice(0, 8)}`,
        description: "Cycle distribution payout",
        isDemo: true,
        entries: [
          { accountId: "platform:pool", amountMinor: -1250n },
          { accountId: `user:${creator.id}`, amountMinor: 1250n },
        ],
      });
      distTxId = distTx.id;
    });

    const entry = await db.ledgerEntry.findFirstOrThrow({
      where: { accountId: `user:${creator.id}`, transactionId: distTxId },
    });
    creatorLedgerEntryId = entry.id;
  });

  it("exports verifiable zero-sum SHA-256 ledger receipts for the owner while blocking IDOR and third-party PII", async () => {
    const ledgerCountBefore = await db.ledgerTransaction.count();
    const ruCountBefore = await db.rewardUnit.count();

    const receipt = await exportVerifiableLedgerReceipt(creator, creatorLedgerEntryId);
    expect(receipt.envelope.payload.schema).toBe("ruvora.ledger_receipt.v1");
    expect(receipt.envelope.payload.netSumMinor).toBe("0");
    expect(receipt.envelope.payload.balanced).toBe(true);
    expect(receipt.envelope.payload.totalDebitMinor).toBe("1250");
    expect(receipt.envelope.payload.totalCreditMinor).toBe("1250");
    expect(receipt.envelope.payload.environment).toBe("DEVELOPMENT_SIMULATED");

    // Verify canonical SHA-256 matches offline verifier logic
    const expectedSha = createHash("sha256")
      .update(canonicalizeJson(receipt.envelope.payload))
      .digest("hex");
    expect(receipt.canonicalPayloadSha256).toBe(expectedSha);

    const offlineCheck = inspectVerifiableJsonArtifact(receipt.body);
    expect(offlineCheck.kind).toBe("LEDGER_RECEIPT_V1");
    expect(offlineCheck.zeroSumVerified).toBe(true);
    expect(offlineCheck.embeddedSha256).toBe(expectedSha);

    // Zero private email or accountId PII in receipt body
    expect(receipt.body).not.toContain(creator.email);
    expect(receipt.body).not.toContain(`user:${creator.id}`);

    // Fail-closed 404 against IDOR by another user
    await expect(exportVerifiableLedgerReceipt(outsider, creatorLedgerEntryId)).rejects.toThrow(
      /not available/i,
    );

    // Strictly 0 economic mutations
    expect(await db.ledgerTransaction.count()).toBe(ledgerCountBefore);
    expect(await db.rewardUnit.count()).toBe(ruCountBefore);
  });

  it("generates a 1-click Ready-to-Post Campaign Kit .ZIP with PDF brief, scripts, FR/EU disclosure, QR SVG and SHA-256 manifest at 0 EUR / 0 RU", async () => {
    const ledgerBefore = await db.ledgerTransaction.count();
    const ruBefore = await db.rewardUnit.count();

    const kit = await generateCampaignKitZip(campaignId, creator, "fr");
    expect(kit.filename).toContain("ruvora-campaign-kit-");
    expect(kit.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(kit.zipBytes[0]).toBe(0x50);
    expect(kit.zipBytes[1]).toBe(0x4b);

    const rawLatin1 = Buffer.from(kit.zipBytes).toString("latin1");
    expect(rawLatin1).toContain("01-brief.pdf");
    expect(rawLatin1).toContain("%PDF-1.4");
    expect(rawLatin1).toContain("02-scripts-angles.txt");
    expect(rawLatin1).toContain("03-disclosure.txt");
    expect(rawLatin1).toContain("04-qr-offer.svg");
    expect(rawLatin1).toContain("05-manifest.json");
    expect(rawLatin1).toContain("ruvora.campaign_kit_manifest.v1");

    // Public anonymous visitor also receives a clean public offer kit with zero private data
    const publicKit = await generateCampaignKitZip(campaignId, null, "en");
    expect(publicKit.zipBytes[0]).toBe(0x50);
    expect(publicKit.manifestSha256).toMatch(/^[a-f0-9]{64}$/);

    expect(await db.ledgerTransaction.count()).toBe(ledgerBefore);
    expect(await db.rewardUnit.count()).toBe(ruBefore);
  });

  it("persists Creator Partnership Availability across profile, public /creators filter, advertiser directory V2 and GDPR Art. 20 export", async () => {
    await saveProfile(creator, {
      handle: creator.handle!,
      displayName: creator.displayName,
      bio: "Creator tech setup & audio.",
      category: "Tech",
      locale: "fr",
      country: "FR",
      city: "Lyon",
      directoryOptIn: true,
      brandInquiriesEnabled: true,
      partnershipAvailability: {
        status: "LIMITED",
        nextAvailableMonth: "2027-02",
        note: "2 créneaux Tech restants",
      },
      ageEligible: true,
      termsAccepted: true,
      roles: ["USER", "CREATOR"],
      socials: [{ platform: "YouTube", url: "https://youtube.com/@clara", followers: 8400 }],
      links: [],
    });

    const pub = await getPublicProfile(creator.handle!);
    expect(pub.profile.partnershipAvailability).toEqual({
      status: "LIMITED",
      nextAvailableMonth: "2027-02",
      note: "2 créneaux Tech restants",
    });

    const filteredDir = await getPublicCreatorsDirectory({
      q: creator.handle!,
      availability: "LIMITED",
    });
    expect(filteredDir.creators.some((c) => c.handle === creator.handle)).toBe(true);

    const bookedDir = await getPublicCreatorsDirectory({
      q: creator.handle!,
      availability: "BOOKED",
    });
    expect(bookedDir.creators.some((c) => c.handle === creator.handle)).toBe(false);

    const advDir = await searchCreatorDirectory(advertiser, {
      country: "FR",
      availability: "LIMITED",
      sort: "reliability",
    });
    expect(advDir.items.some((i) => i.id === creator.id)).toBe(true);

    const gdpr = (await exportUserGdprData(creator)) as {
      profile: { partnershipAvailability?: { status: string } };
    };
    expect(gdpr.profile.partnershipAvailability?.status).toBe("LIMITED");
  });
});
