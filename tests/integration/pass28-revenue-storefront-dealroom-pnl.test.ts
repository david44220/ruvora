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
import { createEvent, listManagedEvents } from "@/server/events";
import { createCampaignShareReport, getPublicCampaignShareReport } from "@/server/campaign-reports";
import { submitBrandInquiry } from "@/server/brand-inquiries";
import { createCreatorShortlist } from "@/server/shortlists";
import { getExploreMarketplace, getPublicDeals } from "@/server/explore";
import { getAdmin } from "@/server/views";
import { toggleWithdrawalsCircuitBreaker } from "@/server/pass21";
import { createUserAlertRule, evaluateUserAlertRulesBatch } from "@/server/pass27";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  brandCounterSignAgreement,
  createCreatorStoreProduct,
  creatorSignInquiryAgreement,
  deleteCreatorStoreProduct,
  dispatchScheduledDigestsBatch,
  dryRunUserAlertRule,
  exportInquiryAgreementJson,
  exportStoreOrderReceipt,
  exportSupportTipReceipt,
  generateInquiryAgreementPdf,
  generateWorkspaceSubscriptionInvoicePdf,
  getAdminRevenuePnlReport,
  getInquiryAgreement,
  getPersonalDigestSchedule,
  getPublicCreatorStorefront,
  getWorkspaceSubscription,
  listActiveFeaturedCampaigns,
  listCreatorStoreManager,
  moderateCreatorSupportTip,
  precheckUgcDeliverable,
  purchaseCampaignFeaturedBoost,
  purchaseCampaignPriorityReview,
  purchaseCreatorStoreProduct,
  purchaseEventPriorityReview,
  sendCreatorSupportTip,
  updatePersonalDigestSchedule,
  updateWorkspaceDigestSchedule,
  updateWorkspaceSubscription,
  upsertInquiryAgreement,
} from "@/server/pass28";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const execFileAsync = promisify(execFile);
const runHex = randomUUID().replace(/-/g, "").slice(0, 8);
const runTag = `p28_${runHex}`;
const PASS_1 = "Pass28-UltraSafe-Alpha!2026";
const UA = "Vitest-Pass28-Suite/1.0";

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
  const dir = await mkdtemp(join(tmpdir(), "ruvora-p28-cli-"));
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

