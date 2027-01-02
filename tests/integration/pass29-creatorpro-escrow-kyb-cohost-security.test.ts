import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { createSession } from "@/server/auth";
import { hashPassword } from "@/server/security/password";
import { beginMfaEnrollment, confirmMfaEnrollment } from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import {
  getPublicSigningKeyDocument,
  verifyCanonicalPayloadEd25519,
} from "@/server/security/ed25519";
import { createCampaign, fundCampaign } from "@/server/campaigns";
import { createEvent, getEvent, reviewEvent, transitionEvent } from "@/server/events";
import { createCampaignShareReport, getPublicCampaignShareReport } from "@/server/campaign-reports";
import { submitBrandInquiry } from "@/server/brand-inquiries";
import {
  getExploreMarketplace,
  getPublicCreatorsDirectory,
  getPublicDeals,
} from "@/server/explore";
import { getPublicCampaignOffer } from "@/server/offers";
import { getDashboard } from "@/server/views";
import { getAdminThreatRadar } from "@/server/pass21";
import { createUserAlertRule } from "@/server/pass27";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  brandCounterSignAgreement,
  createCreatorStoreProduct,
  creatorSignInquiryAgreement,
  exportStoreOrderReceipt,
  exportSupportTipReceipt,
  getAdminRevenuePnlReport,
  purchaseCreatorStoreProduct,
  sendCreatorSupportTip,
  updateWorkspaceSubscription,
  upsertInquiryAgreement,
} from "@/server/pass28";
import {
  applyWorkspaceVerifiedBadge,
  createCreatorStorePromoCode,
  deleteCreatorStorePromoCode,
  exportDealEscrowReceipt,
  fundPartnershipEscrow,
  generateCreatorSubscriptionInvoicePdf,
  getCreatorSpotlightStatus,
  getCreatorSubscription,
  getPublicPricingOverview,
  getWorkspaceVerifiedBadge,
  inviteEventCoHost,
  listAdminPendingVerifiedBadges,
  listCreatorStorePromoCodes,
  listDealEscrows,
  listEventCoHosts,
  listMyEventCoHostInvites,
  purchaseCreatorSpotlightBoost,
  respondEventCoHostInvite,
  reviewWorkspaceVerifiedBadge,
  revokeEventCoHost,
  settlePartnershipEscrow,
  submitEscrowDeliverable,
  updateCreatorStorePromoCode,
  updateCreatorSubscription,
  validatePublicStorePromoCode,
} from "@/server/pass29";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const execFileAsync = promisify(execFile);
const runHex = randomUUID().replace(/-/g, "").slice(0, 8);
const runTag = `p29_${runHex}`;
const PASS_1 = "Pass29-ZeroTrust-Omega!2027";
const UA = "Vitest-Pass29-Suite/1.0";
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

