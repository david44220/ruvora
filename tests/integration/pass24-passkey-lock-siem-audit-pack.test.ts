import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { hashPassword } from "@/server/security/password";
import { beginMfaEnrollment, confirmMfaEnrollment, stepUp } from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import { verifyCanonicalPayloadEd25519 } from "@/server/security/ed25519";
import {
  beginPasskeyRegistration,
  confirmPasskeyRegistration,
  deleteUserPasskey,
} from "@/server/security/passkeys";
import { createSession, loginInteractive, sessionFromToken, tokenDigest } from "@/server/auth";
import { getAdminOpsHealth } from "@/server/ops-health";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  evaluateUrlPreflightRequest,
  exportAdminAuditSiem,
  exportMemberAuditPackJson,
  exportMemberAuditPackPdf,
  exportPublicTransparencyBundle,
  getPasskeyLockAndIdlePolicy,
  listActiveStaffSessions,
  listMutedCampaignIds,
  muteCampaignForUser,
  retryFailedMailOutboxByPurpose,
  revokeStaffSession,
  runMfaReadinessDrill,
  unmuteCampaignForUser,
  updatePasskeyOnlyLogin,
  updateSessionIdleTimeout,
} from "@/server/pass24";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { verifyMerkleSumProofWebCrypto } from "@/lib/pass23";

const runTag = `p24_${randomUUID().slice(0, 8)}`;
const PASS_1 = "Pass24-UltraSafe-Alpha!2026";
const PASS_2 = "Pass24-UltraSafe-Beta!2026";
const UA = "Mozilla/5.0 (X11; Linux x86_64) Pass24Test/1.0";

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

