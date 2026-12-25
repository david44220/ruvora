import "dotenv/config";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "@/server/db";
import { activeRules, DEVELOPMENT_RULES } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import { changePassword, login, register, sessionFromToken } from "@/server/auth";
import { requestPayout } from "@/server/payouts";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  developmentMailbox,
  redeemPasswordReset,
  requestEmailVerification,
  requestPasswordReset,
} from "@/server/security/email";
import {
  addSavedPayoutDestination,
  cancelPendingGuardRelaxation,
  clearAntiPhishingPhrase,
  createWatchOnlyViewKey,
  exportLedgerEntryMerkleProof,
  getAntiPhishingStatus,
  getOrCreatePublicMerkleCheckpoint,
  getWithdrawalGuard,
  listSavedPayoutDestinations,
  listWatchOnlyViewKeys,
  revokeSavedPayoutDestination,
  revokeWatchOnlyViewKey,
  setAntiPhishingPhrase,
  updateSessionPolicy,
  updateWithdrawalGuard,
  userAgentDigest,
} from "@/server/pass22";
import { GET as getViewKeyPortfolioRoute } from "@/app/api/v1/view-key/portfolio/route";
import { verifyCanonicalPayloadEd25519 } from "@/server/security/ed25519";
import { canonicalizeJson } from "@/lib/pass18";
import { verifyMerkleInclusionProofWebCrypto } from "@/lib/pass22";