async function verifyEnvelopeWithCli(envelope: unknown) {
  const dir = await mkdtemp(join(tmpdir(), "ruvora-p29-cli-"));
  const filePath = join(dir, "artifact.json");
  try {
    await writeFile(filePath, JSON.stringify(envelope, null, 2), "utf8");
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

describe("Pass 29 integration: Creator Pro (97/3 + PDF), Annual SaaS, Deal Room Escrow (92/8 + 23rd Ed25519 Schema), Creator Spotlight, 4-Eyes KYB Seal, Storefront Promos, Event Co-Hosting, Commerce Velocity Guard & GDPR 47-Collection Parity", () => {
  let creator!: User;
  let otherCreator!: User;
  let unpubCreator!: User;
  let buyer!: User;
  let velocityBuyer!: User;
  let advertiser!: User;
  let rejectAdvertiser!: User;
  let gdprSubject!: User;
  let admin1!: User;
  let admin2!: User;
  let admin1Token = "";
  let admin2Token = "";
  const createdSpotlightIds: string[] = [];

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const now = new Date();

    const makeUser = (suffix: string, roles: Role[], opts?: { handle?: string | null }) =>
      db.user.create({
        data: {
          email: `${runTag}_${suffix}@ruvora.test`,
          displayName: `Pass29 ${suffix}`,
          handle:
            opts && "handle" in opts
              ? opts.handle
              : `p29${suffix}${runHex}`.slice(0, 22).toLowerCase(),
          passwordHash: hash1,
          roles,
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: now,
          emailVerifiedAt: now,
          country: "FR",
          category: "Tech",
          bio: `Bio for ${suffix}`,
          followers: 5200,
          audienceStatus: "VERIFIED",
          directoryOptIn: true,
          brandInquiriesEnabled: true,
          isDemo: true,
        },
      });

    creator = await makeUser("creator", ["USER", "CREATOR"]);
    otherCreator = await makeUser("other", ["USER", "CREATOR"]);
    unpubCreator = await makeUser("unpub", ["USER", "CREATOR"], { handle: null });
    buyer = await makeUser("buyer", ["USER"]);
    velocityBuyer = await makeUser("vel", ["USER"]);
    advertiser = await makeUser("adv", ["USER", "ADVERTISER"]);
    rejectAdvertiser = await makeUser("advrej", ["USER", "ADVERTISER"]);
    gdprSubject = await makeUser("gdpr", ["USER", "CREATOR", "ADVERTISER"]);
    admin1 = await makeUser("admin1", ["USER", "ADMIN"]);
    admin2 = await makeUser("admin2", ["USER", "ADMIN"]);

    // Enroll fresh MFA on both independent admins for strict 4-Eyes KYB verification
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

    // Fund wallets & advertiser accounts cleanly via zero-sum DEMO_DEPOSIT
    await atomic(async (tx) => {
      const clearing = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const fundingTargets: {
        id: string;
        kind: "USER_PAYABLE" | "ADVERTISER_AVAILABLE";
        userId: string;
        amt: bigint;
      }[] = [
        { id: `user:${creator.id}`, kind: "USER_PAYABLE", userId: creator.id, amt: 50000n },
        { id: `user:${buyer.id}`, kind: "USER_PAYABLE", userId: buyer.id, amt: 100000n },
        {
          id: `user:${velocityBuyer.id}`,
          kind: "USER_PAYABLE",
          userId: velocityBuyer.id,
          amt: 300000n,
        },
        {
          id: `advertiser:${advertiser.id}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: advertiser.id,
          amt: 400000n,
        },
        {
          id: `advertiser:${rejectAdvertiser.id}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: rejectAdvertiser.id,
          amt: 50000n,
        },
        {
          id: `advertiser:${gdprSubject.id}`,
          kind: "ADVERTISER_AVAILABLE",
          userId: gdprSubject.id,
          amt: 100000n,
        },
        {
          id: `user:${gdprSubject.id}`,
          kind: "USER_PAYABLE",
          userId: gdprSubject.id,
          amt: 50000n,
        },
      ];
      for (const target of fundingTargets) {
        await account(tx, target.id, target.kind, { userId: target.userId });
        await postLedger(tx, {
          key: `seed:${runTag}:${target.id}`,
          kind: "DEMO_DEPOSIT",
          referenceId: runTag,
          description: `Pass 29 seed deposit ${target.id}`,
          isDemo: true,
          entries: [
            { accountId: clearing.id, amountMinor: -target.amt },
            { accountId: target.id, amountMinor: target.amt },
          ],
        });
      }
    });
  });

  afterAll(async () => {
    if (createdSpotlightIds.length > 0) {
      await db.creatorSpotlightBoost.deleteMany({
        where: { id: { in: createdSpotlightIds } },
      });
    }
    await db.rateLimit.deleteMany({ where: { key: { contains: runTag } } });
  });

  it("1. Creator Pro Membership (monthly €19 -> annual €190, 97/3 store & tip split, 50 products, 30 alerts, PDF invoice, 0 RU/0 XP)", async () => {
    const before = await getCreatorSubscription(creator);
    expect(before.planCode).toBe("FREE");
    expect(before.commerceFeeBps).toBe(500);
    expect(before.quotas.maxStoreProducts).toBe(12);
    expect(before.quotas.maxAlertRules).toBe(15);

    const ruBefore = await db.rewardUnit.count({ where: { userId: creator.id } });
    const xpBefore = await db.xpEntry.count({ where: { userId: creator.id } });

    // Activate CREATOR_PRO Monthly (€19 = 1900n)
    const proMonthly = await updateCreatorSubscription(creator, {
      planCode: "CREATOR_PRO",
      billingCycle: "MONTHLY",
      paymentSource: "USER_WALLET",
      mediaKitTheme: "ivory_gallery",
      hideRuvoraFooter: true,
    });
    expect(proMonthly.planCode).toBe("CREATOR_PRO");
    expect(proMonthly.billingCycle).toBe("MONTHLY");
    expect(proMonthly.commerceFeeBps).toBe(300);
    expect(proMonthly.quotas.maxStoreProducts).toBe(50);
    expect(proMonthly.quotas.maxAlertRules).toBe(30);
    expect(proMonthly.mediaKitTheme).toBe("ivory_gallery");
    expect(proMonthly.hideRuvoraFooter).toBe(true);
    expect(proMonthly.lastLedgerTransactionId).toBeTruthy();

    const monthlyTx = await assertTxZeroSum(
      proMonthly.lastLedgerTransactionId!,
      "CREATOR_PRO_SUBSCRIPTION_FEE",
    );
    const revEntry = monthlyTx.entries.find((e) => e.accountId === "platform:revenue");
    expect(revEntry?.amountMinor).toBe(1900n);

    // Anti-double-charge when updating theme in same monthly period
    const themeOnly = await updateCreatorSubscription(creator, {
      planCode: "CREATOR_PRO",
      billingCycle: "MONTHLY",
      mediaKitTheme: "nocturne_bronze",
      hideRuvoraFooter: false,
    });
    expect(themeOnly.lastLedgerTransactionId).toBe(proMonthly.lastLedgerTransactionId);
    expect(themeOnly.mediaKitTheme).toBe("nocturne_bronze");

    // Upgrade to ANNUAL (€190/yr = 19000n) -> distinct period key -> charges €190
    const proAnnual = await updateCreatorSubscription(creator, {
      planCode: "CREATOR_PRO",
      billingCycle: "ANNUAL",
      paymentSource: "USER_WALLET",
      mediaKitTheme: "ivory_gallery",
      hideRuvoraFooter: true,
    });
    expect(proAnnual.billingCycle).toBe("ANNUAL");
    expect(proAnnual.lastLedgerTransactionId).not.toBe(proMonthly.lastLedgerTransactionId);
    const annualTx = await assertTxZeroSum(
      proAnnual.lastLedgerTransactionId!,
      "CREATOR_PRO_SUBSCRIPTION_FEE",
    );
    expect(annualTx.entries.find((e) => e.accountId === "platform:revenue")?.amountMinor).toBe(
      19000n,
    );

    // Creator Pro PDF Invoice (%PDF-1.4 + forensic watermark + zero PII)
    const pdf = await generateCreatorSubscriptionInvoicePdf(creator);
    expect(pdf.buffer.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf.watermarkCode).toMatch(/^FWM-/);
    expect(pdf.filename).toContain("ruvora-creator-pro-invoice-");

    // Verify Creator Pro 97/3 split on Support Tip (€10 = 1000n -> 970n creator / 30n platform)
    const tip = await sendCreatorSupportTip(buyer, creator.handle!, {
      grossMinor: 1000,
      paymentSource: "USER_WALLET",
      message: "Creator Pro 97/3 test",
      isPublic: true,
    });
    expect(tip.platformFeeMinor).toBe("30");
    expect(tip.creatorNetMinor).toBe("970");
    const tipReceipt = await exportSupportTipReceipt(buyer, tip.id);
    expect(tipReceipt.envelope.payload.platformFeeBps).toBe(300);

    // Verify Creator Pro expanded alert rules cap (>15 FREE cap allowed up to 30!)
    for (let i = 0; i < 16; i++) {
      await createUserAlertRule(creator, {
        name: `Pro Alert #${i + 1}`,
        metric: "CLICKS_7D_THRESHOLD",
        thresholdValue: 100 + i * 10,
      });
    }
    const rulesCount = await db.userAlertRule.count({ where: { userId: creator.id } });
    expect(rulesCount).toBe(16);

    // Verify 0 RU and 0 XP minted by Creator Pro subscription or tips
    expect(await db.rewardUnit.count({ where: { userId: creator.id } })).toBe(ruBefore);
    expect(await db.xpEntry.count({ where: { userId: creator.id } })).toBe(xpBefore);
  });

  it("2. Storefront Promo Codes (% & fixed EUR, €2.00 floor, live validation, atomic usage exhaustion 409, anti-IDOR 404, 97/3 split)", async () => {
    const product = await createCreatorStoreProduct(creator, {
      title: `Preset Pack ${runHex}`,
      description: "Pro editorial presets",
      kind: "DIGITAL_LINK",
      priceMinor: 2000, // €20.00
      deliveryUrl: "https://example.com/p29-presets",
    });

    // Reject invalid percent (>80%)
    await expect(
      createCreatorStorePromoCode(creator, {
        code: "TOO_BIG",
        discountType: "PERCENT",
        discountValue: 90,
        maxUses: 5,
      }),
    ).rejects.toThrow();

    // Create 20% promo with maxUses: 1
    const promo = await createCreatorStorePromoCode(creator, {
      code: `PRO20${runHex.slice(0, 4).toUpperCase()}`,
      discountType: "PERCENT",
      discountValue: 20,
      maxUses: 1,
    });
    expect(promo.discountValue).toBe(20);

    // Anti-IDOR: otherCreator cannot toggle or delete creator's promo
    await expect(
      updateCreatorStorePromoCode(otherCreator, promo.id, { active: false }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(deleteCreatorStorePromoCode(otherCreator, promo.id)).rejects.toMatchObject({
      status: 404,
    });

    // Live public validation preview: €20 - 20% = €16 (1600n)
    const preview = await validatePublicStorePromoCode(creator.handle!, product.id, promo.code);
    expect(preview.valid).toBe(true);
    if (preview.valid) {
      expect(preview.discountMinor).toBe("400");
      expect(preview.finalGrossMinor).toBe("1600");
    }

    // Purchase with promo code -> exact €16.00 charged & 97/3 Creator Pro split (3% of 1600 = 48, net = 1552)
    const order = await purchaseCreatorStoreProduct(buyer, product.id, {
      paymentSource: "USER_WALLET",
      buyerNote: "Testing promo code",
      promoCode: promo.code,
    });
    expect(order.grossMinor).toBe("1600");
    expect(order.platformFeeMinor).toBe("48");
    expect(order.creatorNetMinor).toBe("1552");

    const orderReceipt = await exportStoreOrderReceipt(buyer, order.id);
    expect(orderReceipt.envelope.payload.platformFeeBps).toBe(300);

    // Atomic exhaustion: 2nd purchase with same maxUses=1 code fails 409 PROMO_CODE_EXHAUSTED
    await expect(
      purchaseCreatorStoreProduct(otherCreator, product.id, {
        paymentSource: "USER_WALLET",
        promoCode: promo.code,
      }),
    ).rejects.toMatchObject({ code: "PROMO_CODE_EXHAUSTED", status: 409 });

    // Fixed discount floor test (€2.00 floor on €20 product with €19 fixed discount -> €2.00 = 200n)
    const fixedPromo = await createCreatorStorePromoCode(creator, {
      code: `FIX19${runHex.slice(0, 4).toUpperCase()}`,
      discountType: "FIXED_MINOR",
      discountValue: 1900,
      maxUses: 5,
    });
    const floorPreview = await validatePublicStorePromoCode(
      creator.handle!,
      product.id,
      fixedPromo.code,
    );
    expect(floorPreview.valid).toBe(true);
    if (floorPreview.valid) {
      expect(floorPreview.finalGrossMinor).toBe("200");
    }
    const promosList = await listCreatorStorePromoCodes(creator);
    expect(promosList.items.length).toBeGreaterThanOrEqual(2);
    await deleteCreatorStorePromoCode(creator, fixedPromo.id);
  });

  it("3. Deal Room Partnership Escrow (92/8 release + 100% refund + anti-IDOR + UGC pre-check + 23rd Verifiable Schema via CLI --pin)", async () => {
    const inquiry = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Maison Lumiere",
        contactEmail: `brand_${runHex}@lumiere.example`,
        budgetRange: "500_2000",
        network: "Instagram",
        message: "Looking for 2 Reels and 3 Stories for our winter launch.",
      },
      TEST_IP,
    );
    const draft = await upsertInquiryAgreement(creator, inquiry.id, {
      title: "Maison Lumiere Winter Launch",
      deliverablesSummary: "2 vertical Reels + 3 Stories with #publicité disclosure.",
      compensationLabel: "€200 fixed escrow",
      timelineLabel: "10 days",
      usageRightsLabel: "Organic owned social 90 days",
    });

    // Cannot fund escrow BEFORE bilateral execution -> 400 AGREEMENT_NOT_EXECUTED
    await expect(
      fundPartnershipEscrow(advertiser, draft.id, { grossMinor: 20000 }),
    ).rejects.toMatchObject({ code: "AGREEMENT_NOT_EXECUTED", status: 400 });

    // Execute agreement bilaterally
    const signed = await creatorSignInquiryAgreement(creator, inquiry.id);
    await brandCounterSignAgreement(
      {
        token: signed.brandCounterSignToken,
        signerName: "Claire Moreau",
        signerEmail: `claire_${runHex}@lumiere.example`,
        confirmTerms: true,
      },
      TEST_IP,
    );

    // Self-escrow forbidden if creator tries to fund own agreement as advertiser
    const selfAdv = await db.user.update({
      where: { id: creator.id },
      data: { roles: ["USER", "CREATOR", "ADVERTISER"] },
    });
    await expect(
      fundPartnershipEscrow(selfAdv, draft.id, { grossMinor: 20000 }),
    ).rejects.toMatchObject({ code: "SELF_ESCROW_FORBIDDEN", status: 400 });
    await db.user.update({
      where: { id: creator.id },
      data: { roles: ["USER", "CREATOR"] },
    });

    // Brand funds €200 (20000n) into zero-sum escrow
    const escrow = await fundPartnershipEscrow(advertiser, draft.id, { grossMinor: 20000 });
    expect(escrow.status).toBe("FUNDED");
    expect(escrow.grossMinor).toBe("20000");
    expect(escrow.platformFeeBps).toBe(800);
    expect(escrow.platformFeeMinor).toBe("1600");
    expect(escrow.creatorNetMinor).toBe("18400");
    await assertTxZeroSum(escrow.fundLedgerTransactionId, "DEAL_ESCROW_FUND");

    // Anti-IDOR: otherCreator cannot submit deliverable proof
    await expect(
      submitEscrowDeliverable(otherCreator, escrow.id, {
        deliverableUrl: "https://instagram.com/reel/p29test123",
        deliverableNote: "Hijack attempt",
      }),
    ).rejects.toMatchObject({ status: 404 });

    // Creator submits deliverable proof -> UGC pre-check runs & persists score
    const submitted = await submitEscrowDeliverable(creator, escrow.id, {
      deliverableUrl: "https://instagram.com/reel/p29valid123",
      deliverableNote: "#publicité Collaboration officielle Maison Lumiere",
    });
    expect(submitted.escrow.status).toBe("DELIVERABLE_SUBMITTED");
    expect(submitted.precheck.score).toBeGreaterThanOrEqual(50);

    // Brand releases escrow -> atomic 92/8 zero-sum settlement
    const released = await settlePartnershipEscrow(advertiser, escrow.id, {
      action: "RELEASE",
      reason: "Deliverables verified and approved",
    });
    expect(released.status).toBe("RELEASED");
    const releaseTx = await assertTxZeroSum(
      released.settlementLedgerTransactionId!,
      "DEAL_ESCROW_FEE",
    );
    expect(releaseTx.entries.find((e) => e.accountId === `user:${creator.id}`)?.amountMinor).toBe(
      18400n,
    );
    expect(releaseTx.entries.find((e) => e.accountId === "platform:revenue")?.amountMinor).toBe(
      1600n,
    );

    // Export 23rd Verifiable Schema (ruvora.deal_escrow_settlement.v1) & verify via real CLI --pin!
    const receipt = await exportDealEscrowReceipt(advertiser, escrow.id);
    expect(receipt.envelope.schema).toBe("ruvora.deal_escrow_settlement.v1");
    expect(receipt.envelope.payload.creatorNetMinor).toBe("18400");
    expect(receipt.envelope.payload.platformFeeMinor).toBe("1600");
    expect(receipt.envelope.payload.platformFeeBps).toBe(800);
    expect(receipt.envelope.payload.currency).toBe("EUR");

    const inspected = inspectVerifiableJsonArtifact(JSON.stringify(receipt.envelope));
    expect(inspected.kind).toBe("DEAL_ESCROW_SETTLEMENT_V1");
    expect(inspected.embeddedSha256).toBe(receipt.canonicalPayloadSha256);
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(receipt.envelope.payload),
        receipt.envelope.signature,
      ),
    ).toBe(true);
    await verifyEnvelopeWithCli(receipt.envelope);

    // Second agreement -> Fund & Refund (100% back to advertiser)
    const inq2 = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Maison Cancel",
        contactEmail: `cancel_${runHex}@lumiere.example`,
        budgetRange: "UNDER_500",
        network: "TikTok",
        message: "Test cancel and refund flow",
      },
      TEST_IP,
    );
    const ag2 = await upsertInquiryAgreement(creator, inq2.id, {
      title: "Cancel Flow",
      deliverablesSummary: "1 TikTok video with #publicité disclosure.",
      compensationLabel: "€50",
      timelineLabel: "7 days",
      usageRightsLabel: "Organic 30 days",
    });
    const s2 = await creatorSignInquiryAgreement(creator, inq2.id);
    await brandCounterSignAgreement(
      {
        token: s2.brandCounterSignToken,
        signerName: "Paul Test",
        signerEmail: `paul_${runHex}@lumiere.example`,
        confirmTerms: true,
      },
      TEST_IP,
    );
    const esc2 = await fundPartnershipEscrow(advertiser, ag2.id, { grossMinor: 5000 });
    const refunded = await settlePartnershipEscrow(advertiser, esc2.id, {
      action: "REFUND",
      reason: "Campaign postponed by mutual agreement",
    });
    expect(refunded.status).toBe("REFUNDED");
    const refTx = await assertTxZeroSum(
      refunded.settlementLedgerTransactionId!,
      "DEAL_ESCROW_REFUND",
    );
    expect(
      refTx.entries.find((e) => e.accountId === `advertiser:${advertiser.id}`)?.amountMinor,
    ).toBe(5000n);

    const listed = await listDealEscrows(advertiser, "brand");
    expect(listed.escrows.length).toBeGreaterThanOrEqual(2);
  });

  it("4. Creator Directory Spotlight Boost (7d=€15, unpublished guard, anti-duplicate & /creators V3 filters)", async () => {
    await expect(
      purchaseCreatorSpotlightBoost(unpubCreator, {
        durationDays: 7,
        paymentSource: "USER_WALLET",
      }),
    ).rejects.toMatchObject({ code: "PROFILE_NOT_PUBLISHED", status: 400 });

    const boost = await purchaseCreatorSpotlightBoost(creator, {
      durationDays: 7,
      paymentSource: "USER_WALLET",
    });
    createdSpotlightIds.push(boost.id);
    expect(boost.feeMinor).toBe("1500");
    await assertTxZeroSum(boost.ledgerTransactionId, "CREATOR_SPOTLIGHT_FEE");

    await expect(
      purchaseCreatorSpotlightBoost(creator, {
        durationDays: 14,
        paymentSource: "USER_WALLET",
      }),
    ).rejects.toMatchObject({ code: "SPOTLIGHT_ALREADY_ACTIVE", status: 409 });

    const status = await getCreatorSpotlightStatus(creator);
    expect(status.activeBoost?.id).toBe(boost.id);

    const dir = await getPublicCreatorsDirectory({
      pro: "1",
      store: "1",
      sponsored: "1",
    });
    const found = dir.creators.find((c) => c.handle === creator.handle);
    expect(found).toBeDefined();
    expect(found?.creatorPro).toBe(true);
    expect(found?.isSponsored).toBe(true);
    expect(found?.storeProductsCount).toBeGreaterThanOrEqual(1);
  });

  it("5. Verified Brand / Agency KYB Seal (€99/yr escrow, SSRF rejection, strict 4-Eyes MFA 2-admin approval, auto-refund on rejection & public badge propagation)", async () => {
    // SSRF / localhost URL rejected
    await expect(
      applyWorkspaceVerifiedBadge(advertiser, undefined, {
        legalName: "Localhost Corp",
        registrationRef: "FR-0001",
        websiteUrl: "https://127.0.0.1/admin",
      }),
    ).rejects.toThrow();

    // Valid KYB application (€99 = 9900n into escrow)
    const app1 = await applyWorkspaceVerifiedBadge(advertiser, undefined, {
      legalName: `Atelier Lumiere SAS ${runHex}`,
      registrationRef: `FR-SIREN-${runHex}`,
      websiteUrl: "https://atelier-lumiere.example",
    });
    expect(app1.status).toBe("PENDING_REVIEW");
    await assertTxZeroSum(app1.feeLedgerTransactionId, "KYB_VERIFICATION_ESCROW_FUND");

    const queue = await listAdminPendingVerifiedBadges(admin1, admin1Token);
    expect(queue.items.some((i) => i.id === app1.id)).toBe(true);

    // 1st Admin MFA approval -> records 1st approval, remains PENDING_REVIEW (4-Eyes!)
    const first = await reviewWorkspaceVerifiedBadge(admin1, admin1Token, app1.id, {
      decision: "APPROVE",
      reviewNote: "Corporate registry verified by Admin 1",
    });
    expect(first.status).toBe("PENDING_REVIEW");
    expect(first.stage).toBe("FIRST_APPROVAL");

    // Same Admin #1 trying to self-approve 2nd eye -> REJECTED 403 KYB_SELF_APPROVAL_FORBIDDEN!
    await expect(
      reviewWorkspaceVerifiedBadge(admin1, admin1Token, app1.id, {
        decision: "APPROVE",
        reviewNote: "Self second approval attempt",
      }),
    ).rejects.toMatchObject({ code: "KYB_SELF_APPROVAL_FORBIDDEN", status: 403 });

    // Independent Admin #2 MFA approval -> APPROVED + €99 recognized to platform:revenue!
    const second = await reviewWorkspaceVerifiedBadge(admin2, admin2Token, app1.id, {
      decision: "APPROVE",
      reviewNote: "Independent 4-Eyes confirmation by Admin 2",
    });
    expect(second.status).toBe("APPROVED");
    expect(second.stage).toBe("APPROVED");

    // Verify zero-sum KYB_VERIFICATION_FEE transaction was posted for this badge
    const kybFeeTx = await db.ledgerTransaction.findFirstOrThrow({
      where: { kind: "KYB_VERIFICATION_FEE", referenceId: app1.id },
      include: { entries: true },
    });
    expect(kybFeeTx.entries.reduce((s, e) => s + e.amountMinor, 0n)).toBe(0n);
    expect(kybFeeTx.entries.find((e) => e.accountId === "platform:revenue")?.amountMinor).toBe(
      9900n,
    );

    const badgeState = await getWorkspaceVerifiedBadge(advertiser);
    expect(badgeState.isActive).toBe(true);

    // Annual Agency SaaS + White-Label Theme Studio + hideRuvoraFooter
    const annualAgency = await updateWorkspaceSubscription(advertiser, undefined, {
      planCode: "AGENCY",
      billingCycle: "ANNUAL",
      brandLabel: "Atelier Lumiere WhiteLabel",
      brandAccentHex: "#d4a259",
      whiteLabelTheme: "ivory_gallery",
      hideRuvoraFooter: true,
    });
    expect(annualAgency.planCode).toBe("AGENCY");
    expect(annualAgency.billingCycle).toBe("ANNUAL");
    expect(annualAgency.whiteLabelTheme).toBe("ivory_gallery");
    expect(annualAgency.hideRuvoraFooter).toBe(true);
    const saasTx = await assertTxZeroSum(
      annualAgency.lastLedgerTransactionId!,
      "SAAS_SUBSCRIPTION_FEE",
    );
    expect(saasTx.entries.find((e) => e.accountId === "platform:revenue")?.amountMinor).toBe(
      149000n,
    );

    // Verify KYB seal & White-Label theme propagate to public surfaces & Dashboard
    const createdCamp = await createCampaign(advertiser, {
      name: `KYB Verified Campaign ${runHex}`,
      description: "Campaign by KYB verified brand",
      objective: "CLICK",
      destinationUrl: "https://atelier-lumiere.example/offer",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "50",
      startAt: new Date(Date.now() - 3600_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });
    const campId = createdCamp.campaign.id;
    await fundCampaign(advertiser, campId, {
      amountMinor: "10000",
      source: "AVAILABLE",
      idempotencyKey: `p29-fund-${runHex}`,
    });
    await db.campaign.update({ where: { id: campId }, data: { state: "ACTIVE" } });

    const offer = await getPublicCampaignOffer(campId);
    expect(offer?.verifiedBrand).toBe(true);

    const explore = await getExploreMarketplace({});
    expect(explore.campaigns.find((c) => c.id === campId)?.verifiedBrand).toBe(true);

    const report = await createCampaignShareReport(advertiser, {
      campaignId: campId,
      label: "White-Label Q1 Report",
      includeBudget: true,
    });
    const pubReport = await getPublicCampaignShareReport(report.token);
    expect(pubReport?.verifiedBrand).toBe(true);
    expect(pubReport?.whiteLabel?.theme).toBe("ivory_gallery");
    expect(pubReport?.whiteLabel?.hideRuvoraFooter).toBe(true);

    const dash = await getDashboard(advertiser);
    expect(dash.activePlanSummary.verifiedBrand).toBe(true);
    expect(dash.activePlanSummary.workspacePlan).toBe("AGENCY");

    // Second brand KYB rejected -> automatic 100% EUR refund (KYB_VERIFICATION_REFUND)
    const app2 = await applyWorkspaceVerifiedBadge(rejectAdvertiser, undefined, {
      legalName: `Rejected Corp ${runHex}`,
      registrationRef: `FR-REJ-${runHex}`,
      websiteUrl: "https://rejected-corp.example",
    });
    const rej = await reviewWorkspaceVerifiedBadge(admin1, admin1Token, app2.id, {
      decision: "REJECT",
      reviewNote: "Registration document mismatch",
    });
    expect(rej.status).toBe("REJECTED");
    const refTx = await assertTxZeroSum(rej.refundLedgerTransactionId!, "KYB_VERIFICATION_REFUND");
    expect(
      refTx.entries.find((e) => e.accountId === `advertiser:${rejectAdvertiser.id}`)?.amountMinor,
    ).toBe(9900n);

    const deals = await getPublicDeals();
    expect(Array.isArray(deals.deals)).toBe(true);
  });

  it("6. Sponsored Event Co-Hosting (invite, anti-IDOR 404, accept, public /events/[slug] attribution, revoke, 0 auto-payout)", async () => {
    const slug = `p29-cohost-${runHex}`;
    const created = await createEvent(advertiser, {
      slug,
      localizedContent: {
        en: {
          title: "Pass 29 Co-Hosted Event",
          description: "Official co-hosted sponsor rush",
          rules: "Free entry. Validated points only; ties use earliest score.",
        },
        fr: {
          title: "Evenement Co-Anime Pass 29",
          description: "Course sponsorisee co-animee officielle",
          rules: "Entree gratuite. Points valides uniquement et departage stable.",
        },
      },
      configuration: {
        version: `p29-cohost-rules-${runHex}`,
        pointRules: { QUALIFIED_VIEW: 10 },
        maxPointsPerUserPerDay: 20,
        participantCap: 100,
        allowedCountries: ["FR"],
        milestones: [],
        rewardTiers: [{ fromRank: 1, toRank: 1, shareBps: 10000 }],
        ruBonusBudgetMicros: "0",
        unusedFunds: "RETURN_SPONSOR",
      },
      startAt: new Date(Date.now() + 3600_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      prizeBudgetMinor: "0",
      sponsor: "Pass 29 Sponsor",
      idempotencyKey: `p29-ev-create-${runHex}`,
    });
    await transitionEvent(advertiser, created.event.id, {
      action: "SUBMIT",
      reason: "Submitting sponsored co-hosted event for independent review",
      idempotencyKey: `p29-ev-sub-${runHex}`,
    });
    await reviewEvent(admin1, created.event.id, {
      decision: "APPROVE",
      reason: "Independent admin approval of sponsored co-hosted event",
    });
    await transitionEvent(advertiser, created.event.id, {
      action: "ACTIVATE",
      reason: "Activating approved sponsored co-hosted event for public view",
      idempotencyKey: `p29-ev-act-${runHex}`,
    });

    const invite = await inviteEventCoHost(advertiser, slug, {
      creatorHandle: creator.handle!,
      role: "CO_HOST",
      note: "Welcome aboard as official co-host!",
    });
    expect(invite.status).toBe("INVITED");

    const myInvites = await listMyEventCoHostInvites(creator);
    expect(myInvites.items.some((i) => i.id === invite.id)).toBe(true);

    // Anti-IDOR: otherCreator cannot accept creator's invite
    await expect(
      respondEventCoHostInvite(otherCreator, invite.id, { decision: "ACCEPT" }),
    ).rejects.toMatchObject({ status: 404 });

    // Creator accepts -> appears in public getEvent(slug).event.coHosts
    const accepted = await respondEventCoHostInvite(creator, invite.id, { decision: "ACCEPT" });
    expect(accepted.status).toBe("ACCEPTED");

    const pubEvent = await getEvent(slug);
    expect(pubEvent.event.coHosts.some((ch) => ch.handle === creator.handle)).toBe(true);

    const managed = await listEventCoHosts(advertiser, slug);
    expect(managed.items).toHaveLength(1);

    // Revoke co-host -> removed from public attribution
    await revokeEventCoHost(advertiser, slug, invite.id);
    const pubEventAfter = await getEvent(slug);
    expect(pubEventAfter.event.coHosts.some((ch) => ch.handle === creator.handle)).toBe(false);
  });

  it("7. Commerce Velocity Guard (429 COMMERCE_VELOCITY_BLOCKED + durable AuditLog + Threat Radar 13th tile) & Revenue P&L V2 (.SVG XSS-safe + 10 origins) + /pricing catalog", async () => {
    for (let i = 0; i < 4; i++) {
      await sendCreatorSupportTip(velocityBuyer, creator.handle!, {
        grossMinor: 50000, // €500 max tip -> 4 x €500 = €2,000/24h
        paymentSource: "USER_WALLET",
        message: `Velocity warm-up ${i + 1}`,
        isPublic: false,
      });
    }
    await expect(
      sendCreatorSupportTip(velocityBuyer, creator.handle!, {
        grossMinor: 1000,
        paymentSource: "USER_WALLET",
        message: "Should trip velocity guard",
        isPublic: false,
      }),
    ).rejects.toMatchObject({ code: "COMMERCE_VELOCITY_BLOCKED", status: 429 });

    // Verify durable AuditLog persisted OUTSIDE rolled-back tx
    const velAudit = await db.auditLog.findFirst({
      where: {
        actorId: velocityBuyer.id,
        action: "COMMERCE_VELOCITY_BLOCKED",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(velAudit).toBeTruthy();

    // Verify Threat Radar 13th tile surfaces commerceVelocityBlocks >= 1
    const radar = await getAdminThreatRadar(admin1, "24h");
    expect(radar.summary.commerceVelocityBlocks).toBeGreaterThanOrEqual(1);

    // Verify Admin Revenue P&L V2 includes Pass 29 origins + XSS-safe SVG chart export
    const pnlSigned = (await getAdminRevenuePnlReport(admin1, admin1Token, "signed")) as {
      envelope: {
        payload: {
          origins: { kind: string; amountMinor: string }[];
        };
      };
    };
    const originKinds = pnlSigned.envelope.payload.origins.map((o) => o.kind);
    expect(originKinds).toEqual(
      expect.arrayContaining([
        "SAAS_SUBSCRIPTION_FEE",
        "CREATOR_PRO_SUBSCRIPTION_FEE",
        "DEAL_ESCROW_FEE",
        "CREATOR_SPOTLIGHT_FEE",
        "KYB_VERIFICATION_FEE",
        "CREATOR_STORE_SALE",
        "CREATOR_SUPPORT_TIP",
      ]),
    );

    const pnlSvg = (await getAdminRevenuePnlReport(admin1, admin1Token, "svg")) as {
      svg: string;
      watermarkCode: string;
    };
    expect(pnlSvg.svg).toContain("<svg");
    expect(pnlSvg.svg).not.toMatch(/<script/i);
    expect(pnlSvg.svg).not.toMatch(/onload=/i);
    expect(pnlSvg.watermarkCode).toMatch(/^FWM-/);

    // Verify public /pricing catalog (zero PII, exact fees)
    const pricing = await getPublicPricingOverview();
    const creatorProPlan = pricing.creatorPlans.find((p) => p.code === "CREATOR_PRO");
    expect(creatorProPlan?.monthlyFeeMinor).toBe("1900");
    expect(creatorProPlan?.annualFeeMinor).toBe("19000");
    expect(pricing.addOns.dealEscrowFeeBps).toBe(800);
    expect(pricing.addOns.kybVerificationFeeMinor).toBe("9900");
  });

  it("8. GDPR Art. 17 Active Escrow Block (409 ACTIVE_ESCROW_EXISTS) + GDPR Art. 20 47-Collection Parity + Zero-Sum Global Ledger Invariant", async () => {
    await updateCreatorSubscription(gdprSubject, {
      planCode: "CREATOR_PRO",
      billingCycle: "MONTHLY",
      paymentSource: "USER_WALLET",
    });
    await createCreatorStorePromoCode(gdprSubject, {
      code: `GD${runHex.slice(0, 6).toUpperCase()}`,
      discountType: "PERCENT",
      discountValue: 10,
      maxUses: 5,
    });
    const gdprInq = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "GDPR Brand",
        contactEmail: `gdpr_${runHex}@brand.example`,
        budgetRange: "UNDER_500",
        network: "YouTube",
        message: "GDPR Art 17 active escrow guard check",
      },
      TEST_IP,
    );
    const gdprAg = await upsertInquiryAgreement(creator, gdprInq.id, {
      title: "GDPR Escrow Guard",
      deliverablesSummary: "1 video review with #publicité disclosure.",
      compensationLabel: "€50",
      timelineLabel: "7 days",
      usageRightsLabel: "Organic 30 days",
    });
    const signed = await creatorSignInquiryAgreement(creator, gdprInq.id);
    await brandCounterSignAgreement(
      {
        token: signed.brandCounterSignToken,
        signerName: "GDPR Signer",
        signerEmail: `gdpr_${runHex}@brand.example`,
        confirmTerms: true,
      },
      TEST_IP,
    );
    const activeEscrow = await fundPartnershipEscrow(gdprSubject, gdprAg.id, { grossMinor: 5000 });

    // GDPR Art. 17 MUST block erasure while active Deal Room escrow exists!
    await expect(
      anonymizeUserAccount(gdprSubject, undefined, {
        password: PASS_1,
        confirmation: "ANONYMIZE_MY_ACCOUNT",
      }),
    ).rejects.toMatchObject({
      code: "ACTIVE_ESCROW_EXISTS",
      status: 409,
    });

    // Refund escrow cleanly, then verify GDPR Art. 20 exports all 47 collections
    await settlePartnershipEscrow(gdprSubject, activeEscrow.id, {
      action: "REFUND",
      reason: "Closing escrow before account erasure",
    });

    const exported = (await exportUserGdprData(gdprSubject)) as {
      integrity: { schema: string; recordCounts: Record<string, number> };
    };
    expect(exported.integrity.schema).toBe("ruvora.gdpr_export.v2");
    expect(Object.keys(exported.integrity.recordCounts)).toHaveLength(47);
    expect(exported.integrity.recordCounts.creatorSubscriptions).toBe(1);
    expect(exported.integrity.recordCounts.partnershipEscrows).toBe(1);
    expect(exported.integrity.recordCounts.storePromoCodes).toBe(1);

    // Anonymize now succeeds while preserving immutable ledger zero-sum invariant
    await anonymizeUserAccount(gdprSubject, undefined, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });

    const promoAfter = await db.storePromoCode.findMany({ where: { creatorId: gdprSubject.id } });
    expect(promoAfter.every((p) => p.active === false)).toBe(true);

    const globalSum = await db.ledgerEntry.aggregate({ _sum: { amountMinor: true } });
    expect(globalSum._sum.amountMinor ?? 0n).toBe(0n);
  });
});
