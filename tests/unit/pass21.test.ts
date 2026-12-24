import { createHash, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { evaluatePasswordStrength } from "@/lib/pass20";
import {
  buildSecurityTxtBody,
  checkPasswordDenylist,
  CIRCUIT_BREAKER_RESET_ACTION,
  CIRCUIT_BREAKER_TRIPPED_ACTION,
  deriveCircuitBreakerState,
  extractEd25519Signature,
  filterTableRows,
  MAX_CSP_REPORT_BYTES,
  panicLockRequestSchema,
  passkeyRenameSchema,
  sanitizeCspViolationReport,
  summarizeThreatRadar,
  verifyEd25519SignatureWebCrypto,
} from "@/lib/pass21";
import { evaluatePreflightChecks } from "@/lib/preflight";
import {
  getPublicSigningKeyDocument,
  signCanonicalPayload,
  validateOptionalEd25519SigningKey,
  verifyCanonicalPayloadEd25519,
} from "@/server/security/ed25519";
import { assertPasswordNotCompromised } from "@/server/security/password";
import { pass21En, pass21Fr } from "@/i18n/pass21";

const DEV_TEST_ENC_KEY = Buffer.alloc(32, 0x42).toString("base64");

describe("Pass 21 — Zero-Trust Security, Ed25519, Threat Radar & UX Unit Tests", () => {
  it("blocks leaked/weak passwords, keyboard walks, repetitions, brand-only & email reuse in local denylist", () => {
    expect(checkPasswordDenylist("password123456").compromised).toBe(true);
    expect(checkPasswordDenylist("motdepasse1234").compromised).toBe(true);
    expect(checkPasswordDenylist("qwertyuiopas99").compromised).toBe(true);
    expect(checkPasswordDenylist("aaaaaaaaaaaa").compromised).toBe(true);
    expect(checkPasswordDenylist("Ruvora2026!!!").compromised).toBe(true);
    expect(
      checkPasswordDenylist("mira.creator@ruvora.test", "mira.creator@ruvora.test").compromised,
    ).toBe(true);

    expect(checkPasswordDenylist("C0smic-V3lvet!Horizon99", "mira@ruvora.test").compromised).toBe(
      false,
    );
    expect(evaluatePasswordStrength("password123456").denylistFlag).toBe(true);
    expect(evaluatePasswordStrength("password123456").tier).toBe("WEAK");
    expect(evaluatePasswordStrength("C0smic-V3lvet!Horizon99").denylistFlag).toBe(false);

    expect(() => assertPasswordNotCompromised("password123456")).toThrow();
    expect(() =>
      assertPasswordNotCompromised("C0smic-V3lvet!Horizon99", "mira@ruvora.test"),
    ).not.toThrow();
  });

  it("signs & verifies canonical payloads with detached Ed25519 in both Node crypto and browser WebCrypto", async () => {
    const prevKey = process.env.SECURITY_ENCRYPTION_KEY;
    const prevEd = process.env.SECURITY_ED25519_PRIVATE_KEY;
    process.env.SECURITY_ENCRYPTION_KEY = DEV_TEST_ENC_KEY;
    delete process.env.SECURITY_ED25519_PRIVATE_KEY;

    try {
      const payload = {
        schema: "ruvora.balance_attestation.v1",
        availableMinor: "12500",
        currency: "EUR",
        issuedAt: "2026-12-24T12:00:00.000Z",
      };
      const canonical = canonicalizeJson(payload);
      const sig = signCanonicalPayload(canonical);
      const pubDoc = getPublicSigningKeyDocument();

      expect(sig.algorithm).toBe("Ed25519");
      expect(sig.keyId).toBe(pubDoc.keyId);
      expect(pubDoc.publicKeyPem).toContain("BEGIN PUBLIC KEY");
      expect(verifyCanonicalPayloadEd25519(canonical, sig)).toBe(true);
      expect(verifyCanonicalPayloadEd25519(canonical + " ", sig)).toBe(false);

      const webRes = await verifyEd25519SignatureWebCrypto(canonical, sig);
      expect(["VERIFIED", "UNSUPPORTED"]).toContain(webRes.status);
      if (webRes.status === "VERIFIED") {
        const tampered = await verifyEd25519SignatureWebCrypto(canonical + "x", sig);
        expect(tampered.status).toBe("INVALID");
      }

      // Custom Ed25519 PEM key support & fail-closed validation on invalid PEM
      const { privateKey } = generateKeyPairSync("ed25519");
      process.env.SECURITY_ED25519_PRIVATE_KEY = String(
        privateKey.export({ format: "pem", type: "pkcs8" }),
      );
      expect(validateOptionalEd25519SigningKey()?.asymmetricKeyType).toBe("ed25519");
      const customSig = signCanonicalPayload(canonical);
      expect(customSig.keyId).not.toBe(sig.keyId);
      expect(verifyCanonicalPayloadEd25519(canonical, customSig)).toBe(true);

      process.env.SECURITY_ED25519_PRIVATE_KEY = "not-a-valid-pem";
      expect(() => validateOptionalEd25519SigningKey()).toThrow();
    } finally {
      if (prevKey === undefined) delete process.env.SECURITY_ENCRYPTION_KEY;
      else process.env.SECURITY_ENCRYPTION_KEY = prevKey;
      if (prevEd === undefined) delete process.env.SECURITY_ED25519_PRIVATE_KEY;
      else process.env.SECURITY_ED25519_PRIVATE_KEY = prevEd;
    }
  });

  it("inspects new verifiable schemas (balance_attestation, receipts_bundle, governance_changelog) and rejects tampered bundles", () => {
    const prevKey = process.env.SECURITY_ENCRYPTION_KEY;
    process.env.SECURITY_ENCRYPTION_KEY = DEV_TEST_ENC_KEY;
    try {
      const attPayload = {
        schema: "ruvora.balance_attestation.v1",
        environment: "DEVELOPMENT_SIMULATED",
        holderHandle: "mira",
        ledgerEntriesCount: 4,
        availableMinor: "5000",
      };
      const attCanonical = canonicalizeJson(attPayload);
      const attSha = createHash("sha256").update(attCanonical).digest("hex");
      const attSig = signCanonicalPayload(attCanonical);
      const inspectedAtt = inspectVerifiableJsonArtifact(
        JSON.stringify({ payload: attPayload, canonicalPayloadSha256: attSha, signature: attSig }),
      );
      expect(inspectedAtt.kind).toBe("BALANCE_ATTESTATION_V1");
      expect(inspectedAtt.embeddedSha256).toBe(attSha);
      expect(extractEd25519Signature({ signature: attSig })?.keyId).toBe(attSig.keyId);
      expect(inspectedAtt.ed25519Signature?.keyId).toBe(attSig.keyId);

      // Valid zero-sum receipts bundle
      const bundlePayload = {
        schema: "ruvora.receipts_bundle.v1",
        environment: "DEVELOPMENT_SIMULATED",
        receiptCount: 2,
        netSignedMinor: "3000",
        allTransactionsZeroSum: true,
        receipts: [
          { entryId: "e1", actorSignedAmountMinor: "2000", netSumMinor: "0", entriesCount: 2 },
          { entryId: "e2", actorSignedAmountMinor: "1000", netSumMinor: "0", entriesCount: 2 },
        ],
      };
      const inspectedBundle = inspectVerifiableJsonArtifact(
        JSON.stringify({ payload: bundlePayload, canonicalPayloadSha256: attSha }),
      );
      expect(inspectedBundle.kind).toBe("RECEIPTS_BUNDLE_V1");
      expect(inspectedBundle.zeroSumVerified).toBe(true);

      // Tampered bundle sum fails zero-sum verification
      const badBundle = inspectVerifiableJsonArtifact(
        JSON.stringify({
          payload: { ...bundlePayload, netSignedMinor: "9999" },
          canonicalPayloadSha256: attSha,
        }),
      );
      expect(badBundle.zeroSumVerified).toBe(false);

      // Governance changelog
      const govPayload = {
        schema: "ruvora.governance_changelog.v1",
        environment: "DEVELOPMENT_SIMULATED",
        rulesCount: 2,
        rules: [],
      };
      const inspectedGov = inspectVerifiableJsonArtifact(
        JSON.stringify({ payload: govPayload, canonicalPayloadSha256: attSha }),
      );
      expect(inspectedGov.kind).toBe("GOVERNANCE_CHANGELOG_V1");
    } finally {
      if (prevKey === undefined) delete process.env.SECURITY_ENCRYPTION_KEY;
      else process.env.SECURITY_ENCRYPTION_KEY = prevKey;
    }
  });

  it("sanitizes legacy & W3C CSP violation reports with zero PII/query leakage and enforces <= 8KB cap", () => {
    const legacy = JSON.stringify({
      "csp-report": {
        "document-uri": "https://ruvora.example/app/wallet?token=secret123#frag",
        "blocked-uri": "https://evil.example/payload.js?leak=pii@test.com",
        "violated-directive": "script-src",
        "effective-directive": "script-src",
        "status-code": 200,
      },
    });
    const parsedLegacy = sanitizeCspViolationReport(legacy);
    expect(parsedLegacy).toHaveLength(1);
    expect(parsedLegacy[0]!.documentUri).toBe("https://ruvora.example/app/wallet");
    expect(parsedLegacy[0]!.blockedUri).toBe("https://evil.example/payload.js");
    expect(parsedLegacy[0]!.documentUri).not.toContain("secret123");
    expect(parsedLegacy[0]!.blockedUri).not.toContain("pii@test.com");

    const w3c = JSON.stringify([
      {
        type: "csp-violation",
        body: {
          documentURL: "https://ruvora.example/login?email=a@b.com",
          blockedURL: "inline",
          effectiveDirective: "script-src-elem",
          disposition: "enforce",
        },
      },
    ]);
    const parsedW3c = sanitizeCspViolationReport(w3c);
    expect(parsedW3c).toHaveLength(1);
    expect(parsedW3c[0]!.documentUri).toBe("https://ruvora.example/login");
    expect(parsedW3c[0]!.blockedUri).toBe("inline");

    // Reject oversized payloads (> 8192 bytes)
    expect(sanitizeCspViolationReport("x".repeat(MAX_CSP_REPORT_BYTES + 1))).toEqual([]);
    expect(sanitizeCspViolationReport("not-json")).toEqual([]);
  });

  it("derives Withdrawals Circuit Breaker state, validates Panic Lock/Rename schemas, and summarizes Threat Radar", () => {
    expect(deriveCircuitBreakerState(null).active).toBe(false);
    const tripped = deriveCircuitBreakerState({
      action: CIRCUIT_BREAKER_TRIPPED_ACTION,
      createdAt: new Date("2026-12-24T10:00:00.000Z"),
      actorId: "admin_1",
      details: { reason: "Emergency payment rail pause" },
    });
    expect(tripped.active).toBe(true);
    expect(tripped.reason).toBe("Emergency payment rail pause");

    const reset = deriveCircuitBreakerState({
      action: CIRCUIT_BREAKER_RESET_ACTION,
      createdAt: new Date("2026-12-24T11:00:00.000Z"),
      actorId: "admin_1",
      details: { reason: "Incident resolved" },
    });
    expect(reset.active).toBe(false);

    expect(
      panicLockRequestSchema.safeParse({ password: "a".repeat(12), confirmation: "LOCK" }).success,
    ).toBe(true);
    expect(
      panicLockRequestSchema.safeParse({ password: "a".repeat(12), confirmation: "UNLOCK" })
        .success,
    ).toBe(false);
    expect(passkeyRenameSchema.safeParse({ label: "MacBook Pro Touch ID" }).success).toBe(true);
    expect(passkeyRenameSchema.safeParse({ label: "   " }).success).toBe(false);

    expect(
      summarizeThreatRadar(
        "24h",
        {
          loginBurstCount: 0,
          payoutCooldownBlockedCount: 0,
          ssrfBlockedCount: 0,
          cspViolationCount: 0,
          panicLockCount: 0,
          circuitBreakerBlockedCount: 0,
        },
        false,
      ).severity,
    ).toBe("CALM");
    expect(
      summarizeThreatRadar(
        "24h",
        {
          loginBurstCount: 1,
          payoutCooldownBlockedCount: 0,
          ssrfBlockedCount: 0,
          cspViolationCount: 2,
          panicLockCount: 0,
          circuitBreakerBlockedCount: 0,
        },
        false,
      ).severity,
    ).toBe("ELEVATED");
    expect(
      summarizeThreatRadar(
        "7d",
        {
          loginBurstCount: 0,
          payoutCooldownBlockedCount: 0,
          ssrfBlockedCount: 0,
          cspViolationCount: 0,
          panicLockCount: 1,
          circuitBreakerBlockedCount: 0,
        },
        false,
      ).severity,
    ).toBe("CRITICAL");
  });

  it("formats RFC 9116 security.txt, filters Smart Table rows, checks preflight Ed25519 key & keeps EN/FR parity", () => {
    const secTxt = buildSecurityTxtBody(
      "https://ruvora.example/",
      new Date("2026-12-24T00:00:00.000Z"),
    );
    expect(secTxt).toContain("Contact: mailto:security@ruvora.example");
    expect(secTxt).toContain("Preferred-Languages: fr, en");
    expect(secTxt).toContain("Canonical: https://ruvora.example/.well-known/security.txt");
    expect(secTxt).toContain(
      "Encryption: https://ruvora.example/.well-known/ruvora-signing-key.json",
    );

    const rows = [
      { id: "1", label: "SEPA Payout" },
      { id: "2", label: "Stripe Connect" },
    ];
    const filtered = filterTableRows(rows, "sepa", (r) => r.label);
    expect(filtered.visible).toBe(1);
    expect(filtered.total).toBe(2);
    expect(filtered.items[0]!.id).toBe("1");

    const badPreflight = evaluatePreflightChecks({
      DATABASE_URL: "postgresql://u:p@db.example/ruvora",
      APP_URL: "https://ruvora.example",
      SECURITY_ENCRYPTION_KEY: DEV_TEST_ENC_KEY,
      SECURITY_ED25519_PRIVATE_KEY: "bad-key",
    });
    expect(badPreflight.checks.find((c) => c.id === "ed25519_signing_key")?.status).toBe("FAIL");

    expect(Object.keys(pass21En).sort()).toEqual(Object.keys(pass21Fr).sort());
  });
});