const runTag = `p22_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
const PASS_1 = "P22-Vault!Alpha#9011";
const PASS_2 = "P22-Vault!Bravo#9022";
const PASS_3 = "P22-Vault!Charl#9033";
const PASS_4 = "P22-Vault!Delta#9044";
const PASS_5 = "P22-Vault!Echo!#9055";
const PASS_6 = "P22-Vault!Foxtr#9066";
const UA_PRIMARY = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) RuvoraTest/1.0";
const UA_ATTACKER = "curl/8.5.0 HijackedClient/9.9";

describe("Pass 22 Integration (PostgreSQL + Security Attacks): Anti-Phishing, 5-Pwd HMAC History, Session Concurrency/UA Binding, Withdrawal Guard 24h Ratchet, Saved Destinations Quarantine, RFC-6962 Chained Merkle Proofs, Watch-Only View Keys & GDPR", () => {
  let primaryUser!: User;
  let primaryToken = "";
  let otherUser!: User;
  let primaryLedgerEntryId = "";

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require isolated *_test DATABASE_URL, got: ${url}`);
    }
    await atomic(async (tx) => {
      const existingActive = await tx.economicRule.findFirst({ where: { active: true } });
      if (!existingActive) {
        await tx.economicRule.create({
          data: { version: `p22-${runTag}`, config: jsonValue(DEVELOPMENT_RULES), active: true },
        });
      }
    });
    await activeRules(db);

    const reg1 = await register(
      {
        email: `p22-primary-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "Pass22 Primary",
        role: "CREATOR",
        locale: "fr",
      },
      "127.0.0.10",
      UA_PRIMARY,
    );
    primaryToken = reg1.session.token;
    primaryUser = await db.user.update({
      where: { id: reg1.user.id },
      data: {
        emailVerifiedAt: new Date(),
        kycStatus: "VERIFIED",
        handle: `p22prim${runTag.replace(/[^a-z0-9]/gi, "").slice(-10)}`,
      },
    });

    const reg2 = await register(
      {
        email: `p22-other-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "Pass22 Other",
        role: "USER",
        locale: "en",
      },
      "127.0.0.11",
      UA_PRIMARY,
    );
    otherUser = await db.user.findUniqueOrThrow({ where: { id: reg2.user.id } });

    // Credit primaryUser with 200.00 EUR via exact zero-sum double-entry ledger
    const txRes = await atomic(async (tx) => {
      const ext = await account(tx, `ext:p22:${runTag}`, "CASH_CLEARING");
      const userAcc = await account(tx, `user:${primaryUser.id}`, "USER_PAYABLE", {
        userId: primaryUser.id,
      });
      return postLedger(tx, {
        key: `p22-seed:${runTag}`,
        kind: "DISTRIBUTION_PAYOUT",
        referenceId: `p22-seed:${runTag}`,
        description: "Pass 22 integration seed balance",
        isDemo: true,
        entries: [
          { accountId: ext.id, amountMinor: -20_000n },
          { accountId: userAcc.id, amountMinor: 20_000n },
        ],
      });
    });
    const entry = await db.ledgerEntry.findFirstOrThrow({
      where: { transactionId: txRes.id, accountId: `user:${primaryUser.id}` },
    });
    primaryLedgerEntryId = entry.id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("#1 encrypts personal Anti-Phishing Phrase (AES-256-GCM ap1:) and embeds it into security emails", async () => {
    const secretPhrase = "Comete Obsidienne 2026";
    // Wrong password rejected fail-closed
    await expect(
      setAntiPhishingPhrase(primaryUser, {
        phrase: secretPhrase,
        currentPassword: "WrongPassword!9999",
      }),
    ).rejects.toThrow();

    const saved = await setAntiPhishingPhrase(primaryUser, {
      phrase: secretPhrase,
      currentPassword: PASS_1,
    });
    expect(saved.configured).toBe(true);
    expect(saved.maskedPreview).not.toBe(secretPhrase);

    // Stored strictly encrypted with ap1: prefix (zero plaintext in DB)
    const rawUser = await db.user.findUniqueOrThrow({ where: { id: primaryUser.id } });
    expect(rawUser.antiPhishingCiphertext?.startsWith("ap1:")).toBe(true);
    expect(rawUser.antiPhishingCiphertext).not.toContain(secretPhrase);

    // Queue a security email -> must embed decrypted antiPhishingPhrase in MailOutbox encrypted payload
    await db.user.update({ where: { id: primaryUser.id }, data: { emailVerifiedAt: null } });
    await requestEmailVerification(rawUser);
    const mailbox = await developmentMailbox(rawUser);
    const verifyMsg = mailbox.messages.find((m) => m.message.template === "VERIFY_EMAIL");
    expect(verifyMsg?.message.variables.antiPhishingPhrase).toBe(secretPhrase);

    // Restore emailVerifiedAt & test clear
    await db.user.update({ where: { id: primaryUser.id }, data: { emailVerifiedAt: new Date() } });
    await clearAntiPhishingPhrase(rawUser, { currentPassword: PASS_1 });
    const clearedStatus = await getAntiPhishingStatus(primaryUser);
    expect(clearedStatus.configured).toBe(false);
    // Re-set for GDPR test later
    await setAntiPhishingPhrase(rawUser, { phrase: secretPhrase, currentPassword: PASS_1 });
  });

  it("#4 enforces 5-password HMAC-SHA256 reuse prevention across changePassword and password reset", async () => {
    // Dedicated user for password rotation so primaryUser stays clean
    const reg = await register(
      {
        email: `p22-pwdhist-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "PwdHist User",
        role: "USER",
        locale: "en",
      },
      "127.0.0.12",
      UA_PRIMARY,
    );
    let u = await db.user.findUniqueOrThrow({ where: { id: reg.user.id } });
    let tok = reg.session.token;

    // Raw password must NEVER appear in PasswordHistory
    const hist1 = await db.passwordHistory.findMany({ where: { userId: u.id } });
    expect(hist1).toHaveLength(1);
    expect(hist1[0]!.passwordDigest).not.toContain(PASS_1);

    // Rotate through PASS_2 -> PASS_3 -> PASS_4 -> PASS_5
    for (const [prev, next] of [
      [PASS_1, PASS_2],
      [PASS_2, PASS_3],
      [PASS_3, PASS_4],
      [PASS_4, PASS_5],
    ] as const) {
      await changePassword(u, tok, { currentPassword: prev, newPassword: next });
      u = await db.user.findUniqueOrThrow({ where: { id: u.id } });
      const relog = await login({ email: u.email, password: next }, "127.0.0.13", UA_PRIMARY);
      tok = relog.session.token;
    }

    // All 5 recent passwords (including PASS_1) must still be blocked
    await expect(
      changePassword(u, tok, { currentPassword: PASS_5, newPassword: PASS_1 }),
    ).rejects.toMatchObject({ code: "PASSWORD_RECENTLY_USED", status: 400 });

    // Password reset must ALSO block reusing PASS_3
    await requestPasswordReset({ email: u.email }, "127.0.0.14");
    const mailbox = await developmentMailbox(u);
    const resetMsg = mailbox.messages.find((m) => m.message.template === "RESET_PASSWORD");
    const resetUrl = resetMsg?.message.variables.url ?? "";
    const rawResetToken = resetUrl.split("token=")[1] ?? "";
    expect(rawResetToken.length).toBeGreaterThan(10);

    await expect(
      redeemPasswordReset({ token: rawResetToken, password: PASS_3 }),
    ).rejects.toMatchObject({ code: "PASSWORD_RECENTLY_USED", status: 400 });

    // Brand-new PASS_6 succeeds!
    const resetRes = await redeemPasswordReset({ token: rawResetToken, password: PASS_6 });
    expect(resetRes.ok).toBe(true);
  });

  it("#3 enforces Session Concurrency Cap (FIFO eviction) & fail-closed Strict User-Agent Binding", async () => {
    const reg = await register(
      {
        email: `p22-sess-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "SessPolicy User",
        role: "USER",
        locale: "en",
      },
      "127.0.0.15",
      UA_PRIMARY,
    );
    const u = await db.user.findUniqueOrThrow({ where: { id: reg.user.id } });

    // Create 3 more sessions (total 4)
    const s2 = await login({ email: u.email, password: PASS_1 }, "127.0.0.16", UA_PRIMARY);
    const s3 = await login({ email: u.email, password: PASS_1 }, "127.0.0.17", UA_PRIMARY);
    const s4 = await login({ email: u.email, password: PASS_1 }, "127.0.0.18", UA_PRIMARY);
    expect(await db.session.count({ where: { userId: u.id } })).toBe(4);

    // Tighten cap to 2 + enable strict UA binding while preserving s4
    const updated = await updateSessionPolicy(
      u,
      s4.session.token,
      { maxConcurrentSessions: 2, strictUserAgentBinding: true },
      userAgentDigest(UA_PRIMARY),
    );
    expect(updated.evictedCount).toBe(2);
    expect(await db.session.count({ where: { userId: u.id } })).toBe(2);
    expect(await sessionFromToken(reg.session.token, UA_PRIMARY)).toBeNull();
    expect(await sessionFromToken(s2.session.token, UA_PRIMARY)).toBeNull();
    expect((await sessionFromToken(s3.session.token, UA_PRIMARY))?.userId).toBe(u.id);
    expect((await sessionFromToken(s4.session.token, UA_PRIMARY))?.userId).toBe(u.id);

    // Attack: stolen s4 cookie replayed from different User-Agent -> fail-closed immediate revocation!
    const hijacked = await sessionFromToken(s4.session.token, UA_ATTACKER);
    expect(hijacked).toBeNull();
    // Session s4 is permanently deleted even if original UA tries again
    expect(await sessionFromToken(s4.session.token, UA_PRIMARY)).toBeNull();

    const uaAudit = await db.auditLog.findFirst({
      where: { actorId: u.id, action: "SESSION_UA_MISMATCH" },
    });
    expect(uaAudit).not.toBeNull();
    const uaRisk = await db.riskEvent.findFirst({
      where: { userId: u.id, kind: "SESSION_UA_MISMATCH" },
    });
    expect(uaRisk).not.toBeNull();
  });

  it("#2 & #5 enforce Personal Withdrawal Guard + 24h Banking Ratchet & Saved Payout Destinations 24h Quarantine", async () => {
    const iban = "FR7630006000011234567890189";
    // Add saved destination -> stored encrypted & quarantined for 24h
    const dest = await addSavedPayoutDestination(primaryUser, {
      label: "Main SEPA Vault",
      account: iban,
      currentPassword: PASS_1,
    });
    expect(dest.active).toBe(false);
    expect(dest.accountMask).toContain("••••");
    expect(dest.accountMask).not.toBe(iban);

    const rawDest = await db.savedPayoutDestination.findUniqueOrThrow({ where: { id: dest.id } });
    expect(rawDest.destinationCiphertext).not.toContain(iban);

    // Anti-IDOR: otherUser cannot revoke primaryUser's saved destination
    await expect(revokeSavedPayoutDestination(otherUser, dest.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Tighten guard: paused + dailyLimit 20 EUR + allowlistOnly -> applies immediately
    const tightened = await updateWithdrawalGuard(primaryUser, {
      paused: true,
      dailyLimitMinor: "2000",
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
      allowlistOnly: true,
    });
    expect(tightened.appliedImmediately).toBe(true);
    expect(tightened.guard.paused).toBe(true);

    // Payout blocked while paused
    await expect(
      requestPayout(primaryUser, {
        amountMinor: 1000,
        destinationLabel: "Main SEPA Vault",
        destinationAccount: iban,
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_PERSONAL_GUARD_BLOCKED", status: 403 });

    // Relaxing guard (unpausing) enters mandatory 24h ratchet cooldown!
    const relaxed = await updateWithdrawalGuard(primaryUser, {
      paused: false,
      dailyLimitMinor: "2000",
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
      allowlistOnly: true,
    });
    expect(relaxed.appliedImmediately).toBe(false);
    expect(relaxed.guard.paused).toBe(true); // STILL paused during 24h ratchet!
    expect(relaxed.guard.pendingRelaxation).not.toBeNull();
    expect(relaxed.guard.pendingEffectiveAt).not.toBeNull();

    // Cancel pending relaxation works cleanly
    const cancelled = await cancelPendingGuardRelaxation(primaryUser);
    expect(cancelled.pendingRelaxation).toBeNull();

    // Re-queue relaxation and simulate 24h elapsed
    await updateWithdrawalGuard(primaryUser, {
      paused: false,
      dailyLimitMinor: "2000",
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
      allowlistOnly: true,
    });
    await db.withdrawalGuard.update({
      where: { userId: primaryUser.id },
      data: { pendingEffectiveAt: new Date(Date.now() - 5_000) },
    });
    const promoted = await getWithdrawalGuard(primaryUser);
    expect(promoted.paused).toBe(false);
    expect(promoted.allowlistOnly).toBe(true);

    // Destination is STILL quarantined -> blocked with 403 PAYOUT_DESTINATION_QUARANTINED!
    await expect(
      requestPayout(primaryUser, {
        amountMinor: 1000,
        destinationLabel: "Main SEPA Vault",
        destinationAccount: iban,
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_DESTINATION_QUARANTINED", status: 403 });

    // Simulate 24h destination quarantine elapsed -> payout within 20 EUR daily cap SUCCEEDS!
    await db.savedPayoutDestination.update({
      where: { id: dest.id },
      data: { quarantineEndsAt: new Date(Date.now() - 5_000) },
    });
    const activeDests = await listSavedPayoutDestinations(primaryUser);
    expect(activeDests[0]?.active).toBe(true);

    const payoutOk = await requestPayout(primaryUser, {
      amountMinor: 1000,
      destinationLabel: "Main SEPA Vault",
      destinationAccount: iban,
    });
    expect(String(payoutOk.amountMinor)).toBe("1000");

    // Second payout exceeding 20 EUR daily limit (10 + 15 = 25 > 20) -> blocked!
    await expect(
      requestPayout(primaryUser, {
        amountMinor: 1500,
        destinationLabel: "Main SEPA Vault",
        destinationAccount: iban,
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_PERSONAL_GUARD_BLOCKED", status: 403 });
  });

  it("#6 creates RFC-6962 Chained Ledger Merkle Checkpoints and verifiable O(log N) Inclusion Proofs (with Anti-IDOR)", async () => {
    const cp1 = await getOrCreatePublicMerkleCheckpoint();
    expect(cp1.schema).toBe("ruvora.ledger_merkle_checkpoint.v1");
    expect(cp1.payload.ledgerZeroSumVerified).toBe(true);
    expect(verifyCanonicalPayloadEd25519(canonicalizeJson(cp1.payload), cp1.signature)).toBe(true);

    // Post another zero-sum transaction -> next checkpoint chains to cp1.rootHash
    await atomic(async (tx) => {
      const ext = await account(tx, `ext:p22-chain:${runTag}`, "CASH_CLEARING");
      const userAcc = await account(tx, `user:${primaryUser.id}`, "USER_PAYABLE", {
        userId: primaryUser.id,
      });
      await postLedger(tx, {
        key: `p22-chain:${runTag}`,
        kind: "DISTRIBUTION_PAYOUT",
        referenceId: `p22-chain:${runTag}`,
        description: "Pass 22 Merkle chain advance",
        isDemo: true,
        entries: [
          { accountId: ext.id, amountMinor: -500n },
          { accountId: userAcc.id, amountMinor: 500n },
        ],
      });
    });

    const cp2 = await getOrCreatePublicMerkleCheckpoint();
    expect(cp2.payload.sequence).toBe(cp1.payload.sequence + 1);
    expect(cp2.payload.previousRootHash).toBe(cp1.payload.rootHash);
    expect(cp2.payload.rootHash).not.toBe(cp1.payload.rootHash);

    // Export O(log N) Merkle proof for primaryUser's ledger entry
    const proof = await exportLedgerEntryMerkleProof(primaryUser, primaryLedgerEntryId);
    expect(proof.schema).toBe("ruvora.ledger_merkle_proof.v1");
    expect(proof.payload.rootHash).toBe(cp2.payload.rootHash);
    expect(verifyCanonicalPayloadEd25519(canonicalizeJson(proof.payload), proof.signature)).toBe(
      true,
    );
    const verified = await verifyMerkleInclusionProofWebCrypto({
      leafCanonical: proof.payload.leafCanonical,
      rootHash: proof.payload.rootHash,
      steps: proof.payload.steps,
    });
    expect(verified.valid).toBe(true);

    // Anti-IDOR: otherUser cannot export primaryUser's Merkle inclusion proof
    await expect(
      exportLedgerEntryMerkleProof(otherUser, primaryLedgerEntryId),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("#7 issues Watch-Only View Keys (SHA-256 hash only), enforces stateless Bearer-only zero-PII portfolio API, and supports GDPR Art. 17/20", async () => {
    const created = await createWatchOnlyViewKey(primaryUser, {
      label: "External CPA Audit",
      ttlDays: 30,
    });
    expect(created.token.startsWith("ruv_vk_")).toBe(true);

    // DB stores ONLY SHA-256 digest, never the raw secret
    const row = await db.watchOnlyViewKey.findUniqueOrThrow({ where: { id: created.item.id } });
    expect(row.keyHash).not.toBe(created.token);
    expect(row.keyHash).toHaveLength(64);

    // Attack: query-string token MUST be rejected fail-closed with 400
    const badReq = new NextRequest(
      `http://localhost:3000/api/v1/view-key/portfolio?key=${encodeURIComponent(created.token)}`,
      { method: "GET" },
    );
    const badRes = await getViewKeyPortfolioRoute(badReq);
    expect(badRes.status).toBe(400);

    // Legitimate stateless Authorization: Bearer request -> 200 Zero-PII + Ed25519
    const goodReq = new NextRequest("http://localhost:3000/api/v1/view-key/portfolio", {
      method: "GET",
      headers: { Authorization: `Bearer ${created.token}` },
    });
    const goodRes = await getViewKeyPortfolioRoute(goodReq);
    expect(goodRes.status).toBe(200);
    const bodyText = await goodRes.text();
    expect(bodyText).not.toContain(primaryUser.email);
    expect(bodyText).not.toContain("FR7630006000011234567890189");

    const portfolio = JSON.parse(bodyText);
    expect(portfolio.schema).toBe("ruvora.view_key_portfolio.v1");
    expect(portfolio.payload.zeroPiiGuarantee).toBe(true);
    expect(
      verifyCanonicalPayloadEd25519(canonicalizeJson(portfolio.payload), portfolio.signature),
    ).toBe(true);

    // Anti-IDOR: otherUser cannot revoke primaryUser's view key
    await expect(revokeWatchOnlyViewKey(otherUser, created.item.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Revoke key -> immediate 401
    await revokeWatchOnlyViewKey(primaryUser, created.item.id);
    const revokedRes = await getViewKeyPortfolioRoute(goodReq);
    expect(revokedRes.status).toBe(401);

    // GDPR Art. 20 export includes Pass 22 non-secret metadata only
    const gdpr = await exportUserGdprData(primaryUser);
    const gdprText = JSON.stringify(gdpr);
    expect(gdprText).toContain("strictUserAgentBinding");
    expect(gdprText).toContain("withdrawalGuard");
    expect(gdprText).toContain("savedPayoutDestinations");
    expect(gdprText).toContain("watchOnlyViewKeys");
    expect(gdprText).not.toContain("antiPhishingCiphertext");
    expect(gdprText).not.toContain("FR7630006000011234567890189");
    expect(gdprText).not.toContain("Comete Obsidienne 2026");

    // Open-payout integrity guard MUST remain fail-closed when an open payout exists
    const freshPrimary = await db.user.findUniqueOrThrow({ where: { id: primaryUser.id } });
    await expect(
      anonymizeUserAccount(freshPrimary, primaryToken, {
        password: PASS_1,
        confirmation: "ANONYMIZE_MY_ACCOUNT",
      }),
    ).rejects.toMatchObject({
      code: "PENDING_PAYOUT_EXISTS",
      status: 409,
    });

    // GDPR Art. 17 erasure wipes all Pass 22 records cleanly on an eligible account (0 open payouts)
    const regGdpr = await register(
      {
        email: `p22-gdpr-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "Pass22 GDPR",
        role: "CREATOR",
        locale: "fr",
      },
      "127.0.0.12",
      UA_PRIMARY,
    );
    const gdprUser = await db.user.findUniqueOrThrow({ where: { id: regGdpr.user.id } });
    await setAntiPhishingPhrase(gdprUser, {
      phrase: "Nebuleuse Solaire 2026",
      currentPassword: PASS_1,
    });
    await updateSessionPolicy(
      gdprUser,
      regGdpr.session.token,
      { maxConcurrentSessions: 3, strictUserAgentBinding: true },
      userAgentDigest(UA_PRIMARY),
    );
    await updateWithdrawalGuard(gdprUser, {
      paused: false,
      dailyLimitMinor: "2500",
      blockedStartHourUtc: 22,
      blockedEndHourUtc: 6,
      allowlistOnly: false,
    });
    await addSavedPayoutDestination(gdprUser, {
      label: "GDPR Test Bank",
      account: "FR7630006000019999999999999",
      currentPassword: PASS_1,
    });
    await createWatchOnlyViewKey(gdprUser, { label: "GDPR Auditor Key", ttlDays: 30 });

    const freshGdpr = await db.user.findUniqueOrThrow({ where: { id: gdprUser.id } });
    await anonymizeUserAccount(freshGdpr, regGdpr.session.token, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    const afterUser = await db.user.findUniqueOrThrow({ where: { id: gdprUser.id } });
    expect(afterUser.antiPhishingCiphertext).toBeNull();
    expect(afterUser.maxConcurrentSessions).toBeNull();
    expect(afterUser.strictUserAgentBinding).toBe(false);
    expect(await db.passwordHistory.count({ where: { userId: gdprUser.id } })).toBe(0);
    expect(await db.withdrawalGuard.count({ where: { userId: gdprUser.id } })).toBe(0);
    expect(await db.savedPayoutDestination.count({ where: { userId: gdprUser.id } })).toBe(0);
    expect(await listWatchOnlyViewKeys(gdprUser)).toHaveLength(0);
  });
});
