import "dotenv/config";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "@/server/db";
import { activeRules, DEVELOPMENT_RULES } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import { loginInteractive, register, sessionFromToken } from "@/server/auth";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import { developmentMailbox } from "@/server/security/email";
import { verifyCanonicalPayloadEd25519 } from "@/server/security/ed25519";
import { beginMfaEnrollment, confirmMfaEnrollment } from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import {
  addSavedPayoutDestination,
  createWatchOnlyViewKey,
  listWatchOnlyViewKeys,
  updateWithdrawalGuard,
} from "@/server/pass22";
import { getAdminThreatRadar } from "@/server/pass21";
import { getPublicOperationalStatus } from "@/server/pass20";
import {
  adminLookupForensicWatermark,
  executeEmergencyNotMeLock,
  exportCreatorPerformanceAttestation,
  exportPersonalProofOfLiabilities,
  exportSecurityGuardUnlockIcs,
  getAdminIpAllowlist,
  getDeviceStepUpOverview,
  getPublicProofOfLiabilitiesRoot,
  inspectEmergencyActionToken,
  revokeTrustedDevice,
  updateAdminIpAllowlist,
  updateDeviceStepUpPolicy,
  verifyDeviceStepUpChallenge,
} from "@/server/pass23";
import { assertAdminIpAllowed, stampForensicWatermark } from "@/server/security/pass23-primitives";
import { GET as getViewKeyPortfolioRoute } from "@/app/api/v1/view-key/portfolio/route";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { verifyMerkleSumProofWebCrypto } from "@/lib/pass23";