describe("Pass 28 integration: Legitimate Revenue Streams (SaaS, Featured Boost, Storefront 95/5, Support Tips 95/5, Priority Review), Deal Room Agreement, UGC Pre-Check, Revenue P&L, Alert Dry-Run, Digest Batch & GDPR 41-Collection Parity", () => {
  let creator!: User;
  let otherCreator!: User;
  let buyer!: User;
  let supporter!: User;
  let advertiser!: User;
  let quotaAdvertiser!: User;
  let gdprSubject!: User;
  let admin!: User;
  let adminToken = "";
  let adminNoMfaToken = "";
  const createdBoostIds: string[] = [];
  const createdBlockedDomain = `evil-${runHex}.example`;

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const now = new Date();

    const makeUser = (suffix: string, roles: Role[]) =>
      db.user.create({
        data: {
          email: `${runTag}_${suffix}@ruvora.test`,
          displayName: `Pass28 ${suffix}`,
          handle: `${runTag}_${suffix}`.slice(0, 28),
          passwordHash: hash1,
          roles,
          emailVerifiedAt: now,
          country: "FR",
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: now,
          brandInquiriesEnabled: true,
          isDemo: true,
        },
      });

    [creator, otherCreator, buyer, supporter, advertiser, quotaAdvertiser, gdprSubject, admin] =
      await Promise.all([
        makeUser("cre", ["USER", "CREATOR"]),
        makeUser("oth", ["USER", "CREATOR"]),
        makeUser("buy", ["USER"]),
        makeUser("sup", ["USER"]),
        makeUser("adv", ["USER", "ADVERTISER"]),
        makeUser("qadv", ["USER", "ADVERTISER"]),
        makeUser("gdpr", ["USER", "CREATOR", "ADVERTISER"]),
        makeUser("adm", ["USER", "ADMIN"]),
      ]);

    // Enroll MFA for admin so fresh-MFA endpoints succeed
    const admSession = await atomic((tx) => createSession(tx, admin.id, { userAgent: UA }));
    adminToken = admSession.token;
    const enrolled = await beginMfaEnrollment(admin, adminToken, { password: PASS_1 });
    await confirmMfaEnrollment(admin, adminToken, {
      enrollmentId: enrolled.enrollmentId,
      code: totpCode(enrolled.secret),
    });
    admin = await db.user.findUniqueOrThrow({ where: { id: admin.id } });

    const staleSession = await atomic((tx) => createSession(tx, admin.id, { userAgent: UA }));
    adminNoMfaToken = staleSession.token;

    // Seed balances for advertiser, quotaAdvertiser, buyer, supporter & gdprSubject
    await atomic(async (tx) => {
      const cash = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const advAcc = await account(tx, `advertiser:${advertiser.id}`, "ADVERTISER_AVAILABLE", {
        userId: advertiser.id,
      });
      const qAdvAcc = await account(
        tx,
        `advertiser:${quotaAdvertiser.id}`,
        "ADVERTISER_AVAILABLE",
        {
          userId: quotaAdvertiser.id,
        },
      );
      const gdprAdvAcc = await account(tx, `advertiser:${gdprSubject.id}`, "ADVERTISER_AVAILABLE", {
        userId: gdprSubject.id,
      });
      const buyAcc = await account(tx, `user:${buyer.id}`, "USER_PAYABLE", { userId: buyer.id });
      const supAcc = await account(tx, `user:${supporter.id}`, "USER_PAYABLE", {
        userId: supporter.id,
      });
      const gdprUserAcc = await account(tx, `user:${gdprSubject.id}`, "USER_PAYABLE", {
        userId: gdprSubject.id,
      });

      await postLedger(tx, {
        key: `p28-seed-funds-${runTag}`,
        kind: "DEMO_DEPOSIT",
        referenceId: runTag,
        description: "Pass 28 integration initial funding",
        isDemo: true,
        entries: [
          { accountId: cash.id, amountMinor: -800_000n },
          { accountId: advAcc.id, amountMinor: 400_000n },
          { accountId: qAdvAcc.id, amountMinor: 100_000n },
          { accountId: gdprAdvAcc.id, amountMinor: 100_000n },
          { accountId: buyAcc.id, amountMinor: 80_000n },
          { accountId: supAcc.id, amountMinor: 60_000n },
          { accountId: gdprUserAcc.id, amountMinor: 60_000n },
        ],
      });
    });

    await db.blockedDomain.create({
      data: {
        domain: createdBlockedDomain,
        reason: "Pass 28 integration blocked domain check",
        createdById: admin.id,
      },
    });
  });

  afterAll(async () => {
    if (createdBoostIds.length > 0) {
      await db.campaignFeaturedBoost.updateMany({
        where: { id: { in: createdBoostIds } },
        data: { status: "EXPIRED", endsAt: new Date(Date.now() - 1000) },
      });
    }
    await db.blockedDomain.deleteMany({ where: { domain: createdBlockedDomain } });
    await db.userAlertRule.deleteMany({
      where: { userId: { in: [creator.id, advertiser.id, gdprSubject.id] } },
    });
  });

  it("1. Advertiser/Agency SaaS Plans: FREE->PRO->AGENCY delta billing, idempotency, white-label /reports/[token], watermarked PDF invoice & dynamic shortlist quotas (0 RU)", async () => {
    const ruBefore = await db.rewardUnit.count({ where: { userId: advertiser.id } });
    const initial = await getWorkspaceSubscription(advertiser);
    expect(initial.planCode).toBe("FREE");
    expect(initial.quotas.maxWorkspaceSeats).toBe(3);
    expect(initial.quotas.maxAlertRules).toBe(15);
    expect(initial.quotas.maxShortlists).toBe(5);
    expect(initial.quotas.whiteLabelEnabled).toBe(false);

    // Upgrade FREE -> PRO (€49 = 4900n)
    const pro = await updateWorkspaceSubscription(advertiser, undefined, { planCode: "PRO" });
    expect(pro.planCode).toBe("PRO");
    expect(pro.chargedMinor).toBe("4900");
    expect(pro.lastLedgerTransactionId).toBeTruthy();
    await assertTxZeroSum(pro.lastLedgerTransactionId!, "SAAS_SUBSCRIPTION_FEE");

    // Re-applying PRO in same YYYY-MM period charges 0n (idempotent)
    const proAgain = await updateWorkspaceSubscription(advertiser, undefined, { planCode: "PRO" });
    expect(proAgain.chargedMinor).toBe("0");

    // Upgrade PRO -> AGENCY (€149 = 14900n) charges exact delta €100 = 10000n
    const agency = await updateWorkspaceSubscription(advertiser, undefined, {
      planCode: "AGENCY",
      brandLabel: "Atelier Helios Agency",
      brandAccentHex: "#d4a259",
    });
    expect(agency.planCode).toBe("AGENCY");
    expect(agency.chargedMinor).toBe("10000");
    expect(agency.brandLabel).toBe("Atelier Helios Agency");
    expect(agency.brandAccentHex).toBe("#d4a259");
    expect(agency.quotas.whiteLabelEnabled).toBe(true);
    await assertTxZeroSum(agency.lastLedgerTransactionId!, "SAAS_SUBSCRIPTION_FEE");

    // Zero RU minted by SaaS fees
    const ruAfter = await db.rewardUnit.count({ where: { userId: advertiser.id } });
    expect(ruAfter).toBe(ruBefore);

    // Agency white-label propagates cleanly onto /reports/[token]
    const camp = await createCampaign(advertiser, {
      name: `P28 WhiteLabel Camp ${runTag}`,
      objective: "CLICK",
      destinationUrl: "https://example.com/p28-wl",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 3600_000).toISOString(),
      endAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    });
    await fundCampaign(advertiser, camp.campaign.id, {
      amountMinor: "10000",
      idempotencyKey: `wl-fund-${runTag}`,
    });
    await db.campaign.update({ where: { id: camp.campaign.id }, data: { state: "ACTIVE" } });

    const share = await createCampaignShareReport(advertiser, {
      campaignId: camp.campaign.id,
      label: "Client Agency Q4",
      includeBudget: true,
    });
    const pubReport = await getPublicCampaignShareReport(share.token);
    expect(pubReport.whiteLabel?.brandLabel).toBe("Atelier Helios Agency");
    expect(pubReport.whiteLabel?.brandAccentHex).toBe("#d4a259");

    // Watermarked %PDF-1.4 SaaS Invoice
    const pdf = await generateWorkspaceSubscriptionInvoicePdf(advertiser);
    expect(pdf.buffer.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf.watermarkCode).toMatch(/^FWM-/);
    const pdfText = pdf.buffer.toString("latin1");
    expect(pdfText).toContain("SAAS SUBSCRIPTION INVOICE");
    expect(pdfText).toContain("AGENCY");
    expect(pdfText).toContain("0 RU");

    // Travel Lock blocks SaaS changes with 403
    await db.user.update({
      where: { id: advertiser.id },
      data: { travelLockUntil: new Date(Date.now() + 48 * 3600_000) },
    });
    await expect(
      updateWorkspaceSubscription(advertiser, undefined, { planCode: "FREE" }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });
    await db.user.update({ where: { id: advertiser.id }, data: { travelLockUntil: null } });

    // Dynamic Shortlist Quota enforcement: FREE = 5 max -> 6th blocked (409), PRO unlocks 6th
    for (let i = 1; i <= 5; i++) {
      await createCreatorShortlist(quotaAdvertiser, { name: `Quota List ${i}` });
    }
    await expect(
      createCreatorShortlist(quotaAdvertiser, { name: "Quota List 6 Blocked" }),
    ).rejects.toMatchObject({ code: "SHORTLIST_LIMIT_REACHED", status: 409 });

    await updateWorkspaceSubscription(quotaAdvertiser, undefined, { planCode: "PRO" });
    const list6 = await createCreatorShortlist(quotaAdvertiser, { name: "Quota List 6 Unlocked" });
    expect(list6.shortlist.id).toBeTruthy();
  });

  it("2. Featured Placement Boost: 7d/14d billing, strict 3-slot platform cap (409 FEATURED_SLOTS_FULL), 0 RU & /explore + /deals prioritization", async () => {
    await db.campaignFeaturedBoost.updateMany({
      where: { status: "ACTIVE" },
      data: { status: "EXPIRED", endsAt: new Date(Date.now() - 1000) },
    });

    const campIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const c = await createCampaign(advertiser, {
        name: `P28 Boost Camp ${i} ${runTag}`,
        objective: "CLICK",
        destinationUrl: `https://example.com/p28-boost-${i}`,
        budgetMinor: "10000",
        dailyBudgetMinor: "5000",
        unitCostMinor: "100",
        startAt: new Date(Date.now() - 3600_000).toISOString(),
        endAt: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      });
      await fundCampaign(advertiser, c.campaign.id, {
        amountMinor: "10000",
        idempotencyKey: `boost-fund-${i}-${runTag}`,
      });
      await db.campaign.update({ where: { id: c.campaign.id }, data: { state: "ACTIVE" } });
      campIds.push(c.campaign.id);
    }

    // Attach an active promo code to campIds[0] so /deals includes it and sorts it first
    await db.promoCode.create({
      data: {
        code: `P28BOOST${runHex.slice(0, 4).toUpperCase()}`,
        campaignId: campIds[0]!,
        creatorId: creator.id,
        discountLabel: "-15% Boost Test",
        active: true,
      },
    });

    const ruBefore = await db.rewardUnit.count({ where: { userId: advertiser.id } });
    const b1 = await purchaseCampaignFeaturedBoost(advertiser, campIds[0]!, { durationDays: 7 });
    expect(b1.feeMinor).toBe("2900");
    await assertTxZeroSum(b1.ledgerTransactionId, "FEATURED_PLACEMENT_FEE");
    createdBoostIds.push(b1.id);

    // Duplicate boost on same campaign blocked with 409
    await expect(
      purchaseCampaignFeaturedBoost(advertiser, campIds[0]!, { durationDays: 14 }),
    ).rejects.toMatchObject({ code: "CAMPAIGN_ALREADY_FEATURED", status: 409 });

    const b2 = await purchaseCampaignFeaturedBoost(advertiser, campIds[1]!, { durationDays: 14 });
    expect(b2.feeMinor).toBe("4900");
    await assertTxZeroSum(b2.ledgerTransactionId, "FEATURED_PLACEMENT_FEE");
    createdBoostIds.push(b2.id);

    const b3 = await purchaseCampaignFeaturedBoost(advertiser, campIds[2]!, { durationDays: 7 });
    createdBoostIds.push(b3.id);

    // 4th simultaneous boost MUST be rejected by strict 3-slot platform cap
    await expect(
      purchaseCampaignFeaturedBoost(advertiser, campIds[3]!, { durationDays: 7 }),
    ).rejects.toMatchObject({ code: "FEATURED_SLOTS_FULL", status: 409 });

    const ruAfter = await db.rewardUnit.count({ where: { userId: advertiser.id } });
    expect(ruAfter).toBe(ruBefore);

    const activeList = await listActiveFeaturedCampaigns();
    expect(activeList.slotsUsed).toBe(3);
    expect(activeList.slotsRemaining).toBe(0);

    // /explore & /deals sort featured campaigns first and expose featured=true
    const explore = await getExploreMarketplace({});
    expect(explore.campaigns[0]?.featured).toBe(true);
    expect(explore.campaigns[0]?.featuredEndsAt).toBeTruthy();

    const deals = await getPublicDeals({});
    expect(deals.deals[0]?.featured).toBe(true);
  });

  it("3. Creator Digital Storefront: Zero-SSRF/IDN/BlockedDomain validation, 95/5 EUR split (0 RU), anti-self-purchase, Travel Lock, Circuit Breaker & Ed25519 CLI receipt verification", async () => {
    await expect(
      createCreatorStoreProduct(creator, {
        title: "SSRF Attempt",
        kind: "DIGITAL_LINK",
        priceMinor: 1000,
        deliveryUrl: "https://127.0.0.1/internal-secret",
      }),
    ).rejects.toMatchObject({ code: "INVALID_URL", status: 422 });

    await expect(
      createCreatorStoreProduct(creator, {
        title: "IDN Homoglyph Attempt",
        kind: "DIGITAL_LINK",
        priceMinor: 1000,
        deliveryUrl: "https://раypal.com/download",
      }),
    ).rejects.toMatchObject({ code: "INVALID_URL", status: 422 });

    await expect(
      createCreatorStoreProduct(creator, {
        title: "Blocked Domain Attempt",
        kind: "DIGITAL_LINK",
        priceMinor: 1000,
        deliveryUrl: `https://${createdBlockedDomain}/kit`,
      }),
    ).rejects.toMatchObject({ code: "DOMAIN_BLOCKED_BY_POLICY", status: 422 });

    // Valid product creation
    const product = await createCreatorStoreProduct(creator, {
      title: `Cinema LUT Pack ${runTag}`,
      description: "12 calibrated LUTs for warm obsidian grading.",
      kind: "DIGITAL_LINK",
      priceMinor: 2500,
      deliveryUrl: "https://example.com/ruvora-lut-pack-v28",
    });
    expect(product.priceMinor).toBe("2500");

    // Anonymous / non-buyer storefront MUST NOT leak deliveryUrl
    const pubBefore = await getPublicCreatorStorefront(creator.handle!, null);
    const pubItemBefore = pubBefore.products.find((p) => p.id === product.id);
    expect(pubItemBefore?.deliveryUrl).toBeNull();

    // Anti-self-purchase strictly enforced (400 SELF_PURCHASE_FORBIDDEN)
    await expect(
      purchaseCreatorStoreProduct(creator, product.id, { paymentSource: "USER_WALLET" }),
    ).rejects.toMatchObject({ code: "SELF_PURCHASE_FORBIDDEN", status: 400 });

    // Buyer completes purchase -> exact 95/5 split, SUM=0, 0 RU
    const ruBefore = await db.rewardUnit.count({
      where: { userId: { in: [buyer.id, creator.id] } },
    });
    const order = await purchaseCreatorStoreProduct(buyer, product.id, {
      paymentSource: "USER_WALLET",
      buyerNote: "Excited to try these LUTs!",
    });
    expect(order.grossMinor).toBe("2500");
    expect(order.platformFeeMinor).toBe("125");
    expect(order.creatorNetMinor).toBe("2375");
    expect(order.deliveryUrl).toBe("https://example.com/ruvora-lut-pack-v28");
    await assertTxZeroSum(order.ledgerTransactionId, "CREATOR_STORE_SALE");

    const ruAfter = await db.rewardUnit.count({
      where: { userId: { in: [buyer.id, creator.id] } },
    });
    expect(ruAfter).toBe(ruBefore);

    // Public storefront reveals deliveryUrl to buyer, keeps null for supporter
    const pubBuyer = await getPublicCreatorStorefront(creator.handle!, buyer);
    expect(pubBuyer.products.find((p) => p.id === product.id)?.deliveryUrl).toBe(
      "https://example.com/ruvora-lut-pack-v28",
    );
    const pubOther = await getPublicCreatorStorefront(creator.handle!, supporter);
    expect(pubOther.products.find((p) => p.id === product.id)?.deliveryUrl).toBeNull();

    // Anti-IDOR on receipt export
    await expect(exportStoreOrderReceipt(supporter, order.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Export Ed25519 Commerce Receipt (20th schema) & verify via CLI --pin
    const receipt = await exportStoreOrderReceipt(buyer, order.id);
    expect(receipt.watermarkCode).toMatch(/^FWM-/);
    expect(receipt.envelope.schema).toBe("ruvora.commerce_receipt.v1");
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(receipt.envelope.payload),
        receipt.envelope.signature,
      ),
    ).toBe(true);
    const inspected = inspectVerifiableJsonArtifact(JSON.stringify(receipt.envelope));
    expect(inspected.kind).toBe("COMMERCE_RECEIPT_V1");
    await verifyEnvelopeWithCli(receipt.envelope);

    // Travel Lock blocks purchase
    await db.user.update({
      where: { id: supporter.id },
      data: { travelLockUntil: new Date(Date.now() + 24 * 3600_000) },
    });
    await expect(
      purchaseCreatorStoreProduct(supporter, product.id, { paymentSource: "USER_WALLET" }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });
    await db.user.update({ where: { id: supporter.id }, data: { travelLockUntil: null } });

    // Global Circuit Breaker pauses commerce (503 COMMERCE_PAUSED), then restore
    await toggleWithdrawalsCircuitBreaker(admin, adminToken, {
      active: true,
      reason: "Pass 28 commerce pause test",
    });
    try {
      await expect(
        purchaseCreatorStoreProduct(supporter, product.id, { paymentSource: "USER_WALLET" }),
      ).rejects.toMatchObject({ code: "COMMERCE_PAUSED", status: 503 });
    } finally {
      await toggleWithdrawalsCircuitBreaker(admin, adminToken, {
        active: false,
        reason: "Pass 28 test restore",
      });
    }

    // Deleting a product that has completed orders archives it safely instead of hard-deleting
    const delRes = await deleteCreatorStoreProduct(creator, product.id);
    expect(delRes).toEqual({ deleted: false, archived: true });
    const manager = await listCreatorStoreManager(creator);
    expect(manager.totals.salesCount).toBeGreaterThanOrEqual(1);
  });

  it("4. Creator Direct Support / Tips: 95/5 EUR split (0 RU), anti-self-tip, creator moderation & signed receipt", async () => {
    await expect(
      sendCreatorSupportTip(creator, creator.handle!, {
        grossMinor: 500,
        paymentSource: "USER_WALLET",
      }),
    ).rejects.toMatchObject({ code: "SELF_PURCHASE_FORBIDDEN", status: 400 });

    const tip = await sendCreatorSupportTip(supporter, creator.handle!, {
      grossMinor: 1000,
      paymentSource: "USER_WALLET",
      message: "Keep creating amazing luxury visual guides!",
      isPublic: true,
    });
    expect(tip.grossMinor).toBe("1000");
    expect(tip.platformFeeMinor).toBe("50");
    expect(tip.creatorNetMinor).toBe("950");
    await assertTxZeroSum(tip.ledgerTransactionId, "CREATOR_SUPPORT_TIP");

    const pub1 = await getPublicCreatorStorefront(creator.handle!, null);
    expect(pub1.support.recentPublicTips.some((t) => t.id === tip.id)).toBe(true);

    // Creator hides tip from public wall while ledger remains untouched
    await moderateCreatorSupportTip(creator, tip.id, { hiddenByCreator: true });
    const pub2 = await getPublicCreatorStorefront(creator.handle!, null);
    expect(pub2.support.recentPublicTips.some((t) => t.id === tip.id)).toBe(false);

    // Export Ed25519 receipt for tip
    const receipt = await exportSupportTipReceipt(supporter, tip.id);
    expect(receipt.envelope.payload.commerceKind).toBe("CREATOR_SUPPORT_TIP");
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(receipt.envelope.payload),
        receipt.envelope.signature,
      ),
    ).toBe(true);
  });

  it("5. Priority Review Pass (€19, 0 RU): queues PENDING_REVIEW campaign & event first in Admin without relaxing moderation rules", async () => {
    const campPending = await createCampaign(advertiser, {
      name: `P28 Priority Camp ${runTag}`,
      objective: "CLICK",
      destinationUrl: "https://example.com/p28-prio-camp",
      budgetMinor: "10000",
      dailyBudgetMinor: "5000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() + 3600_000).toISOString(),
      endAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    });
    await db.campaign.update({
      where: { id: campPending.campaign.id },
      data: { state: "PENDING_REVIEW" },
    });

    const passCamp = await purchaseCampaignPriorityReview(advertiser, campPending.campaign.id);
    expect(passCamp.feeMinor).toBe("1900");
    await assertTxZeroSum(passCamp.ledgerTransactionId, "PRIORITY_REVIEW_FEE");

    // Duplicate priority review blocked (409)
    await expect(
      purchaseCampaignPriorityReview(advertiser, campPending.campaign.id),
    ).rejects.toMatchObject({ code: "PRIORITY_REVIEW_ALREADY_ACTIVE", status: 409 });

    // Create a PENDING_REVIEW event and purchase Priority Review Pass
    const evRes = await createEvent(advertiser, {
      slug: `p28-prio-ev-${runHex}`,
      localizedContent: {
        en: {
          title: `Pass 28 Priority Event ${runHex}`,
          description: "Priority review queue verification event.",
          rules: "Free entry. Validated points only; ties use earliest score.",
        },
        fr: {
          title: `Evenement Prioritaire Pass 28 ${runHex}`,
          description: "Evenement de verification de file prioritaire.",
          rules: "Entree gratuite. Points valides uniquement et departage stable.",
        },
      },
      configuration: {
        version: `p28-event-rules-${runHex}`,
        pointRules: { QUALIFIED_VIEW: 12 },
        maxPointsPerUserPerDay: 15,
        participantCap: 50,
        allowedCountries: ["FR"],
        milestones: [],
        rewardTiers: [
          { fromRank: 1, toRank: 1, shareBps: 6000 },
          { fromRank: 2, toRank: 3, shareBps: 4000 },
        ],
        ruBonusBudgetMicros: "0",
        unusedFunds: "RETURN_SPONSOR",
      },
      startAt: new Date(Date.now() + 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      prizeBudgetMinor: "20000",
      sponsor: "Pass 28 Sponsor",
      idempotencyKey: `p28-ev-create-${runHex}`,
    });
    await db.event.update({ where: { id: evRes.event.id }, data: { state: "PENDING_REVIEW" } });

    const passEv = await purchaseEventPriorityReview(advertiser, evRes.event.slug);
    expect(passEv.feeMinor).toBe("1900");
    await assertTxZeroSum(passEv.ledgerTransactionId, "PRIORITY_REVIEW_FEE");

    await expect(purchaseEventPriorityReview(advertiser, evRes.event.slug)).rejects.toMatchObject({
      code: "PRIORITY_REVIEW_ALREADY_ACTIVE",
      status: 409,
    });

    // Admin console shows priority campaign & event cleanly with priorityReviewAt set
    const adminView = await getAdmin(admin);
    const queuedCamp = adminView.campaigns.find((c) => c.id === campPending.campaign.id);
    expect(queuedCamp?.priorityReviewAt).toBeTruthy();

    const managedEvents = await listManagedEvents(admin);
    const queuedEv = managedEvents.events.find((e) => e.id === evRes.event.id);
    expect(queuedEv?.priorityReviewAt).toBeTruthy();
  });

  it("6. Deal Room Signed Collaboration Agreement (21st Schema): DRAFT->CREATOR_SIGNED->EXECUTED, single-use token burn, immutability, PDF & CLI verification", async () => {
    const inq = await submitBrandInquiry(
      creator.handle!,
      {
        brandName: "Maison Solaria",
        contactEmail: "partnerships@solaria.test",
        network: "Instagram + YouTube",
        budgetRange: "500_2000",
        message: "Looking for 2 vertical Reels and 3 Stories with tracked links.",
      },
      "127.0.0.1",
    );

    const draft = await upsertInquiryAgreement(creator, inq.id, {
      title: "Solaria Winter Launch",
      deliverablesSummary: "2 vertical Reels + 3 Stories with /go/ tracking link and #publicité.",
      compensationLabel: "€1,800 fixed + campaign RU",
      timelineLabel: "14 days from brief approval",
      usageRightsLabel: "Organic owned social channels — 90 days",
    });
    expect(draft.status).toBe("DRAFT");
    expect(draft.termsHashSha256).toMatch(/^[a-f0-9]{64}$/);

    // Anti-IDOR: another creator cannot view or sign
    await expect(getInquiryAgreement(otherCreator, inq.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(creatorSignInquiryAgreement(otherCreator, inq.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    const signed = await creatorSignInquiryAgreement(creator, inq.id);
    expect(signed.status).toBe("CREATOR_SIGNED");
    expect(signed.brandCounterSignToken.length).toBe(48);

    // Brand counter-signs via public one-time token
    const executed = await brandCounterSignAgreement(
      {
        token: signed.brandCounterSignToken,
        signerName: "Claire Moreau",
        signerEmail: "claire.moreau@solaria.test",
        confirmTerms: true,
      },
      "127.0.0.2",
    );
    expect(executed.status).toBe("EXECUTED");
    expect(executed.brandSignerEmailMask).toContain("@solaria.test");
    expect(executed.brandSignerEmailMask).not.toBe("claire.moreau@solaria.test");

    // Single-use token replay MUST fail with 404
    await expect(
      brandCounterSignAgreement(
        {
          token: signed.brandCounterSignToken,
          signerName: "Replay Attempt",
          signerEmail: "replay@solaria.test",
          confirmTerms: true,
        },
        "127.0.0.2",
      ),
    ).rejects.toMatchObject({ code: "INVALID_OR_EXPIRED_TOKEN", status: 404 });

    // Executed agreement is immutable (409)
    await expect(
      upsertInquiryAgreement(creator, inq.id, {
        title: "Tampered Title",
        deliverablesSummary: "Attempting to alter executed terms after signature.",
        compensationLabel: "€9,999",
        timelineLabel: "1 day",
        usageRightsLabel: "Perpetual",
      }),
    ).rejects.toMatchObject({ code: "AGREEMENT_ALREADY_EXECUTED", status: 409 });

    // Export signed JSON (21st schema) + PDF & verify via CLI --pin
    const exportedJson = await exportInquiryAgreementJson(creator, inq.id);
    expect(exportedJson.envelope.schema).toBe("ruvora.partnership_agreement.v1");
    const inspected = inspectVerifiableJsonArtifact(JSON.stringify(exportedJson.envelope));
    expect(inspected.kind).toBe("PARTNERSHIP_AGREEMENT_V1");
    await verifyEnvelopeWithCli(exportedJson.envelope);

    const pdf = await generateInquiryAgreementPdf(creator, inq.id);
    expect(pdf.buffer.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf.buffer.toString("latin1")).toContain("DEAL ROOM COLLABORATION AGREEMENT");
  });

  it("7. UGC Pre-Check (0 DB writes), Admin Revenue & Margin P&L Console (22nd Schema + CLI), Alert Dry-Run (0 DB writes) & Scheduled Digest Batch", async () => {
    const okCheck = await precheckUgcDeliverable(creator, {
      url: "https://www.youtube.com/watch?v=ruvora28demo",
      captionText:
        "Partenariat rémunéré #publicité — utilise le code MIRA20 via /go/mira-demo @mira",
      expectedPromoCode: "MIRA20",
      expectedTrackingSlug: "mira-demo",
      expectedCreatorHandle: "mira",
    });
    expect(okCheck.valid).toBe(true);
    expect(okCheck.score).toBe(100);
    expect(okCheck.detectedPlatform).toBe("YouTube");

    const ssrfCheck = await precheckUgcDeliverable(creator, {
      url: "http://169.254.169.254/latest/meta-data/",
    });
    expect(ssrfCheck.valid).toBe(false);

    const blockedCheck = await precheckUgcDeliverable(creator, {
      url: `https://${createdBlockedDomain}/reel/123`,
    });
    expect(blockedCheck.valid).toBe(false);

    // 7B. Admin Revenue & Margin P&L Console
    await expect(getAdminRevenuePnlReport(creator, undefined, "json")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
    await expect(getAdminRevenuePnlReport(admin, adminNoMfaToken, "signed")).rejects.toMatchObject({
      status: 403,
    });

    const pnlSigned = await getAdminRevenuePnlReport(admin, adminToken, "signed");
    expect(pnlSigned.format).toBe("signed");
    if (pnlSigned.format !== "signed") throw new Error("Expected signed format");
    expect(pnlSigned.watermarkCode).toMatch(/^FWM-/);
    expect(pnlSigned.envelope.schema).toBe("ruvora.revenue_pnl_report.v1");

    const origins = pnlSigned.envelope.payload.origins;
    const summedOrigins = origins.reduce((acc, o) => acc + BigInt(o.amountMinor), 0n);
    expect(summedOrigins.toString()).toBe(pnlSigned.envelope.payload.totalPlatformRevenueMinor);
    const kinds = new Set(origins.map((o) => o.kind));
    expect(kinds.has("SAAS_SUBSCRIPTION_FEE")).toBe(true);
    expect(kinds.has("FEATURED_PLACEMENT_FEE")).toBe(true);
    expect(kinds.has("CREATOR_STORE_SALE")).toBe(true);
    expect(kinds.has("CREATOR_SUPPORT_TIP")).toBe(true);
    expect(kinds.has("PRIORITY_REVIEW_FEE")).toBe(true);

    const inspectedPnl = inspectVerifiableJsonArtifact(JSON.stringify(pnlSigned.envelope));
    expect(inspectedPnl.kind).toBe("REVENUE_PNL_REPORT_V1");
    await verifyEnvelopeWithCli(pnlSigned.envelope);

    const pnlCsv = await getAdminRevenuePnlReport(admin, adminToken, "csv");
    expect(pnlCsv.format).toBe("csv");
    if (pnlCsv.format === "csv") {
      expect(pnlCsv.csv).toContain("TOTAL_PLATFORM_REVENUE");
      expect(pnlCsv.csv).toContain("GLOBAL_DISTRIBUTION_POOL_SEPARATE");
      expect(pnlCsv.watermarkCode).toMatch(/^FWM-/);
    }

    // 7C. Alert Rules V2 Dry-Run (0 DB writes, never consumes cooldown) + triggerCount
    const rule = await createUserAlertRule(creator, {
      name: `P28 DryRun Rule ${runTag}`,
      metric: "CONVERSIONS_7D_THRESHOLD",
      thresholdValue: 1,
      channel: "IN_APP",
    });
    const notifsBefore = await db.notification.count({
      where: { userId: creator.id, kind: "USER_ALERT_RULE_TRIGGERED" },
    });
    const dry = await dryRunUserAlertRule(creator, rule.id);
    expect(dry.dryRun).toBe(true);
    expect(dry.dbWrites).toBe(0);
    expect(dry.triggerCount).toBe(0);
    expect(dry.lastTriggeredAt).toBeNull();
    const notifsAfterDry = await db.notification.count({
      where: { userId: creator.id, kind: "USER_ALERT_RULE_TRIGGERED" },
    });
    expect(notifsAfterDry).toBe(notifsBefore);

    // 7D. Recurring Weekly Digest Schedule & Worker Batch (7-day throttle)
    const sched0 = await getPersonalDigestSchedule(creator);
    expect(sched0.enabled).toBe(false);
    await updatePersonalDigestSchedule(creator, { enabled: true });
    await updateWorkspaceDigestSchedule(advertiser, undefined, { enabled: true });

    const t0 = new Date();
    const batch1 = await dispatchScheduledDigestsBatch(t0);
    expect(batch1.personalDispatched).toBeGreaterThanOrEqual(1);
    expect(batch1.workspaceDispatched).toBeGreaterThanOrEqual(1);

    const creatorAfter1 = await db.user.findUniqueOrThrow({
      where: { id: creator.id },
      select: { lastWeeklyBriefSentAt: true },
    });
    expect(creatorAfter1.lastWeeklyBriefSentAt?.getTime()).toBe(t0.getTime());

    const t2d = new Date(t0.getTime() + 2 * 86_400_000);
    await dispatchScheduledDigestsBatch(t2d);
    const creatorAfter2 = await db.user.findUniqueOrThrow({
      where: { id: creator.id },
      select: { lastWeeklyBriefSentAt: true },
    });
    expect(creatorAfter2.lastWeeklyBriefSentAt?.getTime()).toBe(t0.getTime());

    const t8d = new Date(t0.getTime() + 8 * 86_400_000);
    await dispatchScheduledDigestsBatch(t8d);
    const creatorAfter3 = await db.user.findUniqueOrThrow({
      where: { id: creator.id },
      select: { lastWeeklyBriefSentAt: true },
    });
    expect(creatorAfter3.lastWeeklyBriefSentAt?.getTime()).toBe(t8d.getTime());

    await updatePersonalDigestSchedule(creator, { enabled: false });
    await updateWorkspaceDigestSchedule(advertiser, undefined, { enabled: false });

    const alertEval = await evaluateUserAlertRulesBatch(t0);
    expect(alertEval.evaluated).toBeGreaterThanOrEqual(1);
  });

  it("8. GDPR Art. 20 (41 collections) & Art. 17 scrubbing cover all Pass 28 models while preserving immutable ledger & order amounts", async () => {
    await updateWorkspaceSubscription(gdprSubject, undefined, {
      planCode: "AGENCY",
      brandLabel: "GDPR Secret Agency Brand",
      brandAccentHex: "#aabbcc",
    });
    const gdprProd = await createCreatorStoreProduct(gdprSubject, {
      title: "GDPR Secret Kit",
      description: "Private personal notes inside product",
      kind: "DIGITAL_LINK",
      priceMinor: 1500,
      deliveryUrl: "https://example.com/gdpr-secret-delivery",
    });
    const gdprOrder = await purchaseCreatorStoreProduct(buyer, gdprProd.id, {
      paymentSource: "USER_WALLET",
      buyerNote: "Buyer note on gdprSubject product",
    });
    const gdprTip = await sendCreatorSupportTip(gdprSubject, creator.handle!, {
      grossMinor: 500,
      paymentSource: "USER_WALLET",
      message: "GDPR personal tip message to scrub",
      isPublic: true,
    });
    const gdprInq = await submitBrandInquiry(
      gdprSubject.handle!,
      {
        brandName: "GDPR Brand",
        contactEmail: "brand@gdpr.test",
        network: "TikTok",
        budgetRange: "UNDER_500",
        message: "Collaboration inquiry for GDPR test.",
      },
      "127.0.0.3",
    );
    await upsertInquiryAgreement(gdprSubject, gdprInq.id, {
      title: "GDPR Agreement",
      deliverablesSummary: "1 TikTok video with tracking link and legal disclosure.",
      compensationLabel: "€500 fixed",
      timelineLabel: "7 days",
      usageRightsLabel: "Organic 30 days",
    });
    await updatePersonalDigestSchedule(gdprSubject, { enabled: true });

    const exported = (await exportUserGdprData(gdprSubject)) as unknown as {
      integrity: {
        schema: string;
        recordCounts: Record<string, number>;
      };
      workspaceSubscriptions: unknown[];
      storeProducts: unknown[];
      storeOrders: unknown[];
      supportTips: unknown[];
      partnershipAgreements: unknown[];
    };

    expect(exported.integrity.schema).toBe("ruvora.gdpr_export.v2");
    expect(Object.keys(exported.integrity.recordCounts)).toHaveLength(58);
    expect(exported.integrity.recordCounts.workspaceSubscriptions).toBe(1);
    expect(exported.integrity.recordCounts.storeProducts).toBe(1);
    expect(exported.integrity.recordCounts.storeOrders).toBe(1);
    expect(exported.integrity.recordCounts.supportTips).toBe(1);
    expect(exported.integrity.recordCounts.partnershipAgreements).toBe(1);

    await anonymizeUserAccount(gdprSubject, undefined, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });

    const [subAfter, prodAfter, orderAfter, tipAfter, agreementsLeft, userAfter] =
      await Promise.all([
        db.workspaceSubscription.findUnique({ where: { ownerId: gdprSubject.id } }),
        db.creatorStoreProduct.findUnique({ where: { id: gdprProd.id } }),
        db.creatorStoreOrder.findUnique({ where: { id: gdprOrder.id } }),
        db.creatorSupportTip.findUnique({ where: { id: gdprTip.id } }),
        db.partnershipAgreement.count({ where: { creatorId: gdprSubject.id } }),
        db.user.findUniqueOrThrow({ where: { id: gdprSubject.id } }),
      ]);

    expect(subAfter?.brandLabel).toBe("");
    expect(subAfter?.status).toBe("CANCELLED");
    expect(prodAfter?.active).toBe(false);
    expect(prodAfter?.deliveryUrl).toBeNull();
    expect(prodAfter?.description).toBe("");
    expect(orderAfter?.grossMinor).toBe(1500n);
    expect(tipAfter?.message).toBe("");
    expect(tipAfter?.isPublic).toBe(false);
    expect(tipAfter?.grossMinor).toBe(500n);
    expect(agreementsLeft).toBe(0);
    expect(userAfter.weeklyBriefDigestEnabled).toBe(false);
    expect(userAfter.workspaceWeeklyDigestEnabled).toBe(false);
  });
});
