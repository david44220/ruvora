import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { hashPassword } from "@/server/security/password";
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  listPersonalSecurityActivity,
} from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import { verifyCanonicalPayloadEd25519 } from "@/server/security/ed25519";
import { beginPasskeyRegistration, confirmPasskeyRegistration } from "@/server/security/passkeys";
import { createSession, loginInteractive, tokenDigest } from "@/server/auth";
import { redeemPasswordReset, requestPasswordReset } from "@/server/security/email";
import { openSecret } from "@/server/security/crypto";
import { requestPayout } from "@/server/payouts";
import {
  addSavedPayoutDestination,
  createWatchOnlyViewKey,
  setAntiPhishingPhrase,
  updateWithdrawalGuard,
} from "@/server/pass22";
import { createCampaign, fundCampaign } from "@/server/campaigns";
import { saveProfile } from "@/server/profiles";
import { getAdminThreatRadar } from "@/server/pass21";
import { evaluateUrlPreflightRequest } from "@/server/pass24";
import { getAdvertiserAnalytics } from "@/server/analytics";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import { assertMemberIpAllowed } from "@/server/security/pass25-primitives";
import {
  activateTravelLock,
  addBlockedDomain,
  deleteBlockedDomain,
  exportAdminBackupAttestationJson,
  exportAdminUserDossierJson,
  exportAdminUserDossierPdf,
  exportColdRecoveryKitPdf,
  getAccountClosurePreflight,
  getMemberIpAllowlist,
  getTravelLockStatus,
  getWalletPeriodDelta,
  liftTravelLock,
  listBlockedDomains,
  revokeSelectedSessions,
  simulateWithdrawalGuard,
  updateMemberIpAllowlist,
} from "@/server/pass25";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const runTag = `p25_${randomUUID().slice(0, 8)}`;
const PASS_1 = "Pass25-UltraSafe-Alpha!2026";
const PASS_2 = "Pass25-UltraSafe-Beta!2026";
const PASS_3 = "Pass25-UltraSafe-Gamma!2026";
const UA = "Mozilla/5.0 (X11; Linux x86_64) Pass25Test/1.0";

function makeClientDataBase64Url(challenge: string): string {
  const origin = new URL(process.env.APP_URL ?? "http://localhost:3000").origin;
  return Buffer.from(
    JSON.stringify({ type: "webauthn.create", challenge, origin }),
    "utf8",
  ).toString("base64url");
}

function makeEs256SpkiBase64Url(): string {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return publicKey.export({ format: "der", type: "spki" }).toString("base64url");
}

async function enrollRealPasskey(user: User, label: string) {
  const begin = await beginPasskeyRegistration(user);
  return confirmPasskeyRegistration(user, {
    challenge: begin.challenge,
    credentialId: `cred_${randomUUID().replaceAll("-", "")}`,
    publicKeySpki: makeEs256SpkiBase64Url(),
    algorithm: -7,
    label,
    transports: ["internal"],
    clientDataJSON: makeClientDataBase64Url(begin.challenge),
  });
}