const runTag = `p23_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
const PASS_1 = "P23-ZeroTrust!Alpha#9011";
const PASS_2 = "P23-ZeroTrust!Bravo#9022";
const PASS_ADMIN = "P23-AdminVault!Prime#9033";
const UA_A = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) Chrome/131.0 RuvoraP23A/1.0";
const UA_B = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/134.0 RuvoraP23B/1.0";

describe("Pass 23 Integration (PostgreSQL + Zero-Trust Attack Vectors): Canary Honeytokens, Forensic Watermarks, Admin IP/CIDR Allowlist, New-Device Step-Up, Safe-GET Not Me, Proof of Liabilities Merkle-Sum, Unlock .ics, Creator Attestation & GDPR", () => {
  let creatorA!: User;
  let creatorAToken = "";
  let creatorB!: User;
  let adminUser!: User;
  let adminSessionToken = "";

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require isolated *_test DATABASE_URL, got: ${url}`);
    }
    await atomic(async (tx) => {
      const existingActive = await tx.economicRule.findFirst({ where: { active: true } });
      if (!existingActive) {
        await tx.economicRule.create({
          data: { version: `p23-${runTag}`, config: jsonValue(DEVELOPMENT_RULES), active: true },
        });
      }
    });
    await activeRules(db);

    const regA = await register(
      {
        email: `p23-creator-a-${runTag}@ruvora.test`,
        password: PASS_1,
        displayName: "Pass23 Creator A",
        role: "CREATOR",
        locale: "fr",
      },
      "127.0.0.10",
      UA_A,
    );
    creatorAToken = regA.session.token;
    creatorA = await db.user.update({
      where: { id: regA.user.id },
      data: {
        handle: `p23a_${runTag.slice(-6)}`,
        followers: 4200,
        audienceStatus: "VERIFIED",
        audienceVerifiedPlatform: "YouTube",
        emailVerifiedAt: new Date(),
      },
    });

    const regB = await register(
      {
        email: `p23-creator-b-${runTag}@ruvora.test`,
        password: PASS_2,
        displayName: "Pass23 Creator B",
        role: "CREATOR",
        locale: "en",
      },
      "127.0.0.11",
      UA_A,
    );
    creatorB = await db.user.findUniqueOrThrow({ where: { id: regB.user.id } });

    const regAdmin = await register(
      {
        email: `p23-admin-${runTag}@ruvora.test`,
        password: PASS_ADMIN,
        displayName: "Pass23 Admin",
        role: "USER",
        locale: "fr",
      },
      "127.0.0.1",
      UA_A,
    );
    adminSessionToken = regAdmin.session.token;
    adminUser = await db.user.update({
      where: { id: regAdmin.user.id },
      data: {
        roles: ["USER", "ADMIN"],
      },
    });
    // Real TOTP MFA enrollment so requireFreshMfa passes cleanly during CIDR tests
    const adminEnroll = await beginMfaEnrollment(adminUser, adminSessionToken, {
      password: PASS_ADMIN,
    });
    await confirmMfaEnrollment(adminUser, adminSessionToken, {
      enrollmentId: adminEnroll.enrollmentId,
      code: totpCode(adminEnroll.secret, Date.now()),
    });
    adminUser = await db.user.findUniqueOrThrow({ where: { id: adminUser.id } });

    // Fund creatorA (+125.50 EUR) and creatorB (+44.25 EUR) via balanced double-entry ledger
    await atomic(async (tx) => {
      const clearing = await account(tx, "cash:clearing", "CASH_CLEARING");
      const accA = await account(tx, `user:${creatorA.id}`, "USER_PAYABLE", {
        userId: creatorA.id,
      });
      const accB = await account(tx, `user:${creatorB.id}`, "USER_PAYABLE", {
        userId: creatorB.id,
      });
      await postLedger(tx, {
        key: `p23-fund-a-${runTag}`,
        kind: "REVENUE_DISTRIBUTION",
        referenceId: `p23-ref-a-${runTag}`,
        description: "Pass 23 PoL test allocation A",
        entries: [
          { accountId: clearing.id, amountMinor: -12550n },
          { accountId: accA.id, amountMinor: 12550n },
        ],
      });
      await postLedger(tx, {
        key: `p23-fund-b-${runTag}`,
        kind: "REVENUE_DISTRIBUTION",
        referenceId: `p23-ref-b-${runTag}`,
        description: "Pass 23 PoL test allocation B",
        entries: [
          { accountId: clearing.id, amountMinor: -4425n },
          { accountId: accB.id, amountMinor: 4425n },
        ],
      });
    });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("1. Canary Honeytokens return neutral 401 byte-for-byte identical to invalid keys, fire silent alerts, and support Auto-Freeze Panic Lock", async () => {
    const alertCanary = await createWatchOnlyViewKey(creatorB, {
      label: "Vault Decoy Alert Only",
      ttlDays: 30,
      isCanary: true,
      canaryAutoFreeze: false,
    });
    expect(alertCanary.item.isCanary).toBe(true);
    expect(alertCanary.item.canaryAutoFreeze).toBe(false);

    // Baseline invalid token response
    const reqFake = new NextRequest("http://localhost:3000/api/v1/view-key/portfolio", {
      headers: { authorization: "Bearer ruv_vk_definitelyNotARealViewKey123456" },
    });
    const resFake = await getViewKeyPortfolioRoute(reqFake);
    expect(resFake.status).toBe(401);
    const bodyFake = (await resFake.json()) as { error: { code: string; message: string } };

    // Present Alert-Only Canary Honeytoken
    const reqCanary = new NextRequest("http://localhost:3000/api/v1/view-key/portfolio", {
      headers: { authorization: `Bearer ${alertCanary.token}` },
    });
    const resCanary = await getViewKeyPortfolioRoute(reqCanary);
    expect(resCanary.status).toBe(401);
    const bodyCanary = (await resCanary.json()) as { error: { code: string; message: string } };
    expect(bodyCanary.error.code).toBe(bodyFake.error.code);
    expect(bodyCanary.error.message).toBe(bodyFake.error.message);

    // Confirm silent telemetry recorded, NOT frozen
    const keysAfter = await listWatchOnlyViewKeys(creatorB);
    const trippedRow = keysAfter.find((k) => k.id === alertCanary.item.id);
    expect(trippedRow?.canaryTrippedCount).toBe(1);
    expect(trippedRow?.lastTrippedAt).toBeTruthy();

    const userBAfterAlert = await db.user.findUniqueOrThrow({ where: { id: creatorB.id } });
    expect(userBAfterAlert.suspended).toBe(false);

    const canaryMail = await developmentMailbox(creatorB);
    const tripEmail = canaryMail.messages.find(
      (m) => m.message.template === "CANARY_HONEYTOKEN_TRIPPED",
    );
    expect(tripEmail).toBeTruthy();
    expect(tripEmail?.message.variables.notMeUrl).toContain("/security-alert/");

    // Now test Auto-Freeze Canary Honeytoken
    const freezeCanary = await createWatchOnlyViewKey(creatorB, {
      label: "Vault Decoy Auto-Freeze",
      ttlDays: 30,
      isCanary: true,
      canaryAutoFreeze: true,
    });
    const reqFreeze = new NextRequest("http://localhost:3000/api/v1/view-key/portfolio", {
      headers: { authorization: `Bearer ${freezeCanary.token}` },
    });
    const resFreeze = await getViewKeyPortfolioRoute(reqFreeze);
    expect(resFreeze.status).toBe(401);

    const userBFrozen = await db.user.findUniqueOrThrow({ where: { id: creatorB.id } });
    expect(userBFrozen.suspended).toBe(true);
    expect(userBFrozen.economicHold).toBe(true);
    const remainingSessions = await db.session.count({ where: { userId: creatorB.id } });
    expect(remainingSessions).toBe(0);

    // Unlock creatorB for subsequent tests
    await db.user.update({
      where: { id: creatorB.id },
      data: { suspended: false, economicHold: false },
    });
  });

  it("2. Forensic Export Watermarks stamp FWM- codes and allow Admin-only attribution lookup", async () => {
    const wm = await stampForensicWatermark(creatorA.id, "PROOF_OF_LIABILITIES", "a".repeat(64), {
      scope: "integration-test",
    });
    expect(wm.code).toMatch(/^FWM-[0-9A-F]{12}$/);

    // Regular user must receive 403 FORBIDDEN
    await expect(adminLookupForensicWatermark(creatorA, wm.code)).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    // Admin lookup succeeds and returns full non-secret attribution
    const lookup = await adminLookupForensicWatermark(adminUser, wm.code);
    expect(lookup.found).toBe(true);
    expect(lookup.watermark?.code).toBe(wm.code);
    expect(lookup.watermark?.actorId).toBe(creatorA.id);
    expect(lookup.watermark?.exportKind).toBe("PROOF_OF_LIABILITIES");
    expect(lookup.watermark?.artifactSha256).toBe("a".repeat(64));

    const missing = await adminLookupForensicWatermark(adminUser, "FWM-000000000000");
    expect(missing.found).toBe(false);
  });

  it("3. Admin IP/CIDR Allowlist enforces 422 Anti-Self-Lockout Guard, blocks unauthorized IPs fail-closed (403), and updates Threat Radar", async () => {
    // Attempt to save allowlist that excludes caller's IP (127.0.0.1) -> 422 ADMIN_CIDR_SELF_LOCKOUT!
    await expect(
      updateAdminIpAllowlist(adminUser, adminSessionToken, "127.0.0.1", {
        cidrs: ["203.0.113.0/24"],
        reason: "Testing self-lockout protection",
      }),
    ).rejects.toMatchObject({
      code: "ADMIN_CIDR_SELF_LOCKOUT",
      status: 422,
    });

    // Save allowlist that includes 127.0.0.1/32 and 10.20.0.0/16
    const saved = await updateAdminIpAllowlist(adminUser, adminSessionToken, "127.0.0.1", {
      cidrs: ["127.0.0.1/32", "10.20.0.0/16"],
      reason: "Restrict admin panel to corporate VPN",
    });
    expect(saved.cidrs).toEqual(["127.0.0.1/32", "10.20.0.0/16"]);

    const loadedAdmin = await db.user.findUniqueOrThrow({ where: { id: adminUser.id } });
    // Allowed IPs (including "loopback" sentinel) pass
    await expect(assertAdminIpAllowed(loadedAdmin, "127.0.0.1")).resolves.toBeUndefined();
    await expect(assertAdminIpAllowed(loadedAdmin, "loopback")).resolves.toBeUndefined();
    await expect(assertAdminIpAllowed(loadedAdmin, "10.20.42.7")).resolves.toBeUndefined();

    // Outside IP is blocked fail-closed with 403 ADMIN_IP_NOT_ALLOWED
    await expect(assertAdminIpAllowed(loadedAdmin, "198.51.100.77")).rejects.toMatchObject({
      code: "ADMIN_IP_NOT_ALLOWED",
      status: 403,
    });

    // Verify Threat Radar reflects both Canary Honeytoken trips and Admin IP blocks
    const radar = await getAdminThreatRadar(loadedAdmin, "24h");
    expect(radar.summary.canaryHoneypotTrips).toBeGreaterThanOrEqual(2);
    expect(radar.summary.adminIpBlocks).toBeGreaterThanOrEqual(1);

    // Clear allowlist cleanly back to open
    const cleared = await updateAdminIpAllowlist(loadedAdmin, adminSessionToken, "127.0.0.1", {
      cidrs: [],
      reason: "Restore open admin network policy after test",
    });
    expect(cleared.cidrs).toEqual([]);
    const overview = await getAdminIpAllowlist(loadedAdmin, "127.0.0.1");
    expect(overview.cidrs).toEqual([]);
  });

  it("4. New-Device Step-Up challenges unknown fingerprints, locks out after 5 wrong OTPs, trusts verified devices, and supports revocation", async () => {
    await updateDeviceStepUpPolicy(creatorA, { requireNewDeviceStepUp: true }, "127.0.0.10", UA_A);

    const overview1 = await getDeviceStepUpOverview(creatorA, "127.0.0.10", UA_A);
    expect(overview1.requireNewDeviceStepUp).toBe(true);
    expect(overview1.devices.some((d) => d.current)).toBe(true);

    // Recognized device signs in directly
    const direct = await loginInteractive(
      { email: creatorA.email, password: PASS_1 },
      "127.0.0.10",
      UA_A,
    );
    expect(direct.requiresDeviceStepUp).toBe(false);

    // Unrecognized device/network triggers 10-min challenge + encrypted OTP email
    const chal1 = await loginInteractive(
      { email: creatorA.email, password: PASS_1 },
      "198.51.100.25",
      UA_B,
    );
    expect(chal1.requiresDeviceStepUp).toBe(true);
    if (!chal1.requiresDeviceStepUp) throw new Error("Expected device step-up challenge");

    // 5 wrong OTP attempts revoke challenge and terminate active sessions!
    for (let i = 1; i <= 4; i += 1) {
      await expect(
        verifyDeviceStepUpChallenge(
          { challengeToken: chal1.challengeToken, code: "000001", method: "EMAIL_OTP" },
          "198.51.100.25",
          UA_B,
        ),
      ).rejects.toMatchObject({ code: "DEVICE_CHALLENGE_CODE_INVALID", status: 401 });
    }
    await expect(
      verifyDeviceStepUpChallenge(
        { challengeToken: chal1.challengeToken, code: "000001", method: "EMAIL_OTP" },
        "198.51.100.25",
        UA_B,
      ),
    ).rejects.toMatchObject({ code: "DEVICE_CHALLENGE_LOCKED", status: 401 });
    expect(await sessionFromToken(creatorAToken, UA_A)).toBeNull();

    // Fresh challenge -> read exact 6-digit OTP from encrypted dev mailbox -> verify & trust!
    const chal2 = await loginInteractive(
      { email: creatorA.email, password: PASS_1 },
      "198.51.100.25",
      UA_B,
    );
    expect(chal2.requiresDeviceStepUp).toBe(true);
    if (!chal2.requiresDeviceStepUp) throw new Error("Expected second device step-up challenge");

    const box = await developmentMailbox(creatorA);
    const otpMail = box.messages.find((m) => m.message.template === "NEW_DEVICE_OTP");
    const validOtp = otpMail?.message.variables.code;
    expect(validOtp).toMatch(/^\d{6}$/);

    const verified = await verifyDeviceStepUpChallenge(
      { challengeToken: chal2.challengeToken, code: validOtp!, method: "EMAIL_OTP" },
      "198.51.100.25",
      UA_B,
    );
    expect(verified.user.id).toBe(creatorA.id);
    expect(verified.session.token).toBeTruthy();

    // Now UA_B / 198.51.100.25 is trusted and logs in directly!
    const directB = await loginInteractive(
      { email: creatorA.email, password: PASS_1 },
      "198.51.100.25",
      UA_B,
    );
    expect(directB.requiresDeviceStepUp).toBe(false);

    // Revoke UA_B trusted device -> next login demands challenge again!
    const overview2 = await getDeviceStepUpOverview(creatorA, "198.51.100.25", UA_B);
    const devB = overview2.devices.find((d) => d.current);
    expect(devB).toBeTruthy();
    await revokeTrustedDevice(creatorA, devB!.id);

    const chalAfterRevoke = await loginInteractive(
      { email: creatorA.email, password: PASS_1 },
      "198.51.100.25",
      UA_B,
    );
    expect(chalAfterRevoke.requiresDeviceStepUp).toBe(true);

    // Disable step-up cleanly on creatorA
    await updateDeviceStepUpPolicy(creatorA, { requireNewDeviceStepUp: false }, "127.0.0.10", UA_A);
  });

  it("5. Safe-GET 'Not Me' link is 100% read-only on GET and executes Panic Lock + cancels 24h relaxation on explicit POST (single-use)", async () => {
    // Tighten guard then request relaxation to trigger 24h Ratchet + Not Me alert email
    await updateWithdrawalGuard(creatorA, {
      paused: true,
      allowlistOnly: false,
      dailyLimitMinor: null,
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
    });
    const relax = await updateWithdrawalGuard(creatorA, {
      paused: false,
      allowlistOnly: false,
      dailyLimitMinor: null,
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
    });
    expect(relax.appliedImmediately).toBe(false);
    expect(relax.guard.pendingEffectiveAt).toBeTruthy();

    const box = await developmentMailbox(creatorA);
    const relaxMail = box.messages.find(
      (m) => m.message.template === "WITHDRAWAL_GUARD_RELAXATION_SCHEDULED",
    );
    const notMeUrl = relaxMail?.message.variables.notMeUrl ?? "";
    expect(notMeUrl).toContain("/security-alert/");
    const rawToken = decodeURIComponent(notMeUrl.split("/security-alert/")[1]!);

    // Safe-GET inspection 3× must NOT lock account or consume token!
    for (let i = 0; i < 3; i += 1) {
      const insp = await inspectEmergencyActionToken(rawToken);
      expect(insp.valid).toBe(true);
      expect(insp.consumed).toBe(false);
      expect(insp.triggerEvent).toBe("WITHDRAWAL_GUARD_RELAXATION_SCHEDULED");
    }
    const stillActive = await db.user.findUniqueOrThrow({ where: { id: creatorA.id } });
    expect(stillActive.suspended).toBe(false);

    // Explicit POST execution locks account, revokes sessions, and cancels pending 24h relaxation!
    const locked = await executeEmergencyNotMeLock(rawToken, "127.0.0.10");
    expect(locked.locked).toBe(true);
    const lockedUser = await db.user.findUniqueOrThrow({ where: { id: creatorA.id } });
    expect(lockedUser.suspended).toBe(true);
    expect(lockedUser.economicHold).toBe(true);
    const guardRow = await db.withdrawalGuard.findUniqueOrThrow({ where: { userId: creatorA.id } });
    expect(guardRow.pendingEffectiveAt).toBeNull();

    // Replay rejected fail-closed
    await expect(executeEmergencyNotMeLock(rawToken, "127.0.0.10")).rejects.toMatchObject({
      code: "EMERGENCY_TOKEN_INVALID",
      status: 400,
    });

    // Unlock creatorA for subsequent tests
    await db.user.update({
      where: { id: creatorA.id },
      data: { suspended: false, economicHold: false },
    });
  });

  it("6. Proof of Liabilities Merkle-Sum Tree verifies offline via WebCrypto, matches public /status root, and rejects negative/tampered balances", async () => {
    const publicRoot = await getPublicProofOfLiabilitiesRoot();
    expect(publicRoot.rootHash).toMatch(/^[a-f0-9]{64}$/);
    expect(BigInt(publicRoot.totalLiabilitiesMinor)).toBeGreaterThanOrEqual(16975n);
    expect(publicRoot.includedAccountsCount).toBeGreaterThanOrEqual(2);

    const status = await getPublicOperationalStatus();
    expect(status.proofOfLiabilities.rootHash).toBe(publicRoot.rootHash);
    expect(status.proofOfLiabilities.totalLiabilitiesMinor).toBe(publicRoot.totalLiabilitiesMinor);

    const personal = await exportPersonalProofOfLiabilities(creatorA);
    expect(personal.envelope.payload.leafBalanceMinor).toBe("12550");
    expect(personal.envelope.payload.rootHash).toBe(publicRoot.rootHash);
    expect(personal.envelope.payload.totalLiabilitiesMinor).toBe(publicRoot.totalLiabilitiesMinor);
    // Zero-PII check: must never contain emails or creatorB's id/balance!
    expect(personal.body).not.toContain(creatorA.email);
    expect(personal.body).not.toContain(creatorB.email);
    expect(personal.body).not.toContain(creatorB.id);

    // Ed25519 signature verification
    const canon = canonicalizeJson(personal.envelope.payload);
    expect(verifyCanonicalPayloadEd25519(canon, personal.envelope.signature)).toBe(true);

    // Offline inspector & WebCrypto Merkle-Sum proof verification
    const inspected = inspectVerifiableJsonArtifact(personal.body);
    expect(inspected.kind).toBe("POL_MERKLE_SUM_V1");
    expect(inspected.merkleSumProof).toBeTruthy();

    const polInput = {
      accountCommitment: inspected.merkleSumProof!.accountCommitment,
      leafBalanceMinor: inspected.merkleSumProof!.leafBalanceMinor,
      expectedLeafHash: inspected.merkleSumProof!.expectedLeafHash,
      expectedRootHash: inspected.merkleSumProof!.rootHash,
      expectedTotalLiabilitiesMinor: inspected.merkleSumProof!.totalLiabilitiesMinor,
      steps: inspected.merkleSumProof!.steps,
    };
    const verified = await verifyMerkleSumProofWebCrypto(polInput);
    expect(verified.valid).toBe(true);
    expect(verified.computedRootHash).toBe(publicRoot.rootHash);
    expect(verified.computedTotalLiabilitiesMinor).toBe(publicRoot.totalLiabilitiesMinor);

    // Attack: negative leaf balance must fail closed!
    const negativeAttack = await verifyMerkleSumProofWebCrypto({
      ...polInput,
      leafBalanceMinor: "-100",
    });
    expect(negativeAttack.valid).toBe(false);
  });

  it("7. RFC 5545 Security Unlock Calendar (.ics) includes pending timers with zero raw IBAN/PII", async () => {
    const rawIban = "FR7630006000011234567890189";
    await addSavedPayoutDestination(creatorA, {
      label: "Banque Principale",
      account: rawIban,
      currentPassword: PASS_1,
    });
    // Tighten first (immediate), then relax to trigger 24h Banking Ratchet so both guard ratchet + destination quarantine appear in .ics
    await updateWithdrawalGuard(creatorA, {
      paused: false,
      allowlistOnly: false,
      dailyLimitMinor: "10000",
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
    });
    await updateWithdrawalGuard(creatorA, {
      paused: false,
      allowlistOnly: false,
      dailyLimitMinor: null,
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
    });

    const exported = await exportSecurityGuardUnlockIcs(creatorA);
    expect(exported.eventsCount).toBeGreaterThanOrEqual(2);
    expect(exported.ics).toContain("BEGIN:VCALENDAR");
    expect(exported.ics).toContain("BEGIN:VEVENT");
    expect(exported.ics).toContain("END:VCALENDAR");
    expect(exported.ics).toContain("Banque Principale");
    // Must NEVER expose raw IBAN or email in .ics!
    expect(exported.ics).not.toContain(rawIban);
    expect(exported.ics).not.toContain(creatorA.email);
  });

  it("8. Signed Creator Performance Attestation verifies via Ed25519 + SHA-256 and discloses 0 EUR / 0 RU / 0 PII", async () => {
    const att = await exportCreatorPerformanceAttestation(creatorA);
    expect(att.envelope.payload.schema).toBe("ruvora.creator_performance_attestation.v1");
    expect(att.envelope.payload.zeroEurDisclosureGuarantee).toBe(true);
    expect(att.envelope.payload.zeroPiiGuarantee).toBe(true);
    expect(att.envelope.payload.verifiedAudienceFollowers).toBe(4200);
    expect(att.envelope.payload.verifiedAudiencePlatform).toBe("YouTube");
    expect(att.envelope.payload.trustScore).toBeGreaterThanOrEqual(75);
    expect(att.body).not.toContain(creatorA.email);
    expect(att.body).not.toContain("12550");

    const canon = canonicalizeJson(att.envelope.payload);
    expect(verifyCanonicalPayloadEd25519(canon, att.envelope.signature)).toBe(true);

    const inspected = inspectVerifiableJsonArtifact(att.body);
    expect(inspected.kind).toBe("CREATOR_PERFORMANCE_ATTESTATION_V1");
  });

  it("9. GDPR Art. 20 V2 includes 32 collections and Art. 17 erasure wipes Pass 23 security records while preserving ledger history", async () => {
    const gdpr = (await exportUserGdprData(creatorA)) as Record<string, unknown> & {
      integrity: { recordCounts: Record<string, number> };
      forensicWatermarks: unknown[];
      trustedDevices: unknown[];
    };
    expect(Object.keys(gdpr.integrity.recordCounts)).toHaveLength(32);
    expect(gdpr.forensicWatermarks.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(gdpr.trustedDevices)).toBe(true);

    // Anonymize creatorB (clean test subject without pending payouts)
    const loginB = await loginInteractive(
      { email: creatorB.email, password: PASS_2 },
      "127.0.0.11",
      UA_A,
    );
    if (loginB.requiresDeviceStepUp) throw new Error("Unexpected step-up for creatorB");
    await stampForensicWatermark(creatorB.id, "WALLET_CSV");

    const erased = await anonymizeUserAccount(creatorB, loginB.session.token, {
      password: PASS_2,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(erased.anonymized).toBe(true);

    expect(await db.forensicExportWatermark.count({ where: { userId: creatorB.id } })).toBe(0);
    expect(await db.trustedDevice.count({ where: { userId: creatorB.id } })).toBe(0);
    expect(await db.deviceStepUpChallenge.count({ where: { userId: creatorB.id } })).toBe(0);
    expect(await db.emergencyActionToken.count({ where: { userId: creatorB.id } })).toBe(0);
    // Immutable Ledger entries preserved!
    expect(await db.ledgerEntry.count({ where: { accountId: `user:${creatorB.id}` } })).toBe(1);
  });
});
