import { describe, expect, it } from "vitest";
import {
  ADMIN_MAX_IDLE_TIMEOUT_MINUTES,
  buildOfflineCliVerifyCommand,
  classifyAuditSeverity,
  effectiveIdleTimeoutMinutes,
  escapeCefExtension,
  escapeCefHeader,
  evaluateAbSignificance,
  formatCefAuditLine,
  formatNdjsonAuditLine,
  MEMBER_AUDIT_PACK_SCHEMA,
  TRANSPARENCY_BUNDLE_SCHEMA,
  validateUrlPreflightPure,
} from "@/lib/pass24";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

describe("Pass 24 pure domain, security & cryptographic helpers", () => {
  it("enforces Admin 120-minute maximum session idle timeout cap regardless of preference", () => {
    expect(effectiveIdleTimeoutMinutes(10080, ["USER", "CREATOR"])).toBe(10080);
    expect(effectiveIdleTimeoutMinutes(15, ["USER"])).toBe(15);
    expect(effectiveIdleTimeoutMinutes(10080, ["USER", "ADMIN"])).toBe(
      ADMIN_MAX_IDLE_TIMEOUT_MINUTES,
    );
    expect(effectiveIdleTimeoutMinutes(1440, ["ADMIN"])).toBe(120);
    expect(effectiveIdleTimeoutMinutes(60, ["ADMIN"])).toBe(60);
    expect(effectiveIdleTimeoutMinutes(999999, ["USER"])).toBe(10080);
  });

  it("escapes CEF header/extension injections (pipes, equals, CR/LF) and emits valid NDJSON", () => {
    expect(escapeCefHeader("BAD|ACTION\r\nFAKE")).toBe("BAD\\|ACTION FAKE");
    expect(escapeCefExtension("k=v\nmsg=injected")).toBe("k\\=v\\nmsg\\=injected");
    expect(classifyAuditSeverity("CANARY_HONEYTOKEN_TRIPPED")).toBe(9);
    expect(classifyAuditSeverity("ADMIN_STAFF_SESSION_REVOKED")).toBe(7);

    const cef = formatCefAuditLine({
      id: "aud_1",
      createdAtIso: "2026-12-25T12:00:00.000Z",
      action: "ADMIN_IP_BLOCKED",
      actorPseudonym: "usr_abcd1234",
      targetId: "t_1|evil",
      severity: 9,
      summary: "blocked=true\nforged=1",
    });
    expect(cef.startsWith("CEF:0|Ruvora|Platform|1.0|ADMIN_IP_BLOCKED|")).toBe(true);
    expect(cef).not.toContain("\n");
    expect(cef).toContain("msg=blocked\\=true\\nforged\\=1");

    const ndjson = formatNdjsonAuditLine({
      id: "aud_2",
      createdAtIso: "2026-12-25T12:00:00.000Z",
      action: "MFA_DRILL_PASSED",
      actorPseudonym: "usr_abcd1234",
      targetId: null,
      severity: 5,
      summary: "method=TOTP",
    });
    const parsed = JSON.parse(ndjson) as { schema: string; action: string; severity: number };
    expect(parsed.schema).toBe("ruvora.siem_event.v1");
    expect(parsed.action).toBe("MFA_DRILL_PASSED");
    expect(parsed.severity).toBe(5);
  });

  it("computes accurate two-proportion Z-Test for A/B statistical significance", () => {
    // Insufficient sample size
    const tiny = evaluateAbSignificance({
      trialsA: 12,
      conversionsA: 2,
      trialsB: 10,
      conversionsB: 4,
    });
    expect(tiny.confidence).toBe("INSUFFICIENT");
    expect(tiny.winner).toBeNull();

    // Clear 99% winner B (5% vs 18% on 400/400)
    const strong = evaluateAbSignificance({
      trialsA: 400,
      conversionsA: 20,
      trialsB: 400,
      conversionsB: 72,
    });
    expect(strong.confidence).toBe("99%");
    expect(strong.winner).toBe("B");
    expect(strong.pValue).toBeLessThan(0.01);
    expect(strong.relativeLiftPct).toBeCloseTo(260, 0);

    // No significant difference (10% vs 10.5% on 200/200)
    const flat = evaluateAbSignificance({
      trialsA: 200,
      conversionsA: 20,
      trialsB: 200,
      conversionsB: 21,
    });
    expect(flat.confidence).toBe("NO_DIFF");
    expect(flat.winner).toBeNull();
  });

  it("validates URLs via stateless Zero-SSRF pre-flight analyzer", () => {
    const ok = validateUrlPreflightPure("https://brand.example.com/offer?utm_source=ruvora");
    expect(ok.valid).toBe(true);
    expect(ok.score).toBe(100);
    expect(ok.rejectionReason).toBeNull();

    const httpOnly = validateUrlPreflightPure("http://brand.example.com/offer");
    expect(httpOnly.valid).toBe(false);
    expect(httpOnly.rejectionReason).toBe("HTTPS_REQUIRED");

    const ssrfLocal = validateUrlPreflightPure("https://127.0.0.1/admin");
    expect(ssrfLocal.valid).toBe(false);
    expect(ssrfLocal.rejectionReason).toBe("PRIVATE_OR_LOCAL_HOST_BLOCKED");

    const ssrfMeta = validateUrlPreflightPure("https://169.254.169.254/latest/meta-data");
    expect(ssrfMeta.valid).toBe(false);

    const creds = validateUrlPreflightPure("https://user:pass@brand.example.com/offer");
    expect(creds.valid).toBe(false);
    expect(creds.rejectionReason).toBe("URL_CREDENTIALS_FORBIDDEN");
  });

  it("inspects 13th (Member Audit Pack) and 14th (Unified Transparency Bundle) schemas & builds shell-safe CLI command", () => {
    const packPayload = {
      schema: MEMBER_AUDIT_PACK_SCHEMA,
      environment: "DEVELOPMENT_SIMULATED",
      issuedAt: "2026-12-25T12:00:00.000Z",
      period: { fromIso: "2026-12-01T00:00:00.000Z", toIso: "2026-12-31T23:59:59.999Z" },
      holderPseudonym: "usr_1234",
      holderHandle: "mira",
      currency: "EUR",
      openingBalanceMinor: "0",
      periodNetDeltaMinor: "2500",
      closingBalanceMinor: "2500",
      entriesCount: 1,
      entries: [],
      merkleCheckpointRef: { sequence: 1, rootHash: "a".repeat(64), entryCount: 10 },
      proofOfLiabilities: {
        accountCommitment: "b".repeat(64),
        leafBalanceMinor: "2500",
        leafHash: "c".repeat(64),
        rootHash: "d".repeat(64),
        totalLiabilitiesMinor: "2500",
        includedAccountsCount: 1,
        steps: [],
      },
      zeroPiiGuarantee: true,
      balanceIdentityVerified: true,
    };
    const packInspected = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: MEMBER_AUDIT_PACK_SCHEMA,
        canonicalPayloadSha256: "e".repeat(64),
        payload: packPayload,
      }),
    );
    expect(packInspected.kind).toBe("MEMBER_AUDIT_PACK_V1");
    expect(packInspected.canonicalTextToHash).toBe(canonicalizeJson(packPayload));
    expect(packInspected.merkleSumProof?.leafBalanceMinor).toBe("2500");

    const bundlePayload = {
      schema: TRANSPARENCY_BUNDLE_SCHEMA,
      environment: "DEVELOPMENT_SIMULATED",
      issuedAt: "2026-12-25T12:00:00.000Z",
      systemStatus: {
        operational: true,
        withdrawalsPaused: false,
        ledgerBalanced: true,
        ed25519KeyId: "ruv-ed25519-test",
      },
      solvency: {
        netSumMinor: "0",
        transactionCount: 12,
        unbalancedTransactions: 0,
        balanced: true,
        solvencyPayloadSha256: "f".repeat(64),
      },
      merkleCheckpoint: {
        sequence: 3,
        rootHash: "a".repeat(64),
        previousRootHash: null,
        entryCount: 30,
        ledgerZeroSumVerified: true,
      },
      proofOfLiabilitiesRoot: {
        rootHash: "b".repeat(64),
        totalLiabilitiesMinor: "10000",
        includedAccountsCount: 2,
        currency: "EUR",
      },
      zeroPiiGuarantee: true,
    };
    const bundleInspected = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: TRANSPARENCY_BUNDLE_SCHEMA,
        canonicalPayloadSha256: "1".repeat(64),
        payload: bundlePayload,
      }),
    );
    expect(bundleInspected.kind).toBe("TRANSPARENCY_BUNDLE_V1");
    expect(bundleInspected.zeroSumVerified).toBe(true);

    const cli = buildOfflineCliVerifyCommand({
      filename: "audit'$(rm -rf /).json",
      expectedSha256: "a".repeat(64),
      keyId: "ruv-ed25519-abc",
    });
    expect(cli).toContain("'audit'\\''$(rm -rf /).json'");
    expect(cli).toContain("a".repeat(64));
  });
});
