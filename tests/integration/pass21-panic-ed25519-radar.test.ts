import "dotenv/config";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { activeRules, DEVELOPMENT_RULES } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import { changePassword, login, register } from "@/server/auth";
import { listPayoutRequests, requestPayout } from "@/server/payouts";
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  lockAdminMfaSession,
  stepUp,
} from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import {
  beginPasskeyRegistration,
  confirmPasskeyRegistration,
  listUserPasskeys,
  renameUserPasskey,
  resolveWebAuthnRp,
} from "@/server/security/passkeys";
import { exportPublicLedgerSolvencyProof, getPublicOperationalStatus } from "@/server/pass20";
import { exportVerifiableLedgerReceipt } from "@/server/pass18";
import {
  adminClearPanicLock,
  exportPersonalBalanceAttestation,
  exportPublicGovernanceChangelog,
  exportWalletReceiptsBundle,
  getAdminThreatRadar,
  getWithdrawalsCircuitBreakerState,
  recordCspViolationReport,
  toggleWithdrawalsCircuitBreaker,
  triggerAccountPanicLock,
} from "@/server/pass21";
import {
  getPublicSigningKeyDocument,
  verifyCanonicalPayloadEd25519,
} from "@/server/security/ed25519";
import { inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { verifyEd25519SignatureWebCrypto } from "@/lib/pass21";

const runTag = `p21_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
const PASS_VALID = "P21-V3ryStr0ng!Vault#2026";
const PASS_ALT = "P21-R0tated!Vault#2026";

describe("Pass 21 Integration (PostgreSQL): Panic Lock, Circuit Breaker, Sudo MFA Lock, Denylist & Brute-Force Burst, Passkey Rename Anti-IDOR, CSP, Threat Radar & Ed25519 Proofs", () => {
  let memberUser!: User;
  let otherUser!: User;
  let adminUser!: User;
  let adminTotpSecret = "";
  let adminToken = "";
  let memberLedgerEntryId = "";

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("_test")) {
      throw new Error(`Integration tests require isolated *_test DATABASE_URL, got: ${url}`);
    }
    await activeRules(db);
    await atomic(async (tx) => {
      const existingActive = await tx.economicRule.findFirst({ where: { active: true } });
      if (!existingActive) {
        await tx.economicRule.create({
          data: { version: `p21-${runTag}`, config: jsonValue(DEVELOPMENT_RULES) },
        });
      }
    });

    const pw = await hashPassword(PASS_VALID);
    memberUser = await db.user.create({
      data: {
        email: `member-${runTag}@ruvora.test`,
        passwordHash: pw,
        displayName: "Pass21 Member",
        handle: `m_${runTag}`.slice(0, 28),
        roles: ["USER", "CREATOR"],
        emailVerifiedAt: new Date(),
        onboarded: true,
        kycStatus: "VERIFIED",
        country: "FR",
      },
    });
    otherUser = await db.user.create({
      data: {
        email: `other-${runTag}@ruvora.test`,
        passwordHash: pw,
        displayName: "Pass21 Other",
        handle: `o_${runTag}`.slice(0, 28),
        roles: ["USER", "CREATOR"],
        emailVerifiedAt: new Date(),
        onboarded: true,
        kycStatus: "VERIFIED",
        country: "FR",
      },
    });
    adminUser = await db.user.create({
      data: {
        email: `admin-${runTag}@ruvora.test`,
        passwordHash: pw,
        displayName: "Pass21 Admin",
        handle: `a_${runTag}`.slice(0, 28),
        roles: ["USER", "ADMIN"],
        emailVerifiedAt: new Date(),
        onboarded: true,
        kycStatus: "VERIFIED",
        country: "FR",
      },
    });

    // Fund member account with €25.00 balanced ledger entry
    const posted = await atomic(async (tx) => {
      const ext = await account(tx, `ext:p21:${runTag}`, "CASH_CLEARING");
      const usr = await account(tx, `user:${memberUser.id}`, "USER_PAYABLE", {
        userId: memberUser.id,
      });
      return postLedger(tx, {
        key: `p21-seed-fund-${runTag}`,
        kind: "DISTRIBUTION_PAYOUT",
        referenceId: `p21-ref-${runTag}`,
        description: "Pass 21 balanced seed posting",
        isDemo: true,
        entries: [
          { accountId: ext.id, amountMinor: -2500n },
          { accountId: usr.id, amountMinor: 2500n },
        ],
      });
    });
    memberLedgerEntryId = posted.entries.find((e) => e.accountId === `user:${memberUser.id}`)!.id;

    // Enroll MFA for adminUser & step-up
    const adminLogin = await login({ email: adminUser.email, password: PASS_VALID }, "127.0.0.1");
    adminToken = adminLogin.session.token;
    const enroll = await beginMfaEnrollment(adminUser, adminToken, { password: PASS_VALID });
    adminTotpSecret = enroll.secret;
    const code = totpCode(adminTotpSecret, Date.now());
    await confirmMfaEnrollment(adminUser, adminToken, {
      enrollmentId: enroll.enrollmentId,
      code,
    });
    adminUser = await db.user.findUniqueOrThrow({ where: { id: adminUser.id } });
  });

  afterAll(async () => {
    // Always ensure circuit breaker is reset so no test leaves withdrawals paused
    const state = await getWithdrawalsCircuitBreakerState();
    if (state.active) {
      await db.auditLog.create({
        data: {
          actorId: adminUser.id,
          action: "PAYOUT_CIRCUIT_BREAKER_RESET",
          targetId: "global:withdrawals",
          details: jsonValue({ active: false, reason: "Integration suite cleanup reset" }),
        },
      });
    }
    await db.$disconnect();
  });

  it("executes Emergency Panic Lock (suspends + holds + revokes all sessions + queues mail) and Admin MFA unlock", async () => {
    const sess1 = await login({ email: memberUser.email, password: PASS_VALID }, "127.0.0.1");
    await login({ email: memberUser.email, password: PASS_VALID }, "127.0.0.1");

    // Wrong confirmation rejected
    await expect(
      triggerAccountPanicLock(memberUser, sess1.session.token, {
        password: PASS_VALID,
        confirmation: "WRONG",
      }),
    ).rejects.toThrow();

    // Valid Panic Lock freezes account and wipes all sessions
    const locked = await triggerAccountPanicLock(memberUser, sess1.session.token, {
      password: PASS_VALID,
      confirmation: "LOCK",
    });
    expect(locked.locked).toBe(true);
    expect(locked.revokedSessions).toBeGreaterThanOrEqual(2);

    const dbUser = await db.user.findUniqueOrThrow({ where: { id: memberUser.id } });
    expect(dbUser.suspended).toBe(true);
    expect(dbUser.economicHold).toBe(true);
    expect(await db.session.count({ where: { userId: memberUser.id } })).toBe(0);

    // Login fails while locked
    await expect(
      login({ email: memberUser.email, password: PASS_VALID }, "127.0.0.1"),
    ).rejects.toThrow(/INVALID_CREDENTIALS|incorrect/i);

    // Non-admin cannot unlock
    await expect(
      adminClearPanicLock(otherUser, "unused", memberUser.id, {
        reason: "Unauthorized unlock attempt",
      }),
    ).rejects.toThrow();

    // Admin self-unlock forbidden
    await expect(
      adminClearPanicLock(adminUser, adminToken, adminUser.id, {
        reason: "Self unlock attempt forbidden",
      }),
    ).rejects.toThrow();

    // Admin with fresh MFA clears Panic Lock cleanly
    const unlocked = await adminClearPanicLock(adminUser, adminToken, memberUser.id, {
      reason: "Identity verified over security channel",
    });
    expect(unlocked.unlocked).toBe(true);

    const restored = await db.user.findUniqueOrThrow({ where: { id: memberUser.id } });
    expect(restored.suspended).toBe(false);
    expect(restored.economicHold).toBe(false);
    memberUser = restored;

    // Member can sign in again
    const relogged = await login({ email: memberUser.email, password: PASS_VALID }, "127.0.0.1");
    expect(relogged.user.id).toBe(memberUser.id);
  });

  it("enforces Global Withdrawals Circuit Breaker in SERIALIZABLE requestPayout and supports 1-click Admin Sudo MFA lock", async () => {
    // Admin trips circuit breaker
    const tripped = await toggleWithdrawalsCircuitBreaker(adminUser, adminToken, {
      active: true,
      reason: "Pass 21 integration incident containment drill",
    });
    expect(tripped.active).toBe(true);

    // Public /status reflects withdrawalsPaused = true and DEGRADED
    const pausedStatus = await getPublicOperationalStatus();
    expect(pausedStatus.withdrawalsPaused).toBe(true);
    expect(pausedStatus.status).toBe("DEGRADED");

    // listPayoutRequests surfaces active circuitBreaker
    const listDuringPause = await listPayoutRequests(memberUser);
    expect(listDuringPause.circuitBreaker.active).toBe(true);

    // Member payout request blocked fail-closed with 503 PAYOUT_CIRCUIT_BREAKER_ACTIVE
    await expect(
      requestPayout(memberUser, {
        amountMinor: 500,
        destinationLabel: "SEPA Primary",
        destinationAccount: "FR7630006000011234567890189",
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_CIRCUIT_BREAKER_ACTIVE", status: 503 });

    // Admin voluntarily locks 15-min Sudo MFA window in 1 click
    const sudoLocked = await lockAdminMfaSession(adminUser, adminToken);
    expect(sudoLocked.locked).toBe(true);
    expect(sudoLocked.wasElevated).toBe(true);

    // Immediately after Sudo lock, privileged circuit-breaker reset MUST fail until fresh step-up!
    await expect(
      toggleWithdrawalsCircuitBreaker(adminUser, adminToken, {
        active: false,
        reason: "Attempting reset without fresh Sudo MFA",
      }),
    ).rejects.toMatchObject({ code: "FRESH_AUTH_REQUIRED", status: 403 });

    // Fresh TOTP step-up (using next window step +30s to avoid anti-replay collision)
    const nextCode = totpCode(adminTotpSecret, Date.now() + 30_000);
    await stepUp(adminUser, adminToken, { password: PASS_VALID, code: nextCode });

    // Reset circuit breaker with fresh MFA
    const reset = await toggleWithdrawalsCircuitBreaker(adminUser, adminToken, {
      active: false,
      reason: "Incident cleared — reopening platform withdrawals",
    });
    expect(reset.active).toBe(false);

    const healthyStatus = await getPublicOperationalStatus();
    expect(healthyStatus.withdrawalsPaused).toBe(false);
    expect(healthyStatus.status).toBe("OPERATIONAL");

    // Payout now succeeds
    const createdPayout = await requestPayout(memberUser, {
      amountMinor: 500,
      destinationLabel: "SEPA Primary",
      destinationAccount: "FR7630006000011234567890189",
    });
    expect(createdPayout.state).toBe("REQUESTED");
  });

  it("enforces local compromised password denylist and triggers 5-attempt 15-min login brute-force burst alerts", async () => {
    // Registration rejects compromised password
    await expect(
      register(
        {
          email: `weak-${runTag}@ruvora.test`,
          password: "password123456",
          displayName: "Weak User",
          role: "USER",
          locale: "fr",
        },
        "127.0.0.1",
      ),
    ).rejects.toMatchObject({ code: "WEAK_OR_COMPROMISED_PASSWORD", status: 400 });

    // Password change rejects compromised password
    const sess = await login({ email: otherUser.email, password: PASS_VALID }, "127.0.0.1");
    await expect(
      changePassword(otherUser, sess.session.token, {
        currentPassword: PASS_VALID,
        newPassword: "motdepasse1234",
      }),
    ).rejects.toMatchObject({ code: "WEAK_OR_COMPROMISED_PASSWORD", status: 400 });

    // 5 failed logins trigger RiskEvent + AuditLog + Notification while keeping generic 401
    for (let i = 0; i < 5; i++) {
      await expect(
        login({ email: otherUser.email, password: `${PASS_ALT}-wrong-${i}` }, "127.0.0.1"),
      ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", status: 401 });
    }

    const burstRisk = await db.riskEvent.findFirst({
      where: { userId: otherUser.id, kind: "LOGIN_BRUTE_FORCE_BURST" },
    });
    expect(burstRisk).not.toBeNull();
    const burstNotif = await db.notification.findFirst({
      where: { userId: otherUser.id, titleKey: "notifLoginBruteForceBurst" },
    });
    expect(burstNotif).not.toBeNull();
  });

  it("enforces anti-IDOR Passkey rename with signCount telemetry, sanitizes CSP reports, and aggregates Admin Threat Radar", async () => {
    const begin = await beginPasskeyRegistration(memberUser);
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const spkiB64 = Buffer.from(publicKey.export({ format: "der", type: "spki" })).toString(
      "base64url",
    );
    const { origin } = resolveWebAuthnRp();
    const clientDataJSON = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: begin.challenge,
        origin,
      }),
    ).toString("base64url");

    const reg = await confirmPasskeyRegistration(memberUser, {
      challenge: begin.challenge,
      credentialId: `cred-${runTag}`,
      publicKeySpki: spkiB64,
      algorithm: -7,
      label: "Initial Key",
      clientDataJSON,
    });

    // Another user cannot rename memberUser's passkey (fail-closed 404 anti-IDOR)
    await expect(renameUserPasskey(otherUser, reg.id, { label: "Hijacked" })).rejects.toMatchObject(
      { code: "PASSKEY_NOT_FOUND", status: 404 },
    );

    // Owner renames passkey cleanly
    const renamed = await renameUserPasskey(memberUser, reg.id, { label: "YubiKey 5C Pro" });
    expect(renamed.label).toBe("YubiKey 5C Pro");
    expect(renamed.signCount).toBe(0);

    const listed = await listUserPasskeys(memberUser);
    expect(listed.find((p) => p.id === reg.id)?.label).toBe("YubiKey 5C Pro");
    expect(listed.find((p) => p.id === reg.id)?.signCount).toBe(0);

    // CSP violation report ingestion strips PII query params
    const cspRes = await recordCspViolationReport(
      JSON.stringify({
        "csp-report": {
          "document-uri": "https://ruvora.test/app/wallet?token=secret-pii",
          "blocked-uri": "https://attacker.invalid/x.js?email=a@b.com",
          "violated-directive": "script-src",
          "effective-directive": "script-src",
        },
      }),
      "127.0.0.1",
    );
    expect(cspRes.recorded).toBe(1);

    // Admin Threat Radar aggregates our events cleanly
    const radar = await getAdminThreatRadar(adminUser, "24h");
    expect(radar.summary.loginBurstCount).toBeGreaterThanOrEqual(1);
    expect(radar.summary.cspViolationCount).toBeGreaterThanOrEqual(1);
    expect(radar.summary.panicLockCount).toBeGreaterThanOrEqual(1);
    expect(radar.summary.circuitBreakerBlockedCount).toBeGreaterThanOrEqual(1);
    expect(radar.summary.severity).toBe("CRITICAL");
  });

  it("exports Ed25519 + SHA-256 verifiable Balance Attestation, Receipts Bundle, Governance Changelog, Solvency Proof & Ledger Receipt with zero PII", async () => {
    const pubKeyDoc = getPublicSigningKeyDocument();
    expect(pubKeyDoc.algorithm).toBe("Ed25519");

    const att = await exportPersonalBalanceAttestation(memberUser);
    const bundle = await exportWalletReceiptsBundle(memberUser);
    const gov = await exportPublicGovernanceChangelog();
    const solvency = await exportPublicLedgerSolvencyProof();
    const receipt = await exportVerifiableLedgerReceipt(memberUser, memberLedgerEntryId);

    // Verify zero email PII in all exported JSON bodies
    for (const raw of [att.body, bundle.body, gov.body, JSON.stringify(solvency), receipt.body]) {
      expect(raw).not.toContain(memberUser.email);
      expect(raw).not.toContain(adminUser.email);
    }

    // Verify Node Ed25519 + SHA-256 + WebCrypto Ed25519 across all 5 artifacts
    const checks = [
      { raw: att.body, expectedKind: "BALANCE_ATTESTATION_V1" },
      { raw: bundle.body, expectedKind: "RECEIPTS_BUNDLE_V1" },
      { raw: gov.body, expectedKind: "GOVERNANCE_CHANGELOG_V1" },
      { raw: JSON.stringify(solvency), expectedKind: "LEDGER_SOLVENCY_PROOF_V1" },
      { raw: receipt.body, expectedKind: "LEDGER_RECEIPT_V1" },
    ];

    for (const item of checks) {
      const inspected = inspectVerifiableJsonArtifact(item.raw);
      expect(inspected.kind).toBe(item.expectedKind);
      expect(inspected.canonicalTextToHash).toBeTruthy();
      expect(inspected.ed25519Signature).toBeTruthy();
      expect(inspected.ed25519Signature!.keyId).toBe(pubKeyDoc.keyId);

      const recomputedSha = createHash("sha256")
        .update(inspected.canonicalTextToHash!, "utf8")
        .digest("hex");
      expect(recomputedSha).toBe(inspected.embeddedSha256);

      expect(
        verifyCanonicalPayloadEd25519(inspected.canonicalTextToHash!, inspected.ed25519Signature!),
      ).toBe(true);

      const webCryptoRes = await verifyEd25519SignatureWebCrypto(
        inspected.canonicalTextToHash!,
        inspected.ed25519Signature!,
        pubKeyDoc.publicKeySpkiBase64,
      );
      expect(webCryptoRes.status).toBe("VERIFIED");
    }

    expect(bundle.envelope.payload.receiptCount).toBeGreaterThanOrEqual(1);
    expect(bundle.envelope.payload.allTransactionsZeroSum).toBe(true);
    expect(gov.envelope.payload.rulesCount).toBeGreaterThanOrEqual(1);
  });
});
