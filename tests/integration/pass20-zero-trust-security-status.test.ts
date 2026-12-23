import "dotenv/config";
import { createHash, generateKeyPairSync, randomUUID, sign as cryptoSign } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@prisma/client";
import { atomic, db, jsonValue } from "@/server/db";
import { hashPassword } from "@/server/security/password";
import { activeRules, DEVELOPMENT_RULES } from "@/server/rules";
import { account, postLedger } from "@/server/ledger";
import { changePassword, login } from "@/server/auth";
import { listPayoutRequests, requestPayout } from "@/server/payouts";
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  regenerateRecoveryCodes,
} from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import {
  beginPasskeyAuthentication,
  beginPasskeyRegistration,
  completePasskeyLogin,
  confirmPasskeyRegistration,
  resolveWebAuthnRp,
} from "@/server/security/passkeys";
import { exportPublicLedgerSolvencyProof, getPublicOperationalStatus } from "@/server/pass20";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const runTag = `p20_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
const PASS_INITIAL = "Pass20-Init-Secret!2026";
const PASS_ROTATED = "Pass20-Rotated-Secret!2026";

describe("Pass 20 Security & Status Integration (PostgreSQL): Anti-ATO Payout Cooldown, Replay-Guarded MFA Recovery Regeneration, Passkey LOGIN & Purpose Isolation, Solvency Proof & Status", () => {
  let payoutUser!: User;
  let mfaUser!: User;
  let passkeyUser!: User;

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
          data: { version: `p20-${runTag}`, config: jsonValue(DEVELOPMENT_RULES) },
        });
      }
    });

    const pw = await hashPassword(PASS_INITIAL);
    const mk = (slug: string) =>
      db.user.create({
        data: {
          email: `${slug}-${runTag}@ruvora.test`,
          passwordHash: pw,
          displayName: `Pass20 ${slug}`,
          handle: `${slug}_${runTag}`.slice(0, 30),
          roles: ["USER", "CREATOR"],
          emailVerifiedAt: new Date(),
          onboarded: true,
          kycStatus: "VERIFIED",
          country: "FR",
        },
      });

    payoutUser = await mk("payout");
    mfaUser = await mk("mfa");
    passkeyUser = await mk("passkey");

    // Credit payoutUser with €25.00 via balanced zero-sum ledger entry
    await atomic(async (tx) => {
      const ext = await account(tx, `ext:p20:${runTag}`, "CASH_CLEARING");
      const payable = await account(tx, `user:${payoutUser.id}`, "USER_PAYABLE", {
        userId: payoutUser.id,
      });
      await postLedger(tx, {
        key: `p20-credit:${runTag}`,
        kind: "DISTRIBUTION_PAYOUT",
        referenceId: payoutUser.id,
        description: "Pass 20 integration balance fixture",
        isDemo: true,
        entries: [
          { accountId: ext.id, amountMinor: -2500n },
          { accountId: payable.id, amountMinor: 2500n },
        ],
      });
    });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("blocks payouts for 60 minutes after password change (Anti-ATO cooldown) and unlocks cleanly after window expires", async () => {
    const logged = await login({ email: payoutUser.email, password: PASS_INITIAL }, "127.0.0.1");

    // Before password change -> no cooldown
    const beforeList = await listPayoutRequests(payoutUser, { scope: "self" });
    expect(beforeList.securityCooldown?.active).toBe(false);

    // Change password -> triggers 60-min cooldown
    await changePassword(payoutUser, logged.session.token, {
      currentPassword: PASS_INITIAL,
      newPassword: PASS_ROTATED,
    });

    const duringList = await listPayoutRequests(payoutUser, { scope: "self" });
    expect(duringList.securityCooldown?.active).toBe(true);
    expect(duringList.securityCooldown?.remainingMinutes).toBeGreaterThan(0);

    // Attempt payout during cooldown -> fail closed 403 PAYOUT_SECURITY_COOLDOWN
    await expect(
      requestPayout(payoutUser, {
        amountMinor: 1000,
        destinationLabel: "SEPA Primary",
        destinationAccount: "FR7630006000011234567890189",
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_SECURITY_COOLDOWN", status: 403 });

    const blockedAudit = await db.auditLog.findFirst({
      where: { targetId: payoutUser.id, action: "PAYOUT_COOLDOWN_BLOCKED" },
    });
    expect(blockedAudit).not.toBeNull();

    // Verify that a credential change older than 60 minutes does NOT block payouts (strictly append-only, never mutates AuditLog)
    const agedUser = await db.user.create({
      data: {
        email: `payout-aged-${runTag}@ruvora.test`,
        passwordHash: await hashPassword(PASS_INITIAL),
        displayName: "Pass20 Aged Cooldown",
        handle: `aged_${runTag}`.slice(0, 30),
        roles: ["USER", "CREATOR"],
        emailVerifiedAt: new Date(),
        onboarded: true,
        kycStatus: "VERIFIED",
        country: "FR",
      },
    });
    await atomic(async (tx) => {
      const ext = await account(tx, `ext:p20:aged:${runTag}`, "CASH_CLEARING");
      const payable = await account(tx, `user:${agedUser.id}`, "USER_PAYABLE", {
        userId: agedUser.id,
      });
      await postLedger(tx, {
        key: `p20-aged-credit:${runTag}`,
        kind: "DISTRIBUTION_PAYOUT",
        referenceId: agedUser.id,
        description: "Pass 20 expired cooldown fixture",
        isDemo: true,
        entries: [
          { accountId: ext.id, amountMinor: -2500n },
          { accountId: payable.id, amountMinor: 2500n },
        ],
      });
      await tx.auditLog.create({
        data: {
          actor: { connect: { id: agedUser.id } },
          action: "PASSWORD_CHANGED",
          targetId: agedUser.id,
          details: {},
          createdAt: new Date(Date.now() - 65 * 60_000),
        },
      });
    });

    const afterList = await listPayoutRequests(agedUser, { scope: "self" });
    expect(afterList.securityCooldown?.active).toBe(false);

    const req = await requestPayout(agedUser, {
      amountMinor: 1000,
      destinationLabel: "SEPA Primary",
      destinationAccount: "FR7630006000011234567890189",
    });
    expect(req.state).toBe("REQUESTED");
    expect(req.amountMinor).toBe("1000");
  });

  it("regenerates 10 MFA recovery codes with TOTP anti-replay enforcement and revokes all prior unused codes", async () => {
    const logged = await login({ email: mfaUser.email, password: PASS_INITIAL }, "127.0.0.1");
    const enrolled = await beginMfaEnrollment(mfaUser, logged.session.token, {
      password: PASS_INITIAL,
    });
    const nowMs = Date.now();
    // Use -30s window for confirm so current window is strictly monotonic for regenerate right after
    const confirmCode = totpCode(enrolled.secret, nowMs - 30_000);
    const confirmed = await confirmMfaEnrollment(mfaUser, logged.session.token, {
      enrollmentId: enrolled.enrollmentId,
      code: confirmCode,
    });
    expect(confirmed.recoveryCodes).toHaveLength(10);

    const refreshedUser = await db.user.findUniqueOrThrow({ where: { id: mfaUser.id } });
    const freshCode = totpCode(enrolled.secret, nowMs);
    const regenerated = await regenerateRecoveryCodes(refreshedUser, logged.session.token, {
      password: PASS_INITIAL,
      code: freshCode,
    });
    expect(regenerated.ok).toBe(true);
    expect(regenerated.recoveryCodes).toHaveLength(10);
    expect(regenerated.recoveryCodes[0]).not.toBe(confirmed.recoveryCodes[0]);

    // Exactly 10 active unused codes remain (10 old marked consumed)
    const activeCount = await db.mfaRecoveryCode.count({
      where: { userId: mfaUser.id, consumedAt: null },
    });
    const consumedCount = await db.mfaRecoveryCode.count({
      where: { userId: mfaUser.id, consumedAt: { not: null } },
    });
    expect(activeCount).toBe(10);
    expect(consumedCount).toBe(10);

    // Replaying the same TOTP code immediately fails closed!
    await expect(
      regenerateRecoveryCodes(refreshedUser, logged.session.token, {
        password: PASS_INITIAL,
        code: freshCode,
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("completes native WebAuthn Passkey LOGIN, blocks STEP_UP/LOGIN ceremony confusion, and detects signCount clones", async () => {
    const rp = resolveWebAuthnRp();
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const spkiDer = publicKey.export({ type: "spki", format: "der" }) as Buffer;
    const credId = `cred-p20-${runTag}`;

    // 1. Register Passkey
    const regBegin = await beginPasskeyRegistration(passkeyUser);
    const regClientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: regBegin.challenge,
        origin: rp.origin,
      }),
    ).toString("base64url");
    await confirmPasskeyRegistration(passkeyUser, {
      challenge: regBegin.challenge,
      credentialId: credId,
      publicKeySpki: spkiDer.toString("base64url"),
      algorithm: -7,
      label: "Pass20 YubiKey",
      transports: ["internal"],
      clientDataJSON: regClientData,
    });

    const buildSignedAssertion = (challenge: string, signCount: number) => {
      const clientDataBuf = Buffer.from(
        JSON.stringify({ type: "webauthn.get", challenge, origin: rp.origin }),
      );
      const rpHash = createHash("sha256").update(rp.rpId).digest();
      const flags = Buffer.from([0x05]); // UP + UV
      const counter = Buffer.alloc(4);
      counter.writeUInt32BE(signCount, 0);
      const authData = Buffer.concat([rpHash, flags, counter]);
      const clientDataHash = createHash("sha256").update(clientDataBuf).digest();
      const sig = cryptoSign("sha256", Buffer.concat([authData, clientDataHash]), privateKey);
      return {
        challenge,
        credentialId: credId,
        clientDataJSON: clientDataBuf.toString("base64url"),
        authenticatorData: authData.toString("base64url"),
        signature: sig.toString("base64url"),
      };
    };

    // 2. STEP_UP challenge MUST be rejected by completePasskeyLogin (purpose isolation)
    const stepUpBegin = await beginPasskeyAuthentication(passkeyUser);
    await expect(
      completePasskeyLogin(buildSignedAssertion(stepUpBegin.challenge, 1), "127.0.0.1"),
    ).rejects.toMatchObject({ code: "PASSKEY_PURPOSE_MISMATCH", status: 400 });

    // 3. Valid LOGIN challenge creates a real SHA-256 Session
    const loginBegin = await beginPasskeyAuthentication(null);
    const loggedIn = await completePasskeyLogin(
      buildSignedAssertion(loginBegin.challenge, 5),
      "127.0.0.1",
    );
    expect(loggedIn.user.id).toBe(passkeyUser.id);
    expect(loggedIn.session.token.length).toBeGreaterThan(20);

    // 4. Non-advancing signCount (<= 5) triggers PASSKEY_REPLAY_DETECTED clone guard
    const loginBegin2 = await beginPasskeyAuthentication(null);
    await expect(
      completePasskeyLogin(buildSignedAssertion(loginBegin2.challenge, 5), "127.0.0.1"),
    ).rejects.toMatchObject({ code: "PASSKEY_REPLAY_DETECTED", status: 401 });
  });

  it("exports verifiable zero-PII Ledger Solvency Proof (ruvora.ledger_solvency_proof.v1) and Public Operational Status (ruvora.system_status.v1)", async () => {
    const proof = await exportPublicLedgerSolvencyProof();
    expect(proof.payload.schema).toBe("ruvora.ledger_solvency_proof.v1");
    expect(proof.payload.balanced).toBe(true);
    expect(proof.payload.netSumMinor).toBe("0");
    expect(proof.payload.unbalancedTransactions).toBe(0);
    expect(proof.canonicalPayloadSha256).toMatch(/^[a-f0-9]{64}$/);

    const recomputed = createHash("sha256")
      .update(canonicalizeJson(proof.payload), "utf8")
      .digest("hex");
    expect(recomputed).toBe(proof.canonicalPayloadSha256);

    const inspected = inspectVerifiableJsonArtifact(JSON.stringify(proof));
    expect(inspected.kind).toBe("LEDGER_SOLVENCY_PROOF_V1");
    expect(inspected.zeroSumVerified).toBe(true);
    expect(JSON.stringify(proof)).not.toContain("@ruvora.test");

    const status = await getPublicOperationalStatus();
    expect(status.schema).toBe("ruvora.system_status.v1");
    expect(status.status).toBe("OPERATIONAL");
    expect(status.database.connected).toBe(true);
    expect(status.database.migrationsApplied).toBeGreaterThanOrEqual(20);
    expect(status.ledger.balanced).toBe(true);
    expect(status.integrity.canonicalPayloadSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(status)).not.toContain("@ruvora.test");
  });
});