describe("Pass 24 integration: Passkey-Only Lock, Idle Cap, SIEM, 2FA Drill, Staff Monitor, Audit Pack & Zero-SSRF", () => {
  let memberA!: User;
  let memberB!: User;
  let admin1!: User;
  let admin2!: User;
  let admin1Token = "";
  let admin2Token = "";
  let admin2SessionId = "";
  let memberAToken = "";
  let campaignId = "";

  beforeAll(async () => {
    const [hash1, hash2] = await Promise.all([hashPassword(PASS_1), hashPassword(PASS_2)]);
    const mk = async (suffix: string, roles: Role[], hash: string) =>
      db.user.create({
        data: {
          email: `${runTag}-${suffix}@example.test`,
          passwordHash: hash,
          displayName: `P24 ${suffix}`,
          handle: `${runTag}_${suffix}`.toLowerCase(),
          roles,
          locale: "fr",
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: new Date(),
          emailVerifiedAt: new Date(),
          isDemo: true,
        },
      });

    [memberA, memberB, admin1, admin2] = await Promise.all([
      mk("membera", ["USER", "CREATOR"], hash1),
      mk("memberb", ["USER", "CREATOR"], hash2),
      mk("admin1", ["USER", "ADMIN"], hash1),
      mk("admin2", ["USER", "ADMIN"], hash2),
    ]);

    // Create live sessions + enroll & step up Admin 1 MFA
    const sA = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    memberAToken = sA.token;

    const sAdm1 = await atomic((tx) => createSession(tx, admin1.id, { userAgent: UA }));
    admin1Token = sAdm1.token;
    const admEnroll = await beginMfaEnrollment(admin1, admin1Token, { password: PASS_1 });
    await confirmMfaEnrollment(admin1, admin1Token, {
      enrollmentId: admEnroll.enrollmentId,
      code: totpCode(admEnroll.secret),
    });
    admin1 = await db.user.findUniqueOrThrow({ where: { id: admin1.id } });

    const sAdm2 = await atomic((tx) => createSession(tx, admin2.id, { userAgent: UA }));
    admin2Token = sAdm2.token;
    const adm2Session = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(admin2Token) },
    });
    admin2SessionId = adm2Session.id;

    // Seed exact zero-sum ledger entries for memberA & memberB + an active campaign
    await atomic(async (tx) => {
      await account(tx, `clearing:${runTag}`, "CASH_CLEARING");
      await account(tx, `user:${memberA.id}`, "USER_PAYABLE", { userId: memberA.id });
      await account(tx, `user:${memberB.id}`, "USER_PAYABLE", { userId: memberB.id });
      await postLedger(tx, {
        key: `${runTag}:seed-a`,
        kind: "REVENUE_DISTRIBUTION",
        referenceId: runTag,
        description: "Pass 24 opening allocation A",
        isDemo: true,
        entries: [
          { accountId: `clearing:${runTag}`, amountMinor: -14_500n },
          { accountId: `user:${memberA.id}`, amountMinor: 14_500n },
        ],
      });
      await postLedger(tx, {
        key: `${runTag}:seed-b`,
        kind: "REVENUE_DISTRIBUTION",
        referenceId: runTag,
        description: "Pass 24 opening allocation B",
        isDemo: true,
        entries: [
          { accountId: `clearing:${runTag}`, amountMinor: -4_200n },
          { accountId: `user:${memberB.id}`, amountMinor: 4_200n },
        ],
      });
    });

    const camp = await db.campaign.create({
      data: {
        advertiserId: admin1.id,
        name: `Pass 24 Campaign ${runTag}`,
        description: "Test campaign for Muted Offers integration test.",
        objective: "CLICK",
        destinationUrl: "https://example.com/p24-offer",
        budgetMinor: 50_000n,
        dailyBudgetMinor: 10_000n,
        unitCostMinor: 100n,
        state: "ACTIVE",
        startAt: new Date(Date.now() - 3600_000),
        endAt: new Date(Date.now() + 86_400_000),
      },
    });
    campaignId = camp.id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("1. Passkey-Only Sign-In Lock enforces anti-lockout (400/409) and zero-enumeration 401 on password login", async () => {
    // Cannot enable with 0 passkeys
    await expect(
      updatePasskeyOnlyLogin(memberA, memberAToken, {
        enabled: true,
        currentPassword: PASS_1,
      }),
    ).rejects.toMatchObject({ code: "PASSKEY_REQUIRED_FOR_LOCK", status: 400 });

    // Enroll 1st FIDO2 Passkey -> enable lock
    const pk1 = await enrollRealPasskey(memberA, "YubiKey Primary");
    const enabled = await updatePasskeyOnlyLogin(memberA, memberAToken, {
      enabled: true,
      currentPassword: PASS_1,
    });
    expect(enabled.passkeyOnlyLogin).toBe(true);
    expect(enabled.passkeysCount).toBe(1);

    // Password login with CORRECT password MUST fail with uniform 401 INVALID_CREDENTIALS (zero enumeration!)
    await expect(
      loginInteractive({ email: memberA.email, password: PASS_1 }, "127.0.0.21", UA),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", status: 401 });

    // AuditLog recorded LOGIN_BLOCKED_PASSKEY_ONLY
    const blockedLog = await db.auditLog.findFirst({
      where: { actorId: memberA.id, action: "LOGIN_BLOCKED_PASSKEY_ONLY" },
    });
    expect(blockedLog).not.toBeNull();

    // Anti-self-lockout: deleting the last passkey while locked MUST fail with 409 LAST_PASSKEY_LOCKED
    await expect(deleteUserPasskey(memberA, pk1.id)).rejects.toMatchObject({
      code: "LAST_PASSKEY_LOCKED",
      status: 409,
    });

    // Adding a 2nd passkey allows deleting the 1st safely
    const pk2 = await enrollRealPasskey(memberA, "TouchID Backup");
    expect(await deleteUserPasskey(memberA, pk1.id)).toEqual({ deleted: true });

    // Disabling Passkey-Only Lock restores password login and allows deleting the remaining passkey
    const disabled = await updatePasskeyOnlyLogin(memberA, memberAToken, {
      enabled: false,
      currentPassword: PASS_1,
    });
    expect(disabled.passkeyOnlyLogin).toBe(false);
    expect(await deleteUserPasskey(memberA, pk2.id)).toEqual({ deleted: true });

    const loginRestored = await loginInteractive(
      { email: memberA.email, password: PASS_1 },
      "127.0.0.21",
      UA,
    );
    expect(loginRestored.requiresDeviceStepUp).toBe(false);
  });

  it("2. Custom Session Idle Timeout enforces sliding expiry for members and unconditional 2h (120m) cap for ADMIN", async () => {
    const memberPol = await updateSessionIdleTimeout(memberA, { idleTimeoutMinutes: 15 });
    expect(memberPol.effectiveIdleTimeoutMinutes).toBe(15);
    expect(memberPol.adminCapApplied).toBe(false);

    // Fresh session for memberA at 5m old (< 15m) MUST stay valid, then backdated 16m expires & deletes it
    const freshA = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    await db.session.update({
      where: { tokenHash: tokenDigest(freshA.token) },
      data: { lastActiveAt: new Date(Date.now() - 5 * 60_000) },
    });
    expect((await sessionFromToken(freshA.token, UA))?.userId).toBe(memberA.id);

    await db.session.update({
      where: { tokenHash: tokenDigest(freshA.token) },
      data: { lastActiveAt: new Date(Date.now() - 16 * 60_000) },
    });
    expect(await sessionFromToken(freshA.token, UA)).toBeNull();
    const expiredLog = await db.auditLog.findFirst({
      where: { actorId: memberA.id, action: "SESSION_IDLE_EXPIRED" },
    });
    expect(expiredLog).not.toBeNull();

    // Admin sets 7d (10080m) -> server caps unconditionally at 120m (2h)
    const adminPol = await updateSessionIdleTimeout(admin1, { idleTimeoutMinutes: 10080 });
    expect(adminPol.effectiveIdleTimeoutMinutes).toBe(120);
    expect(adminPol.adminCapApplied).toBe(true);

    const extraAdm = await atomic((tx) => createSession(tx, admin1.id, { userAgent: UA }));
    await db.session.update({
      where: { tokenHash: tokenDigest(extraAdm.token) },
      data: { lastActiveAt: new Date(Date.now() - 60 * 60_000) },
    });
    expect((await sessionFromToken(extraAdm.token, UA))?.userId).toBe(admin1.id);
    await db.session.update({
      where: { tokenHash: tokenDigest(extraAdm.token) },
      data: { lastActiveAt: new Date(Date.now() - 125 * 60_000) },
    });
    expect(await sessionFromToken(extraAdm.token, UA)).toBeNull();

    // Reset memberA to 7d so subsequent tests keep memberAToken active
    await updateSessionIdleTimeout(memberA, { idleTimeoutMinutes: 10080 });
  });

  it("3. Non-Destructive 2FA Readiness Drill verifies TOTP & recovery codes strictly read-only without consuming them", async () => {
    // Enroll MFA on memberA
    const freshSess = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    const enroll = await beginMfaEnrollment(memberA, freshSess.token, { password: PASS_1 });
    const confirmed = await confirmMfaEnrollment(memberA, freshSess.token, {
      enrollmentId: enroll.enrollmentId,
      code: totpCode(enroll.secret),
    });
    expect(confirmed.recoveryCodes).toHaveLength(10);
    memberA = await db.user.findUniqueOrThrow({ where: { id: memberA.id } });

    const beforeCred = await db.mfaCredential.findUniqueOrThrow({ where: { userId: memberA.id } });

    // TOTP readiness drill passes WITHOUT mutating lastAcceptedCounter!
    const totpDrill = await runMfaReadinessDrill(memberA, {
      method: "TOTP",
      code: totpCode(enroll.secret),
    });
    expect(totpDrill.passed).toBe(true);
    expect(totpDrill.nonDestructive).toBe(true);
    expect(totpDrill.remainingRecoveryCodes).toBe(10);

    const afterCred = await db.mfaCredential.findUniqueOrThrow({ where: { userId: memberA.id } });
    expect(afterCred.lastAcceptedCounter).toBe(beforeCred.lastAcceptedCounter);

    // Recovery code drill passes AND NEVER sets consumedAt!
    const recoveryCode = confirmed.recoveryCodes[0]!;
    const recDrill = await runMfaReadinessDrill(memberA, {
      method: "RECOVERY",
      code: recoveryCode,
    });
    expect(recDrill.passed).toBe(true);
    expect(recDrill.remainingRecoveryCodes).toBe(10);

    // Running it a 2nd time with the SAME recovery code STILL passes because it was never consumed!
    const recDrill2 = await runMfaReadinessDrill(memberA, {
      method: "RECOVERY",
      code: recoveryCode,
    });
    expect(recDrill2.passed).toBe(true);

    // Wrong code fails cleanly with 401
    await expect(
      runMfaReadinessDrill(memberA, { method: "RECOVERY", code: "totally-wrong-code-123" }),
    ).rejects.toMatchObject({ code: "INVALID_RECOVERY_CODE", status: 401 });

    // Policy view exposes mfaLastDrillAt
    const pol = await getPasskeyLockAndIdlePolicy(memberA);
    expect(pol.mfaLastDrillAt).toBeTruthy();

    // Ensure stepUp still exists cleanly as an imported sanity check
    expect(typeof stepUp).toBe("function");
  });

  it("4. Pull-Based Admin SIEM Exporters (NDJSON & CEF) enforce Admin MFA, zero raw PII, Ed25519 signature, watermark, and CEF injection escaping", async () => {
    // Non-admin blocked with 403
    await expect(
      exportAdminAuditSiem(memberA, memberAToken, "ndjson", { limit: 10 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Admin without fresh MFA blocked with 403
    await expect(
      exportAdminAuditSiem(admin2, admin2Token, "ndjson", { limit: 10 }),
    ).rejects.toMatchObject({ status: 403 });

    // Insert an AuditLog entry containing hostile CEF delimiters/newlines to prove strict escaping
    await db.auditLog.create({
      data: {
        actorId: admin1.id,
        action: "SIEM_ESCAPE_PROBE",
        targetId: "tgt|pipe\\slash=eq\nnewline",
        details: { note: "msg=forged\r\nCEF:0|Evil|Fake" },
      },
    });

    const ndjson = await exportAdminAuditSiem(admin1, admin1Token, "ndjson", { limit: 50 });
    expect(ndjson.watermarkCode).toMatch(/^FWM-/);
    expect(
      verifyCanonicalPayloadEd25519(ndjson.body, {
        algorithm: "Ed25519",
        keyId: ndjson.ed25519KeyId,
        publicKeySpkiBase64: ndjson.publicKeySpkiBase64,
        signatureBase64Url: ndjson.signatureEd25519,
      }),
    ).toBe(true);
    expect(ndjson.body).not.toContain(memberA.email);
    expect(ndjson.body).not.toContain(admin1.email);

    const cef = await exportAdminAuditSiem(admin1, admin1Token, "cef", { limit: 50 });
    expect(cef.watermarkCode).toMatch(/^FWM-/);
    const cefLines = cef.body.split("\n").filter(Boolean);
    expect(cefLines.length).toBe(cef.count);
    for (const line of cefLines) {
      expect(line.startsWith("CEF:0|Ruvora|Platform|1.0|")).toBe(true);
    }
    expect(cef.body).not.toContain(memberA.email);
    expect(cef.body).not.toContain(admin1.email);
  });

  it("5. Live Staff Sessions Monitor lists active admins, blocks self-revocation (403 4-Eyes), and revokes peer admin session", async () => {
    const listed = await listActiveStaffSessions(admin1, admin1Token);
    expect(listed.sessions.some((s) => s.staffUserId === admin1.id && s.isCurrentSession)).toBe(
      true,
    );
    expect(
      listed.sessions.some((s) => s.id === admin2SessionId && s.staffUserId === admin2.id),
    ).toBe(true);

    // Anti-self-revocation (4-Eyes): admin1 CANNOT revoke own session via staff monitor
    const ownSess = listed.sessions.find((s) => s.isCurrentSession)!;
    await expect(
      revokeStaffSession(admin1, admin1Token, ownSess.id, {
        reason: "Self revocation attempt should fail",
      }),
    ).rejects.toMatchObject({ code: "SELF_SESSION_REVOKE_FORBIDDEN", status: 403 });

    // Peer revocation succeeds, terminates admin2 session, and notifies admin2
    const revoked = await revokeStaffSession(admin1, admin1Token, admin2SessionId, {
      reason: "Suspicious VPN exit node detected",
    });
    expect(revoked.revoked).toBe(true);
    expect(await sessionFromToken(admin2Token, UA)).toBeNull();

    const notif = await db.notification.findFirst({
      where: { userId: admin2.id, titleKey: "p24NotifStaffSessionRevoked" },
    });
    expect(notif).not.toBeNull();
  });

  it("6. Member Consolidated Period Audit Pack (.json + .pdf) and Unified Public Transparency Bundle verify 100% offline", async () => {
    const fromIso = new Date(Date.now() - 86_400_000).toISOString();
    const toIso = new Date(Date.now() + 60_000).toISOString();

    const pack = await exportMemberAuditPackJson(memberA, { from: fromIso, to: toIso });
    expect(pack.watermarkCode).toMatch(/^FWM-/);
    expect(pack.body).not.toContain(memberA.email);
    const p = pack.envelope.payload;
    expect(BigInt(p.openingBalanceMinor) + BigInt(p.periodNetDeltaMinor)).toBe(
      BigInt(p.closingBalanceMinor),
    );
    expect(p.closingBalanceMinor).toBe("14500");

    // Verify canonical SHA-256 + Ed25519 + nested Merkle-Sum Proof of Liabilities!
    const canon = canonicalizeJson(p);
    expect(createHash("sha256").update(canon).digest("hex")).toBe(pack.canonicalPayloadSha256);
    expect(verifyCanonicalPayloadEd25519(canon, pack.envelope.signature)).toBe(true);

    const inspectedPack = inspectVerifiableJsonArtifact(pack.body);
    expect(inspectedPack.kind).toBe("MEMBER_AUDIT_PACK_V1");
    expect(inspectedPack.zeroSumVerified).toBe(true);
    expect(inspectedPack.merkleSumProof).not.toBeNull();

    const polCheck = await verifyMerkleSumProofWebCrypto({
      accountCommitment: inspectedPack.merkleSumProof!.accountCommitment,
      leafBalanceMinor: inspectedPack.merkleSumProof!.leafBalanceMinor,
      expectedLeafHash: inspectedPack.merkleSumProof!.expectedLeafHash,
      expectedRootHash: inspectedPack.merkleSumProof!.rootHash,
      expectedTotalLiabilitiesMinor: inspectedPack.merkleSumProof!.totalLiabilitiesMinor,
      steps: inspectedPack.merkleSumProof!.steps,
    });
    expect(polCheck.valid).toBe(true);

    // Archival %PDF-1.4 companion export
    const pdf = await exportMemberAuditPackPdf(memberA, { from: fromIso, to: toIso });
    expect(pdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(pdf.watermarkCode).toMatch(/^FWM-/);

    // 14th verifiable schema: Unified Public Transparency Bundle
    const bundle = await exportPublicTransparencyBundle();
    expect(bundle.envelope.payload.zeroPiiGuarantee).toBe(true);
    expect(bundle.envelope.payload.solvency.balanced).toBe(true);
    expect(bundle.body).not.toContain(memberA.email);
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(bundle.envelope.payload),
        bundle.envelope.signature,
      ),
    ).toBe(true);
    const inspectedBundle = inspectVerifiableJsonArtifact(bundle.body);
    expect(inspectedBundle.kind).toBe("TRANSPARENCY_BUNDLE_V1");
    expect(inspectedBundle.zeroSumVerified).toBe(true);
  });

  it("7. Personal Muted Offers, Stateless Zero-SSRF URL Pre-Flight, Selective MailOutbox Retry & GDPR 32 Collections", async () => {
    // Muted Offers isolation between memberA and memberB
    const mutedA = await muteCampaignForUser(memberA, campaignId);
    expect(mutedA.muted).toBe(true);
    expect(mutedA.mutedIds).toContain(campaignId);
    expect(await listMutedCampaignIds(memberB)).not.toContain(campaignId);

    // Stateless Zero-SSRF Pre-Flight
    const okUrl = await evaluateUrlPreflightRequest(memberA, { url: "https://example.com/offer" });
    expect(okUrl.valid).toBe(true);
    expect(okUrl.score).toBe(100);

    for (const hostile of [
      "http://example.com/insecure",
      "https://127.0.0.1/admin",
      "https://[::ffff:127.0.0.1]/secret",
      "https://169.254.169.254/latest/meta-data",
      "https://user:pass@example.com/leak",
    ]) {
      const res = await evaluateUrlPreflightRequest(memberA, { url: hostile });
      expect(res.valid).toBe(false);
    }

    // Selective MailOutbox template breakdown & retry
    const pTagA = `P24_TPL_A_${runTag}`;
    const pTagB = `P24_TPL_B_${runTag}`;
    await db.mailOutbox.createMany({
      data: [
        {
          id: `mail_${runTag}_a1`,
          userId: admin1.id,
          purpose: pTagA,
          payloadCiphertext: "sealed-dummy-a1",
          status: "DEAD_LETTER",
          attempts: 5,
          lastErrorCode: "SMTP_550",
        },
        {
          id: `mail_${runTag}_b1`,
          userId: admin1.id,
          purpose: pTagB,
          payloadCiphertext: "sealed-dummy-b1",
          status: "DEAD_LETTER",
          attempts: 5,
          lastErrorCode: "SMTP_550",
        },
      ],
    });
    const healthBefore = await getAdminOpsHealth(admin1);
    expect(
      healthBefore.mailOutbox.failedByPurpose.some((r) => r.purpose === pTagA && r.count === 1),
    ).toBe(true);
    expect(
      healthBefore.mailOutbox.failedByPurpose.some((r) => r.purpose === pTagB && r.count === 1),
    ).toBe(true);

    const retried = await retryFailedMailOutboxByPurpose(admin1, admin1Token, { purpose: pTagA });
    expect(retried.retriedCount).toBe(1);

    const healthAfter = await getAdminOpsHealth(admin1);
    expect(healthAfter.mailOutbox.failedByPurpose.some((r) => r.purpose === pTagA)).toBe(false);
    expect(
      healthAfter.mailOutbox.failedByPurpose.some((r) => r.purpose === pTagB && r.count === 1),
    ).toBe(true);

    // GDPR Art. 20 V2 (32 collections including mutedCampaigns)
    const gdpr = (await exportUserGdprData(memberA)) as Record<string, unknown> & {
      integrity: { recordCounts: Record<string, number> };
      mutedCampaigns: { campaignId: string }[];
    };
    expect(Object.keys(gdpr.integrity.recordCounts)).toHaveLength(32);
    expect(gdpr.integrity.recordCounts.mutedCampaigns).toBe(1);
    expect(gdpr.mutedCampaigns[0]?.campaignId).toBe(campaignId);

    // Unmute works cleanly
    const unmuted = await unmuteCampaignForUser(memberA, campaignId);
    expect(unmuted.muted).toBe(false);
    expect(unmuted.mutedIds).not.toContain(campaignId);

    // GDPR Art. 17 anonymization deletes MutedCampaign & resets Pass 24 fields while preserving Ledger!
    await muteCampaignForUser(memberB, campaignId);
    await updateSessionIdleTimeout(memberB, { idleTimeoutMinutes: 60 });
    const sessB = await atomic((tx) => createSession(tx, memberB.id, { userAgent: UA }));
    const erased = await anonymizeUserAccount(memberB, sessB.token, {
      password: PASS_2,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(erased.anonymized).toBe(true);
    expect(await db.mutedCampaign.count({ where: { userId: memberB.id } })).toBe(0);
    const wipedB = await db.user.findUniqueOrThrow({ where: { id: memberB.id } });
    expect(wipedB.passkeyOnlyLogin).toBe(false);
    expect(wipedB.sessionIdleTimeoutMinutes).toBe(10080);
    expect(wipedB.mfaLastDrillAt).toBeNull();
    // Immutable Ledger preserved!
    expect(await db.ledgerEntry.count({ where: { accountId: `user:${memberB.id}` } })).toBe(1);
  });
});
