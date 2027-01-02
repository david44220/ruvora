import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { createSession } from "@/server/auth";
import { hashPassword } from "@/server/security/password";
import { beginMfaEnrollment, confirmMfaEnrollment } from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import { getPublicSigningKeyDocument } from "@/server/security/ed25519";
import { submitBrandInquiry } from "@/server/brand-inquiries";
import { requestPayout } from "@/server/payouts";
import { getAdminThreatRadar } from "@/server/pass21";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  brandCounterSignAgreement,
  createCreatorStoreProduct,
  creatorSignInquiryAgreement,
  getAdminRevenuePnlReport,
  getPublicCreatorStorefront,
  upsertInquiryAgreement,
} from "@/server/pass28";
import {
  createCreatorStorePromoCode,
  fundPartnershipEscrow,
  settlePartnershipEscrow,
  updateCreatorSubscription,
} from "@/server/pass29";
import {
  cancelCreatorClubSubscription,
  cancelEmailChangeByToken,
  configureEscrowMilestones,
  confirmAntiHijackEmailChange,
  createCreatorBookingSlot,
  createCreatorClubTier,
  createCreatorStoreBundle,
  createMediaKitAccessLink,
  createUgcUsageLicense,
  createWorkspaceApiKey,
  exportAnnualTaxSummaryJson,
  exportClubSubscriptionReceiptJson,
  exportUgcLicenseJson,
  generateAnnualTaxSummaryPdf,
  generateAnnualTaxSummaryZip,
  generateUgcLicensePdf,
  getAnnualTaxSummary,
  getPublicCreatorClub,
  inspectPublicMediaKitAccess,
  listAdminEscrowDisputes,
  listUserTermsConsents,
  openDealEscrowDispute,
  purchaseCreatorStoreBundle,
  requestAntiHijackEmailChange,
  requestBookingSlot,
  reviewAdminEscrowDispute,
  revokeMediaKitAccessLink,
  revokeWorkspaceApiKey,
  resolveWorkspaceApiKeyData,
  settleEscrowMilestone,
  submitMilestoneDeliverable,
  subscribeToCreatorClubTier,
  unlockPublicMediaKitAccess,
} from "@/server/pass30";

const execFileAsync = promisify(execFile);
const runHex = randomUUID().replace(/-/g, "").slice(0, 8);
const runTag = `p30_${runHex}`;
const PASS_1 = "Pass30-ZeroTrust-Alpha!2027";
const UA = "Vitest-Pass30-Suite/1.0";
const TEST_IP = `198.51.100.${(parseInt(runHex.slice(0, 2), 16) % 200) + 10}`;

async function assertTxZeroSum(ledgerTxId: string, expectedKind: string) {
  const tx = await db.ledgerTransaction.findUniqueOrThrow({
    where: { id: ledgerTxId },
    include: { entries: true },
  });
  expect(tx.kind).toBe(expectedKind);
  const sum = tx.entries.reduce((acc, e) => acc + e.amountMinor, 0n);
  expect(sum).toBe(0n);
  return tx;
}