describe("Pass 25 integration: Travel Lock, Member IP Allowlist, Structuring & Lookalike Shield, Blocked Domains, Closure Pre-Flight, Recovery Kit, Dossier 360 & Backup Attestation", () => {
  let memberA!: User;
  let memberB!: User;
  let advertiser!: User;
  let admin!: User;
  let memberAToken = "";
  let memberATotpSecret = "";
  let adminToken = "";
  let blockedDomainId = "";

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const hash2 = await hashPassword(PASS_2);
    const now = new Date();

    memberA = await db.user.create({
      data: {
        email: `${runTag}_a@example.com`,
        passwordHash: hash1,
        displayName: "Pass25 Member A",
        handle: `${runTag}_a`,
        roles: ["USER", "CREATOR"] as Role[],
        locale: "fr",
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        kycStatus: "VERIFIED",
        isDemo: true,
      },
    });

    memberB = await db.user.create({
      data: {
        email: `${runTag}_b@example.com`,
        passwordHash: hash2,
        displayName: "Pass25 Member B",
        handle: `${runTag}_b`,
        roles: ["USER"] as Role[],
        locale: "en",
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: true,
      },
    });

    advertiser = await db.user.create({
      data: {
        email: `${runTag}_adv@example.com`,
        passwordHash: hash1,
        displayName: "Pass25 Brand",
        handle: `${runTag}_adv`,
        roles: ["USER", "ADVERTISER"] as Role[],
        locale: "fr",
        country: "FR",
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: true,
      },
    });

    admin = await db.user.create({
      data: {
        email: `${runTag}_admin@example.com`,
        passwordHash: hash1,
        displayName: "Pass25 Admin",
        handle: `${runTag}_adm`,
        roles: ["USER", "ADMIN"] as Role[],
        locale: "en",
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: true,
      },
    });

    // Fund memberA ledger balance (+200.00 EUR) via balanced zero-sum transaction
    await atomic(async (tx) => {
      const cash = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const userAcc = await account(tx, `user:${memberA.id}`, "USER_PAYABLE", {
        userId: memberA.id,
      });
      await postLedger(tx, {
        key: `p25-seed:${memberA.id}`,
        kind: "DEMO_DEPOSIT",
        referenceId: memberA.id,
        description: "Pass 25 integration funding",
        isDemo: true,
        entries: [
          { accountId: cash.id, amountMinor: -20_000n },
          { accountId: userAcc.id, amountMinor: 20_000n },
        ],
      });
    });

    const sessA = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    memberAToken = sessA.token;

    // Enroll MFA for memberA and admin
    const enrollA = await beginMfaEnrollment(memberA, memberAToken, { password: PASS_1 });
    memberATotpSecret = enrollA.secret;
    await confirmMfaEnrollment(memberA, memberAToken, {
      enrollmentId: enrollA.enrollmentId,
      code: totpCode(memberATotpSecret),
    });
    memberA = await db.user.findUniqueOrThrow({ where: { id: memberA.id } });

    const sessAdm = await atomic((tx) => createSession(tx, admin.id, { userAgent: UA }));
    adminToken = sessAdm.token;
    const enrollAdm = await beginMfaEnrollment(admin, adminToken, { password: PASS_1 });
    await confirmMfaEnrollment(admin, adminToken, {
      enrollmentId: enrollAdm.enrollmentId,
      code: totpCode(enrollAdm.secret),
    });
    admin = await db.user.findUniqueOrThrow({ where: { id: admin.id } });
  });

  afterAll(async () => {
    if (blockedDomainId) {
      await db.blockedDomain.deleteMany({ where: { id: blockedDomainId } });
    }
  });

  it("1. Travel Vault Lock blocks sensitive mutations fail-closed and enforces 12h ratchet or Passkey+MFA lift", async () => {
    const activated = await activateTravelLock(memberA, {
      hours: 48,
      reason: "Summer travel",
      currentPassword: PASS_1,
    });
    expect(activated.active).toBe(true);
    expect(activated.effectiveState).toBe("ACTIVE");

    // Blocks payout, saved destination, view-key, and GDPR anonymize
    await expect(
      requestPayout(memberA, {
        amountMinor: 1000n,
        destinationLabel: "BNP Paris",
        destinationAccount: "FR7630004000031234567891234",
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });

    await expect(
      addSavedPayoutDestination(memberA, {
        label: "BNP Paris",
        account: "FR7630004000031234567891234",
        currentPassword: PASS_1,
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });

    await expect(
      createWatchOnlyViewKey(memberA, { label: "Auditor", ttlDays: 7 }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });

    await expect(
      anonymizeUserAccount(memberA, memberAToken, {
        password: PASS_1,
        confirmation: "ANONYMIZE_MY_ACCOUNT",
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });

    // Immediate strong lift fails without Passkey
    await expect(
      liftTravelLock(memberA, memberAToken, { mode: "IMMEDIATE_STRONG" }),
    ).rejects.toMatchObject({ code: "TRAVEL_LOCK_STRONG_LIFT_REQUIRED", status: 403 });

    // Schedule 12h lift -> then cancel -> then lift via Passkey + fresh MFA
    const scheduled = await liftTravelLock(memberA, memberAToken, {
      mode: "SCHEDULE_12H",
      currentPassword: PASS_1,
    });
    expect(scheduled.effectiveState).toBe("LIFT_SCHEDULED");
    expect(scheduled.liftScheduledAt).toBeTruthy();

    const cancelled = await liftTravelLock(memberA, memberAToken, { mode: "CANCEL_LIFT" });
    expect(cancelled.effectiveState).toBe("ACTIVE");
    expect(cancelled.liftScheduledAt).toBeNull();

    // Register passkey + record verified Passkey step-up + fresh MFA -> immediate lift succeeds!
    await enrollRealPasskey(memberA, "YubiKey 5C");
    await db.auditLog.create({
      data: {
        actorId: memberA.id,
        action: "PASSKEY_STEP_UP_VERIFIED",
        targetId: memberA.id,
        details: {},
      },
    });
    const lifted = await liftTravelLock(memberA, memberAToken, { mode: "IMMEDIATE_STRONG" });
    expect(lifted.active).toBe(false);
    expect((await getTravelLockStatus(memberA)).active).toBe(false);
  });

  it("2. Member IP/CIDR allowlist blocks self-lockout (422), blocks unauthorized login (neutral 401) & API (403), and auto-clears on verified password reset", async () => {
    // Anti-self-lockout guard 422
    await expect(
      updateMemberIpAllowlist(
        memberB,
        { entries: "203.0.113.10/32", currentPassword: PASS_2 },
        "198.51.100.5",
      ),
    ).rejects.toMatchObject({ code: "MEMBER_CIDR_SELF_LOCKOUT", status: 422 });

    // Valid configuration covering current IP
    const saved = await updateMemberIpAllowlist(
      memberB,
      { entries: "198.51.100.0/24", currentPassword: PASS_2 },
      "198.51.100.5",
    );
    expect(saved.enabled).toBe(true);
    expect(saved.cidrs).toEqual(["198.51.100.0/24"]);

    const loadedB = await db.user.findUniqueOrThrow({ where: { id: memberB.id } });

    // Login from unauthorized IP fails with neutral 401 (zero enumeration!)
    await expect(
      loginInteractive({ email: memberB.email, password: PASS_2 }, "203.0.113.99", UA),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", status: 401 });

    // Authenticated API check fails closed with 403 MEMBER_IP_NOT_ALLOWED
    await expect(assertMemberIpAllowed(loadedB, "203.0.113.99")).rejects.toMatchObject({
      code: "MEMBER_IP_NOT_ALLOWED",
      status: 403,
    });

    // Verified password reset auto-clears personal member IP allowlist!
    await requestPasswordReset({ email: memberB.email }, "198.51.100.5");
    const mailRow = await db.mailOutbox.findFirstOrThrow({
      where: { userId: memberB.id, purpose: "RESET_PASSWORD" },
      orderBy: { createdAt: "desc" },
    });
    const mailPayload = JSON.parse(openSecret(mailRow.payloadCiphertext, `mail:${mailRow.id}`)) as {
      variables: { url: string };
    };
    const tokenMatch = mailPayload.variables.url.match(/#token=([^&]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const rawResetToken = decodeURIComponent(tokenMatch![1]!);

    await redeemPasswordReset({ token: rawResetToken, password: PASS_3 });
    const afterReset = await getMemberIpAllowlist(memberB, "203.0.113.99");
    expect(afterReset.enabled).toBe(false);
    expect(afterReset.cidrs).toEqual([]);

    // Can now log in from the new traveling IP!
    const okLogin = await loginInteractive(
      { email: memberB.email, password: PASS_3 },
      "203.0.113.99",
      UA,
    );
    expect(okLogin.requiresDeviceStepUp).toBe(false);
  });

  it("3. Withdrawal Guard V2 (maxSingleMinor + 24h ratchet), First-Pay Lookalike Shield (422) & Structuring Shield (429 durable audit + simulator 0 DB writes)", async () => {
    // Tighten maxSingleMinor to 30.00 EUR (3000 cents) -> applies immediately
    const tightened = await updateWithdrawalGuard(memberA, {
      paused: false,
      dailyLimitMinor: "15000",
      maxSingleMinor: "3000",
      allowlistOnly: false,
    });
    expect(tightened.appliedImmediately).toBe(true);
    expect(tightened.guard.maxSingleMinor).toBe("3000");

    // Relaxing maxSingleMinor triggers 24h ratchet
    const relaxed = await updateWithdrawalGuard(memberA, {
      paused: false,
      dailyLimitMinor: "15000",
      maxSingleMinor: "5000",
      allowlistOnly: false,
    });
    expect(relaxed.appliedImmediately).toBe(false);
    expect(relaxed.guard.maxSingleMinor).toBe("3000");

    // Add a saved payout destination
    const savedDest = await addSavedPayoutDestination(memberA, {
      label: "Primary BNP",
      account: "FR7630004000031234567891234",
      currentPassword: PASS_1,
    });
    expect(savedDest.accountMask).toBe("FR76••••1234");

    // Dry-run simulator: strictly 0 DB writes!
    const auditBeforeSim = await db.auditLog.count({ where: { actorId: memberA.id } });
    const payoutBeforeSim = await db.payoutRequest.count({ where: { userId: memberA.id } });

    const simSingleFail = await simulateWithdrawalGuard(memberA, {
      amountMinor: 4000n,
      destinationAccount: "FR7630004000031234567891234",
    });
    expect(simSingleFail.wouldAllow).toBe(false);
    expect(simSingleFail.firstBlockerCode).toBe("SINGLE_LIMIT_EXCEEDED");
    expect(simSingleFail.zeroDbWrites).toBe(true);

    const simLookalikeFail = await simulateWithdrawalGuard(memberA, {
      amountMinor: 1000n,
      destinationAccount: "FR7630004000031234567891239",
    });
    expect(simLookalikeFail.wouldAllow).toBe(false);
    expect(simLookalikeFail.firstBlockerCode).toBe("PAYOUT_LOOKALIKE_CONFIRM_REQUIRED");

    const simLookalikeConfirmed = await simulateWithdrawalGuard(memberA, {
      amountMinor: 1000n,
      destinationAccount: "FR7630004000031234567891239",
      confirmLast4: "1239",
    });
    expect(simLookalikeConfirmed.wouldAllow).toBe(true);

    expect(await db.auditLog.count({ where: { actorId: memberA.id } })).toBe(auditBeforeSim);
    expect(await db.payoutRequest.count({ where: { userId: memberA.id } })).toBe(payoutBeforeSim);

    // Real payout blocked by Lookalike Shield (422) without confirmLast4
    await expect(
      requestPayout(memberA, {
        amountMinor: 1000n,
        destinationLabel: "Typo BNP",
        destinationAccount: "FR7630004000031234567891239",
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_LOOKALIKE_CONFIRM_REQUIRED", status: 422 });

    // Real payout blocked by maxSingleMinor (403)
    await expect(
      requestPayout(memberA, {
        amountMinor: 4000n,
        destinationLabel: "Primary BNP",
        destinationAccount: "FR7630004000031234567891234",
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_PERSONAL_GUARD_BLOCKED", status: 403 });

    // 3 payouts succeed within 60m; 4th payout hits Structuring Shield (429) with durable audit!
    for (let i = 1; i <= 3; i++) {
      await requestPayout(memberA, {
        amountMinor: 1000n,
        destinationLabel: "Primary BNP",
        destinationAccount: "FR7630004000031234567891234",
        idempotencyKey: `p25-struct-${runTag}-${i}`,
      });
    }
    await expect(
      requestPayout(memberA, {
        amountMinor: 1000n,
        destinationLabel: "Primary BNP",
        destinationAccount: "FR7630004000031234567891234",
        idempotencyKey: `p25-struct-${runTag}-4`,
      }),
    ).rejects.toMatchObject({ code: "WITHDRAWAL_STRUCTURING_BLOCKED", status: 429 });

    const radar = await getAdminThreatRadar(admin, "24h");
    expect(radar.summary.withdrawalStructuringBlocks).toBeGreaterThanOrEqual(1);
    expect(radar.summary.memberIpBlocks).toBeGreaterThanOrEqual(1);
  });

  it("4. Selective session revocation enforces anti-IDOR and preserves current session + High-Risk activity filter", async () => {
    const sExtra1 = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    const sExtra2 = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    const sOther = await atomic((tx) => createSession(tx, memberB.id, { userAgent: UA }));

    const curRow = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(memberAToken) },
    });
    const extra1Row = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(sExtra1.token) },
    });
    const extra2Row = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(sExtra2.token) },
    });
    const otherRow = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(sOther.token) },
    });

    const res = await revokeSelectedSessions(memberA, memberAToken, {
      sessionIds: [extra1Row.id, otherRow.id, curRow.id],
    });
    expect(res.revokedCount).toBe(1);
    expect(res.skippedCurrentSession).toBe(true);

    // extra1 gone, extra2 still alive, current still alive, memberB session untouched (anti-IDOR!)
    expect(await db.session.findUnique({ where: { id: extra1Row.id } })).toBeNull();
    expect(await db.session.findUnique({ where: { id: extra2Row.id } })).not.toBeNull();
    expect(await db.session.findUnique({ where: { id: curRow.id } })).not.toBeNull();
    expect(await db.session.findUnique({ where: { id: otherRow.id } })).not.toBeNull();

    // High-Risk security activity filter returns only HIGH/CRITICAL events
    const highRisk = await listPersonalSecurityActivity(memberA, { highRiskOnly: true });
    expect(highRisk.events.length).toBeGreaterThan(0);
    expect(highRisk.events.every((e) => e.severity === "HIGH" || e.severity === "CRITICAL")).toBe(
      true,
    );
  });

  it("5. Global Blocked Domains + Mixed-Script IDN Homoglyph Shield enforce fail-closed across campaigns, bio links & URL preflight", async () => {
    // Non-admin rejected
    await expect(
      addBlockedDomain(memberA, memberAToken, {
        domain: "phish-test.example",
        reason: "Unauthorized test",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    const domainName = `${runTag.replace(/_/g, "-")}-evil.example`;
    const added = await addBlockedDomain(admin, adminToken, {
      domain: `https://www.${domainName}/trap`,
      reason: "Phishing campaign trap domain",
    });
    blockedDomainId = added.id;
    expect(added.domain).toBe(domainName);
    expect((await listBlockedDomains(admin)).some((d) => d.domain === domainName)).toBe(true);

    // Preflight flags blocked domain AND mixed-script Cyrillic+Latin IDN
    const pfBlocked = await evaluateUrlPreflightRequest(advertiser, {
      url: `https://promo.${domainName}/offer`,
    });
    expect(pfBlocked.valid).toBe(false);
    expect(pfBlocked.rejectionReason).toBe("DOMAIN_BLOCKED_BY_POLICY");

    const pfIdn = await evaluateUrlPreflightRequest(advertiser, {
      url: "https://p\u0430ypal.com/offer",
    });
    expect(pfIdn.valid).toBe(false);
    expect(pfIdn.rejectionReason).toBe("SUSPICIOUS_IDN_HOMOGLYPH");

    // createCampaign rejects blocked domain & IDN homoglyph
    const startAt = new Date(Date.now() + 3600_000).toISOString();
    const endAt = new Date(Date.now() + 7 * 86400_000).toISOString();
    await expect(
      createCampaign(advertiser, {
        name: "Blocked Domain Camp",
        objective: "CLICK",
        destinationUrl: `https://sub.${domainName}/lp`,
        budgetMinor: "10000",
        dailyBudgetMinor: "2000",
        unitCostMinor: "50",
        startAt,
        endAt,
      }),
    ).rejects.toMatchObject({ code: "DOMAIN_BLOCKED_BY_POLICY", status: 422 });

    await expect(
      createCampaign(advertiser, {
        name: "Homoglyph Camp",
        objective: "CLICK",
        destinationUrl: "https://p\u0430ypal.com/lp",
        budgetMinor: "10000",
        dailyBudgetMinor: "2000",
        unitCostMinor: "50",
        startAt,
        endAt,
      }),
    ).rejects.toMatchObject({ code: "SUSPICIOUS_IDN_HOMOGLYPH", status: 422 });

    // saveProfile rejects blocked domain in custom bio links
    await expect(
      saveProfile(memberA, {
        handle: memberA.handle!,
        displayName: "Pass25 Member A",
        country: "FR",
        ageEligible: true,
        termsAccepted: true,
        socials: [],
        links: [{ title: "Bad link", url: `https://${domainName}/bio` }],
      }),
    ).rejects.toMatchObject({ code: "DOMAIN_BLOCKED_BY_POLICY", status: 422 });

    // Travel lock blocks fundCampaign for advertiser
    const validCamp = await createCampaign(advertiser, {
      name: "Legit Camp Pass25",
      objective: "CLICK",
      destinationUrl: "https://ruvora.example/legit",
      budgetMinor: "10000",
      dailyBudgetMinor: "2000",
      unitCostMinor: "50",
      startAt,
      endAt,
    });
    await activateTravelLock(advertiser, { hours: 24, currentPassword: PASS_1 });
    await expect(
      fundCampaign(advertiser, validCamp.campaign.id, {
        amountMinor: "5000",
        idempotencyKey: `p25-fund-${runTag}`,
        source: "DEVELOPMENT",
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_TRAVEL_LOCKED", status: 403 });

    const del = await deleteBlockedDomain(admin, adminToken, blockedDomainId);
    expect(del.deleted).toBe(true);
    blockedDomainId = "";
  });

  it("6. Account Closure Pre-Flight (0 DB writes), Zero-Secret Cold Recovery Kit PDF, Staff Dossier 360, Backup Attestation (#15 & #16), Wallet Delta & Horizon Runway", async () => {
    // Configure anti-phishing phrase to prove Cold Recovery Kit PDF NEVER leaks it!
    const secretPhrase = "OrionGoldenSeal77!";
    await setAntiPhishingPhrase(memberA, {
      phrase: secretPhrase,
      currentPassword: PASS_1,
    });

    // Closure pre-flight: 0 DB writes, accurately reports pending payouts blocker!
    const auditsBefore = await db.auditLog.count();
    const preflight = await getAccountClosurePreflight(memberA);
    expect(preflight.zeroDbWrites).toBe(true);
    expect(preflight.eligible).toBe(false);
    expect(preflight.metrics.pendingPayoutCount).toBeGreaterThanOrEqual(3);
    expect(await db.auditLog.count()).toBe(auditsBefore);

    // Cold Recovery Kit PDF: valid %PDF-1.4, watermarked, ZERO secrets!
    const kit = await exportColdRecoveryKitPdf(memberA);
    const kitText = kit.buffer.toString("latin1");
    expect(kitText.startsWith("%PDF-1.4")).toBe(true);
    expect(kit.watermarkCode.startsWith("FWM-")).toBe(true);
    expect(kitText).not.toContain(secretPhrase);
    expect(kitText).not.toContain(memberATotpSecret);
    expect(kitText).not.toContain(PASS_1);

    // Signed Backup & Schema Attestation (#15)
    const backupAtt = await exportAdminBackupAttestationJson(admin, adminToken);
    expect(backupAtt.envelope.payload.zeroPiiGuarantee).toBe(true);
    expect(backupAtt.envelope.payload.prismaMigrationsCount).toBeGreaterThanOrEqual(24);
    expect(backupAtt.envelope.payload.ledgerBalanced).toBe(true);
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(backupAtt.envelope.payload),
        backupAtt.envelope.signature,
      ),
    ).toBe(true);
    const inspectedBackup = inspectVerifiableJsonArtifact(JSON.stringify(backupAtt.envelope));
    expect(inspectedBackup.kind).toBe("BACKUP_ATTESTATION_V1");
    expect(inspectedBackup.zeroSumVerified).toBe(true);

    // Staff User 360° Dossier JSON + PDF (#16) — strictly zero secrets!
    const dossierJson = await exportAdminUserDossierJson(admin, adminToken, memberA.id);
    const rawDossierStr = JSON.stringify(dossierJson.envelope);
    expect(dossierJson.envelope.payload.zeroSecretGuarantee).toBe(true);
    expect(rawDossierStr).not.toContain(secretPhrase);
    expect(rawDossierStr).not.toContain(memberATotpSecret);
    expect(rawDossierStr).not.toContain(memberA.passwordHash);
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(dossierJson.envelope.payload),
        dossierJson.envelope.signature,
      ),
    ).toBe(true);
    const inspectedDossier = inspectVerifiableJsonArtifact(rawDossierStr);
    expect(inspectedDossier.kind).toBe("USER_DOSSIER_360_V1");

    const dossierPdf = await exportAdminUserDossierPdf(admin, adminToken, memberA.id);
    expect(dossierPdf.buffer.toString("latin1").startsWith("%PDF-1.4")).toBe(true);
    expect(dossierPdf.watermarkCode.startsWith("FWM-")).toBe(true);

    // Wallet Period-over-Period N vs N-1 Exact BigInt Delta
    const delta = await getWalletPeriodDelta(memberA);
    expect(delta.windowDays).toBe(30);
    expect(BigInt(delta.moneyNetMinor.current)).toBe(17_000n); // +20000 - 3*1000 reserved
    expect(delta.ruValidatedMicros.current).toBe("0");

    // Multi-Horizon Advertiser Analytics (7d & 30d)
    const adv7 = await getAdvertiserAnalytics(advertiser, undefined, 7);
    expect(adv7.horizonDays).toBe(7);
    expect(adv7.horizonRunway.horizonDays).toBe(7);

    // GDPR Art. 20 includes Pass 25 fields & Art. 17 scrubs them on memberB
    await activateTravelLock(memberB, { hours: 24, reason: "Trip", currentPassword: PASS_3 });
    const gdprB = (await exportUserGdprData(memberB)) as unknown as {
      profile: { travelLockUntil: string | null; travelLockReason: string | null };
    };
    expect(gdprB.profile.travelLockUntil).toBeTruthy();
    expect(gdprB.profile.travelLockReason).toBe("Trip");

    // Clear travel lock on memberB (simulate expiry) then verify GDPR Art. 17 anonymizes cleanly
    const freshMemberB = await db.user.update({
      where: { id: memberB.id },
      data: { travelLockUntil: new Date(Date.now() - 1000) },
    });
    const anon = await anonymizeUserAccount(freshMemberB, undefined, {
      password: PASS_3,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(anon.anonymized).toBe(true);
    const scrubbedB = await db.user.findUniqueOrThrow({ where: { id: memberB.id } });
    expect(scrubbedB.travelLockUntil).toBeNull();
    expect(scrubbedB.travelLockReason).toBeNull();
    expect(scrubbedB.memberAllowedCidrs).toBeNull();
  });
});