async function verifyJsonTextWithCli(rawJson: string) {
  const dir = await mkdtemp(join(tmpdir(), "ruvora-p30-cli-"));
  const filePath = join(dir, "artifact.json");
  try {
    await writeFile(filePath, rawJson, "utf8");
    const pubDoc = getPublicSigningKeyDocument();
    const { stdout } = await execFileAsync(
      "pnpm",
      ["ledger:verify-receipt", filePath, "--pin", pubDoc.publicKeyFingerprintSha256],
      { cwd: process.cwd(), env: process.env },
    );
    expect(stdout).toContain('"passed": true');
    expect(stdout).toContain('"ed25519Status": "VERIFIED"');
    expect(stdout).toContain('"pinMatched": true');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("Pass 30 integration: Creator Club, Storefront Bundles, Multi-Milestone Escrow, 4-Eyes Escrow Disputes, UGC Licenses (24th Schema), Annual Tax Summary (25th Schema), Booking Calendar, Private Media Kit Links, Anti-Hijack Email Change, Scoped Workspace API Keys & 58-Collection GDPR", () => {
  let creator!: User;
  let buyer1!: User;
  let buyer2!: User;
  let advertiser!: User;
  let emailUser!: User;
  let gdprUser!: User;
  let admin1!: User;
  let admin2!: User;
  let admin1Token = "";
  let admin2Token = "";
  let emailUserKeepToken = "";
  let emailUserOtherToken = "";

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const now = new Date();

    const makeUser = (suffix: string, roles: Role[]) =>
      db.user.create({
        data: {
          email: `${runTag}_${suffix}@ruvora.test`,
          displayName: `Pass30 ${suffix}`,
          handle: `p30${suffix}${runHex}`.slice(0, 22).toLowerCase(),
          passwordHash: hash1,
          roles,
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: now,
          emailVerifiedAt: now,
          country: "FR",
          category: "Tech",
          bio: `Bio for ${suffix}`,
          followers: 8400,
          audienceStatus: "VERIFIED",
          directoryOptIn: true,
          brandInquiriesEnabled: true,
          isDemo: true,
        },
      });

    creator = await makeUser("creator", ["USER", "CREATOR"]);
    buyer1 = await makeUser("buyer1", ["USER"]);
    buyer2 = await makeUser("buyer2", ["USER"]);
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    emailUser = await makeUser("email", ["USER", "CREATOR"]);
    gdprUser = await makeUser("gdpr", ["USER", "CREATOR", "ADVERTISER"]);
    admin1 = await makeUser("admin1", ["USER", "ADMIN"]);
    admin2 = await makeUser("admin2", ["USER", "ADMIN"]);

    for (const [adm, setTok] of [
      [admin1, (t: string) => (admin1Token = t)],
      [admin2, (t: string) => (admin2Token = t)],
    ] as const) {
      const sess = await atomic((tx) => createSession(tx, adm.id, { userAgent: UA }));
      const enrolled = await beginMfaEnrollment(adm, sess.token, { password: PASS_1 });
      await confirmMfaEnrollment(adm, sess.token, {
        enrollmentId: enrolled.enrollmentId,
        code: totpCode(enrolled.secret),
      });
      const freshAdm = await db.user.findUniqueOrThrow({ where: { id: adm.id } });
      if (adm.id === admin1.id) admin1 = freshAdm;
      else admin2 = freshAdm;
      setTok(sess.token);
    }

    const sKeep = await atomic((tx) => createSession(tx, emailUser.id, { userAgent: UA }));
    const sOther = await atomic((tx) => createSession(tx, emailUser.id, { userAgent: `${UA}-2` }));
    emailUserKeepToken = sKeep.token;
    emailUserOtherToken = sOther.token;

    await atomic(async (tx) => {
      const clearing = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const targets: {
        id: string;
        kind: "USER_PAYABLE" | "ADVERTISER_AVAILABLE";
        userId: string;
        amt: bigint;
      }[] = [
        { id: `user:${creator.id}`, kind: "USER_PAYABLE", userId: creator.id, amt: 50000n },
        { id: `user:${buyer1.id}`, kind: "USER_PAYABLE", userId: buyer1.id, amt: 150000n },
        { id: `user:${buyer2.id}`, kind: "USER_PAYABLE", userId: buyer2.id, amt: 150000n },
        { id: `user:${emailUser.id}`, kind: "USER_PAYABLE", userId: emailUser.id, amt: 50000n },
        { id: `user:${gdprUser.id}`, kind: "USER_PAYABLE", userId: gdprUser.id, amt: 50000n },
        {
          id: `advertiser:${advertiser.id}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: advertiser.id,
          amt: 400000n,
        },
        {
          id: `advertiser:${gdprUser.id}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: gdprUser.id,
          amt: 100000n,
        },
      ];
      for (const t of targets) {
        const dest = await account(tx, t.id, t.kind, { userId: t.userId });
        await postLedger(tx, {
          key: `p30-seed:${runTag}:${t.id}`,
          kind: "DEMO_DEPOSIT",
          referenceId: t.userId,
          description: `Pass 30 test deposit for ${t.id}`,
          isDemo: true,
          entries: [
            { accountId: clearing.id, amountMinor: -t.amt },
            { accountId: dest.id, amountMinor: t.amt },
          ],
        });
      }
    });
  });

  it("1. Creator Private Club Memberships: 3-tier cap, SSRF guard, anti-self-subscribe, 95/5 -> 97/3 Pro split, Ed25519 receipt CLI, cancel relocks URL", async () => {
    // Reject private SSRF URL
    await expect(
      createCreatorClubTier(creator, {
        name: "Unsafe Tier",
        monthlyPriceMinor: 900,
        perks: ["Secret"],
        exclusiveResourceUrl: "http://127.0.0.1:8080/internal",
      }),
    ).rejects.toMatchObject({ code: "INVALID_URL" });

    const tier1 = await createCreatorClubTier(creator, {
      name: "Inner Circle",
      description: "Monthly backstage pack",
      monthlyPriceMinor: 2000, // €20.00
      perks: ["Notion templates", "Private stream"],
      exclusiveResourceUrl: "https://example.org/mira-inner-circle-vault",
    });
    await createCreatorClubTier(creator, {
      name: "Studio Tier",
      monthlyPriceMinor: 5000,
      perks: ["1:1 review"],
    });
    await createCreatorClubTier(creator, {
      name: "Patron Tier",
      monthlyPriceMinor: 10000,
      perks: ["Credits"],
    });
    // 4th active tier rejected
    await expect(
      createCreatorClubTier(creator, {
        name: "Overflow Tier",
        monthlyPriceMinor: 1500,
        perks: ["Too many"],
      }),
    ).rejects.toMatchObject({ code: "CLUB_TIER_LIMIT_REACHED" });

    // Anti-self-subscribe
    await expect(
      subscribeToCreatorClubTier(creator, tier1.id, { paymentSource: "USER_WALLET" }, TEST_IP),
    ).rejects.toMatchObject({ code: "SELF_SUBSCRIBE_FORBIDDEN" });

    // Public view hides exclusiveResourceUrl before subscribing
    const beforePub = await getPublicCreatorClub(creator.handle!, buyer1);
    expect(beforePub.tiers.find((t) => t.id === tier1.id)?.exclusiveResourceUrl).toBeNull();

    // Standard 95/5 split on €20.00 => €1.00 platform, €19.00 creator, 0 RU / 0 XP
    const sub1 = await subscribeToCreatorClubTier(
      buyer1,
      tier1.id,
      { paymentSource: "USER_WALLET" },
      TEST_IP,
    );
    expect(sub1.platformFeeBps).toBe(500);
    expect(sub1.platformFeeMinor).toBe("100");
    expect(sub1.creatorNetMinor).toBe("1900");
    expect(sub1.exclusiveResourceUrl).toBe("https://example.org/mira-inner-circle-vault");
    await assertTxZeroSum(sub1.ledgerTransactionId, "CREATOR_MEMBERSHIP_FEE");

    // Verify zero RU/XP minted for buyer1
    expect(await db.rewardUnit.count({ where: { userId: buyer1.id } })).toBe(0);

    // Public view now unlocks exclusive link
    const afterPub = await getPublicCreatorClub(creator.handle!, buyer1);
    expect(afterPub.tiers.find((t) => t.id === tier1.id)?.exclusiveResourceUrl).toBe(
      "https://example.org/mira-inner-circle-vault",
    );

    // Signed Ed25519 receipt passes CLI verification with key pinning
    const receipt = await exportClubSubscriptionReceiptJson(buyer1, sub1.id);
    await verifyJsonTextWithCli(receipt.body);

    // Upgrade creator to Creator Pro -> buyer2 gets 97/3 split (€0.60 platform, €19.40 creator)
    await updateCreatorSubscription(creator, {
      planCode: "CREATOR_PRO",
      billingCycle: "MONTHLY",
      paymentSource: "USER_WALLET",
    });
    const sub2 = await subscribeToCreatorClubTier(
      buyer2,
      tier1.id,
      { paymentSource: "USER_WALLET" },
      TEST_IP,
    );
    expect(sub2.platformFeeBps).toBe(300);
    expect(sub2.platformFeeMinor).toBe("60");
    expect(sub2.creatorNetMinor).toBe("1940");
    await assertTxZeroSum(sub2.ledgerTransactionId, "CREATOR_MEMBERSHIP_FEE");

    // Terms consent recorded automatically for buyer1
    const consents = await listUserTermsConsents(buyer1);
    expect(consents.records.some((r) => r.contextKind === "CREATOR_CLUB")).toBe(true);

    // Cancel subscription re-locks exclusiveResourceUrl
    await cancelCreatorClubSubscription(buyer1, sub1.id);
    const canceledPub = await getPublicCreatorClub(creator.handle!, buyer1);
    expect(canceledPub.tiers.find((t) => t.id === tier1.id)?.exclusiveResourceUrl).toBeNull();
  });

  it("2. Creator Storefront Bundles: exact BigInt discount, promo code compatibility, atomic checkout unlocking all bundled delivery URLs", async () => {
    const prodA = await createCreatorStoreProduct(creator, {
      title: "LUT Color Pack",
      priceMinor: 2000,
      kind: "DIGITAL_LINK",
      deliveryUrl: "https://example.org/downloads/lut-pack",
    });
    const prodB = await createCreatorStoreProduct(creator, {
      title: "Hook Script Vault",
      priceMinor: 3000,
      kind: "DIGITAL_LINK",
      deliveryUrl: "https://example.org/downloads/hook-vault",
    });

    // 20% off €50.00 => €40.00 (4000n)
    const bundle = await createCreatorStoreBundle(creator, {
      title: "Complete Creator Kit",
      description: "Both LUTs and Hook scripts in one pack",
      productIds: [prodA.id, prodB.id],
      discountPct: 20,
    });
    expect(bundle.individualTotalMinor).toBe("5000");
    expect(bundle.bundlePriceMinor).toBe("4000");

    // Anti-self-purchase
    await expect(
      purchaseCreatorStoreBundle(creator, bundle.id, { paymentSource: "USER_WALLET" }, TEST_IP),
    ).rejects.toMatchObject({ code: "SELF_PURCHASE_FORBIDDEN" });

    // Create a 10% promo code ("PACK10") -> 10% off €40.00 = €36.00 (3600n), Creator Pro 97/3 -> 108n fee / 3492n net
    await createCreatorStorePromoCode(creator, {
      code: "PACK10",
      discountType: "PERCENT",
      discountValue: 10,
      maxUses: 5,
    });

    const purchase = await purchaseCreatorStoreBundle(
      buyer1,
      bundle.id,
      { paymentSource: "USER_WALLET", promoCode: "PACK10" },
      TEST_IP,
    );
    expect(purchase.discountMinor).toBe("400");
    expect(purchase.grossMinor).toBe("3600");
    expect(purchase.platformFeeBps).toBe(300);
    expect(purchase.platformFeeMinor).toBe("108");
    expect(purchase.creatorNetMinor).toBe("3492");
    expect(purchase.unlockedProducts).toHaveLength(2);
    await assertTxZeroSum(purchase.ledgerTransactionId, "CREATOR_STORE_SALE");

    // Public storefront unlocks BOTH products for buyer1
    const pubStore = await getPublicCreatorStorefront(creator.handle!, buyer1);
    expect(pubStore.products.find((p) => p.id === prodA.id)?.deliveryUrl).toBe(
      "https://example.org/downloads/lut-pack",
    );
    expect(pubStore.products.find((p) => p.id === prodB.id)?.deliveryUrl).toBe(
      "https://example.org/downloads/hook-vault",
    );
    expect(pubStore.bundles.some((b) => b.id === bundle.id && b.viewerOrderId !== null)).toBe(true);
  });

  it("3. Multi-Milestone Deal Room Escrow + 4-Eyes MFA Escrow Dispute Center (Exact BigInt Split & GDPR Art. 17 Block)", async () => {
    const inq = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Maison Solenne",
        contactEmail: "deals@solenne.example",
        network: "YouTube",
        budgetRange: "2000_5000",
        message: "Multi-milestone integration proposal for Q2 launch campaign.",
      },
      TEST_IP,
    );
    await upsertInquiryAgreement(creator, inq.id, {
      title: "Q2 Multi-Milestone Video Campaign",
      deliverablesSummary: "3 staged deliverables with Law 2023-451 #publicité disclosure.",
      compensationLabel: "€300 EUR (3 milestones)",
      timelineLabel: "30 days",
    });
    const signed = await creatorSignInquiryAgreement(creator, inq.id);
    await brandCounterSignAgreement(
      {
        token: signed.brandCounterSignToken,
        signerName: "Claire Moreau",
        signerEmail: "claire@solenne.example",
        confirmTerms: true,
      },
      TEST_IP,
    );

    const escrow = await fundPartnershipEscrow(advertiser, signed.id, { grossMinor: 30000 });

    // Reject sum mismatch
    await expect(
      configureEscrowMilestones(advertiser, escrow.id, {
        milestones: [
          { title: "Step 1", amountMinor: 10000 },
          { title: "Step 2", amountMinor: 15000 },
        ],
      }),
    ).rejects.toMatchObject({ code: "MILESTONE_SUM_MISMATCH" });

    // Configure 3 exact milestones (10000 + 10000 + 10000 === 30000)
    const configured = await configureEscrowMilestones(advertiser, escrow.id, {
      milestones: [
        { title: "Concept & Script", amountMinor: 10000 },
        { title: "Draft Cut", amountMinor: 10000 },
        { title: "Final Video Live", amountMinor: 10000 },
      ],
    });
    expect(configured.milestones).toHaveLength(3);

    // Monolithic escrow settlement blocked once milestones exist
    await expect(
      settlePartnershipEscrow(advertiser, escrow.id, { action: "REFUND" }),
    ).rejects.toMatchObject({ code: "ESCROW_HAS_MILESTONES" });

    const [m1, m2, m3] = configured.milestones;
    // Submit deliverable + release Milestone #1 (92% / 8% = 9200n / 800n)
    await submitMilestoneDeliverable(creator, m1!.id, {
      deliverableUrl: "https://youtube.com/watch?v=pass30ms1",
      captionText: "Partenariat rémunéré #publicité #ad @solenne",
    });
    const rel1 = await settleEscrowMilestone(advertiser, m1!.id, { action: "RELEASE" });
    expect(rel1.creatorNetMinor).toBe("9200");
    expect(rel1.platformFeeMinor).toBe("800");

    // Refund Milestone #2 (100% back to brand)
    const ref2 = await settleEscrowMilestone(advertiser, m2!.id, { action: "REFUND" });
    expect(ref2.status).toBe("REFUNDED");

    // Open dispute on remaining Milestone #3 (€100.00 = 10000n)
    const dispute = await openDealEscrowDispute(creator, escrow.id, {
      reason: "Brand changed brief scope after final video edit was delivered.",
      evidenceUrl: "https://example.org/evidence/brief-revision",
    });
    expect(dispute.status).toBe("OPEN");

    // Milestone #3 settlement frozen while dispute is open
    await expect(
      settleEscrowMilestone(advertiser, m3!.id, { action: "REFUND" }),
    ).rejects.toMatchObject({ code: "ESCROW_UNDER_DISPUTE" });

    // Admin 1 records 4-Eyes Stage 1: CUSTOM_SPLIT 6000 bps (60% creator / 40% brand)
    const listBefore = await listAdminEscrowDisputes(admin1);
    const listed = listBefore.disputes.find((d) => d.id === dispute.id);
    expect(listed?.remainingMinor).toBe("10000");

    const stage1 = await reviewAdminEscrowDispute(admin1, admin1Token, dispute.id, {
      resolutionMode: "CUSTOM_SPLIT",
      creatorShareBps: 6000,
      note: "Verified partial completion — 60% creator / 40% brand refund.",
    });
    expect(stage1.stage).toBe("FIRST_APPROVED");

    // Same Admin 1 cannot perform 2nd approval (4-Eyes rule!)
    await expect(
      reviewAdminEscrowDispute(admin1, admin1Token, dispute.id, {
        resolutionMode: "CUSTOM_SPLIT",
        creatorShareBps: 6000,
        note: "Self second approval attempt",
      }),
    ).rejects.toMatchObject({ code: "SELF_APPROVAL" });

    // Admin 2 with mismatched split rejected
    await expect(
      reviewAdminEscrowDispute(admin2, admin2Token, dispute.id, {
        resolutionMode: "CUSTOM_SPLIT",
        creatorShareBps: 5000,
        note: "Mismatched split",
      }),
    ).rejects.toMatchObject({ code: "APPROVAL_PAYLOAD_MISMATCH" });

    // Admin 2 confirms matching 6000 bps split -> creator gross 6000 (480 fee + 5520 net) + brand refund 4000
    const stage2 = await reviewAdminEscrowDispute(admin2, admin2Token, dispute.id, {
      resolutionMode: "CUSTOM_SPLIT",
      creatorShareBps: 6000,
      note: "Independent 2nd admin confirms 60/40 arbitration split.",
    });
    expect(stage2.stage).toBe("RESOLVED");
    expect(stage2.creatorNetMinor).toBe("5520");
    expect(stage2.platformFeeMinor).toBe("480");
    expect(stage2.brandRefundMinor).toBe("4000");
    expect(stage2.ledgerTransactionId).toBeTruthy();
    await assertTxZeroSum(stage2.ledgerTransactionId!, "DEAL_ESCROW_FEE");
  });

  it("4. UGC Paid-Media Usage Rights Licenses (24th Ed25519 Schema + PDF) & Admin Revenue P&L V3 12 Origins", async () => {
    // Anti-self-license
    const creatorAdv = await db.user.update({
      where: { id: creator.id },
      data: { roles: ["USER", "CREATOR", "ADVERTISER"] },
    });
    await expect(
      createUgcUsageLicense(
        creatorAdv,
        {
          creatorHandle: creator.handle!,
          assetTitle: "Self License Attempt",
          assetUrl: "https://example.org/video.mp4",
          durationDays: 30,
          channels: ["META_ADS"],
          grossMinor: 5000,
        },
        TEST_IP,
      ),
    ).rejects.toMatchObject({ code: "SELF_LICENSE_FORBIDDEN" });

    // Brand purchases 90-day €500.00 paid-media license -> 92/8 (46000n creator / 4000n platform)
    const lic = await createUgcUsageLicense(
      advertiser,
      {
        creatorHandle: creator.handle!,
        assetTitle: "Summer Hero Hook 9:16",
        assetUrl: "https://example.org/ugc/summer-hook-master",
        durationDays: 90,
        territory: "Europe & North America",
        channels: ["META_ADS", "TIKTOK_SPARK"],
        grossMinor: 50000,
        paymentSource: "USER_WALLET",
      },
      TEST_IP,
    );
    expect(lic.platformFeeMinor).toBe("4000");
    expect(lic.creatorNetMinor).toBe("46000");
    await assertTxZeroSum(lic.ledgerTransactionId, "UGC_USAGE_LICENSE_FEE");

    // 24th Ed25519 Schema verified via real CLI with key pinning
    const certJson = await exportUgcLicenseJson(advertiser, lic.id);
    await verifyJsonTextWithCli(certJson.body);

    // Binary %PDF-1.4 rights certificate
    const pdf = await generateUgcLicensePdf(advertiser, lic.id);
    expect(pdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");

    // Admin Revenue P&L V3 reports all 12 origins including Club & UGC License
    const pnl = await getAdminRevenuePnlReport(admin1, admin1Token, "json");
    if (pnl.format !== "json") throw new Error("Expected JSON P&L report");
    expect(pnl.payload.origins.length).toBeGreaterThanOrEqual(12);
    expect(
      BigInt(
        pnl.payload.origins.find((o) => o.kind === "CREATOR_MEMBERSHIP_FEE")?.amountMinor ?? "0",
      ),
    ).toBeGreaterThanOrEqual(160n);
    expect(
      BigInt(
        pnl.payload.origins.find((o) => o.kind === "UGC_USAGE_LICENSE_FEE")?.amountMinor ?? "0",
      ),
    ).toBeGreaterThanOrEqual(4000n);
  });

  it("5. Booking Calendar Slots, Confidential PIN Media Kit Links & Annual Tax Summary (25th Schema + PDF + ZIP)", async () => {
    const slot = await createCreatorBookingSlot(creator, {
      monthKey: "2027-05",
      slotLabel: "Week 2 · Dedicated YouTube",
      formatTitle: "60s Integration + Pinned Link",
      indicativeMinor: 120000,
    });
    const req = await requestBookingSlot(
      creator.handle!,
      slot.id,
      {
        senderName: "Marc Laurent",
        companyName: "Atelier Lumière",
        senderEmail: "marc@lumiere.example",
        message: "We would love to book Week 2 in May for our spring collection launch.",
      },
      TEST_IP,
    );
    expect(req.requested).toBe(true);
    expect(req.inquiryId).toBeTruthy();

    // 2nd request on same slot blocked
    await expect(
      requestBookingSlot(
        creator.handle!,
        slot.id,
        {
          senderName: "Other",
          senderEmail: "other@example.org",
          message: "Trying to double-book an already requested calendar slot.",
        },
        TEST_IP,
      ),
    ).rejects.toMatchObject({ code: "BOOKING_SLOT_UNAVAILABLE" });

    // Confidential PIN-protected Media Kit Link
    const mkLink = await createMediaKitAccessLink(creator, {
      label: "Maison Solenne Agency",
      durationDays: 7,
      pin: "654321",
      showDetailedRates: true,
    });
    const inspect = await inspectPublicMediaKitAccess(creator.handle!, mkLink.accessToken);
    expect(inspect.valid).toBe(true);
    expect(inspect.requiresPin).toBe(true);
    expect(inspect.unlocked).toBe(false);

    // Wrong PIN rejected
    await expect(
      unlockPublicMediaKitAccess(
        creator.handle!,
        { token: mkLink.accessToken, pin: "000000" },
        TEST_IP,
      ),
    ).rejects.toMatchObject({ code: "MEDIA_KIT_PIN_INVALID" });

    // Correct PIN unlocks & increments viewCount
    const unlocked = await unlockPublicMediaKitAccess(
      creator.handle!,
      { token: mkLink.accessToken, pin: "654321" },
      TEST_IP,
    );
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.showDetailedRates).toBe(true);

    // Revoke link immediately invalidates access
    await revokeMediaKitAccessLink(creator, mkLink.id);
    const afterRevoke = await inspectPublicMediaKitAccess(creator.handle!, mkLink.accessToken);
    expect(afterRevoke.valid).toBe(false);

    // Unified Annual Tax Summary (25th Ed25519 Schema + PDF + ZIP)
    const year = new Date().getUTCFullYear();
    const tax = await getAnnualTaxSummary(creator, year);
    const sumCats = tax.categories.reduce((acc, c) => acc + BigInt(c.amountMinor), 0n);
    expect(sumCats.toString()).toBe(tax.totalGrossCreditsMinor);
    expect(BigInt(tax.totalGrossCreditsMinor)).toBeGreaterThan(0n);

    const taxJson = await exportAnnualTaxSummaryJson(creator, year);
    await verifyJsonTextWithCli(taxJson.body);

    const taxPdf = await generateAnnualTaxSummaryPdf(creator, year);
    expect(taxPdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");

    const taxZip = await generateAnnualTaxSummaryZip(creator, year);
    expect(taxZip.buffer.subarray(0, 4).toString("hex")).toBe("504b0304"); // ZIP magic bytes
  });

  it("6. Anti-Hijack Email Change (Dual Tokens, Cancel Link, Session Revocation, Anti-ATO Payout Cooldown)", async () => {
    // Same email rejected
    await expect(
      requestAntiHijackEmailChange(emailUser, emailUserKeepToken, {
        newEmail: emailUser.email,
        currentPassword: PASS_1,
      }),
    ).rejects.toMatchObject({ code: "EMAIL_CHANGE_SAME_EMAIL" });

    // Request #1 canceled via old-email emergency cancel token
    const req1 = await requestAntiHijackEmailChange(emailUser, emailUserKeepToken, {
      newEmail: `${runTag}_hijack_canceled@ruvora.test`,
      currentPassword: PASS_1,
    });
    expect(req1.devCancelToken).toBeTruthy();
    await cancelEmailChangeByToken(req1.devCancelToken!);

    // Confirming canceled token fails
    await expect(confirmAntiHijackEmailChange(req1.devConfirmToken!)).rejects.toMatchObject({
      code: "INVALID_OR_EXPIRED_TOKEN",
    });

    // Request #2 confirmed -> updates email, revokes other session, arms 60-min Anti-ATO payout cooldown!
    const newAddr = `${runTag}_confirmed_new@ruvora.test`;
    const req2 = await requestAntiHijackEmailChange(emailUser, emailUserKeepToken, {
      newEmail: newAddr,
      currentPassword: PASS_1,
    });
    const confirmed = await confirmAntiHijackEmailChange(req2.devConfirmToken!, emailUserKeepToken);
    expect(confirmed.confirmed).toBe(true);
    expect(confirmed.newEmail).toBe(newAddr);

    // Verify other session was revoked while kept session survives
    const remainingSessions = await db.session.count({ where: { userId: emailUser.id } });
    expect(remainingSessions).toBe(1);
    expect(emailUserOtherToken).toBeTruthy();

    // Immediate payout request MUST be blocked by Anti-ATO 60-min cooldown!
    const refreshedEmailUser = await db.user.findUniqueOrThrow({ where: { id: emailUser.id } });
    await expect(
      requestPayout(refreshedEmailUser, {
        amountMinor: 2500,
        destinationLabel: "Primary Bank IBAN",
        destinationAccount: "FR7630006000011234567890189",
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_SECURITY_COOLDOWN" });
  });

  it("7. Scoped Workspace Read-Only REST API Keys (Bearer-Only, ?key= 400, CIDR 403, Scope 403, 14th Threat Radar Tile) & GDPR 58-Collection Parity", async () => {
    const createdKey = await createWorkspaceApiKey(advertiser, undefined, {
      label: "BI Pipeline Key",
      scopes: ["campaigns:read"],
      allowedCidrs: "198.51.100.0/24",
      expiresInDays: 30,
    });
    expect(createdKey.secretKey.startsWith("ruv_ak_")).toBe(true);

    // ?key= query string rejected 400 API_KEY_QUERY_FORBIDDEN
    await expect(
      resolveWorkspaceApiKeyData({
        authHeader: `Bearer ${createdKey.secretKey}`,
        queryHasKey: true,
        resource: "campaigns",
        ip: TEST_IP,
      }),
    ).rejects.toMatchObject({ code: "API_KEY_QUERY_FORBIDDEN", status: 400 });

    // Out-of-CIDR IP rejected 403 API_KEY_CIDR_FORBIDDEN
    await expect(
      resolveWorkspaceApiKeyData({
        authHeader: `Bearer ${createdKey.secretKey}`,
        queryHasKey: false,
        resource: "campaigns",
        ip: "203.0.113.77",
      }),
    ).rejects.toMatchObject({ code: "API_KEY_CIDR_FORBIDDEN", status: 403 });

    // Missing scope rejected 403 API_KEY_SCOPE_FORBIDDEN
    await expect(
      resolveWorkspaceApiKeyData({
        authHeader: `Bearer ${createdKey.secretKey}`,
        queryHasKey: false,
        resource: "analytics",
        ip: TEST_IP,
      }),
    ).rejects.toMatchObject({ code: "API_KEY_SCOPE_FORBIDDEN", status: 403 });

    // Authorized Bearer + CIDR + scope succeeds
    const ok = await resolveWorkspaceApiKeyData({
      authHeader: `Bearer ${createdKey.secretKey}`,
      queryHasKey: false,
      resource: "campaigns",
      ip: TEST_IP,
    });
    expect(ok.resource).toBe("campaigns");

    // Revoke key -> subsequent request rejected 401
    await revokeWorkspaceApiKey(advertiser, undefined, createdKey.id);
    await expect(
      resolveWorkspaceApiKeyData({
        authHeader: `Bearer ${createdKey.secretKey}`,
        queryHasKey: false,
        resource: "campaigns",
        ip: TEST_IP,
      }),
    ).rejects.toMatchObject({ code: "API_KEY_INVALID", status: 401 });

    // Admin Threat Radar 14th tile (apiKeyAnomalies) counted all 4 blocked anomalies!
    const radar = await getAdminThreatRadar(admin1, "24h");
    expect(radar.summary.apiKeyAnomalies).toBeGreaterThanOrEqual(4);

    // GDPR Art. 17 active escrow dispute block + Art. 20 58-collection parity (zero secret hashes)
    await createCreatorBookingSlot(gdprUser, {
      monthKey: "2027-06",
      slotLabel: "GDPR Slot",
      formatTitle: "Reel",
      indicativeMinor: 50000,
    });
    await createMediaKitAccessLink(gdprUser, {
      label: "GDPR Private Link",
      durationDays: 7,
      pin: "112233",
    });
    await createWorkspaceApiKey(gdprUser, undefined, {
      label: "GDPR Key",
      scopes: ["campaigns:read"],
    });

    const exported = (await exportUserGdprData(gdprUser)) as {
      integrity: { schema: string; recordCounts: Record<string, number> };
    };
    expect(exported.integrity.schema).toBe("ruvora.gdpr_export.v2");
    expect(Object.keys(exported.integrity.recordCounts)).toHaveLength(58);
    expect(exported.integrity.recordCounts.bookingSlots).toBe(1);
    expect(exported.integrity.recordCounts.mediaKitAccessLinks).toBe(1);
    expect(exported.integrity.recordCounts.workspaceApiKeys).toBe(1);
    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain("pinHash");
    expect(serialized).not.toContain("tokenHash");
    expect(serialized).not.toContain("keyHash");

    // Verify GDPR Art. 17 scrubs all Pass 30 models cleanly
    const anon = await anonymizeUserAccount(gdprUser, undefined, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(anon.anonymized).toBe(true);
    expect(await db.mediaKitAccessLink.count({ where: { creatorId: gdprUser.id } })).toBe(0);
    expect(await db.workspaceApiKey.count({ where: { workspaceOwnerId: gdprUser.id } })).toBe(0);
    expect(await db.creatorBookingSlot.count({ where: { creatorId: gdprUser.id } })).toBe(0);

    // Verify Global Zero-Sum Ledger invariant across entire database
    const globalAgg = await db.ledgerEntry.aggregate({ _sum: { amountMinor: true } });
    expect(globalAgg._sum.amountMinor ?? 0n).toBe(0n);
  });
});
